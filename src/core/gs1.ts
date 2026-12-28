import type { BatteryPassport, DataCarrierType } from './types.ts';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface Gs1DigitalLinkInput {
  readonly domain: string;
  readonly gtin: string;
  readonly serialNumber?: string;
  readonly lotOrBatch?: string;
  readonly queryParams?: Readonly<Record<string, string>>;
}

export interface ParsedGs1DigitalLink {
  readonly uri: string;
  readonly origin: string;
  readonly gtin: string;
  readonly gtin14: string;
  readonly isCheckDigitValid: boolean;
  readonly lotOrBatch?: string;
  readonly serialNumber?: string;
  readonly queryParams: Readonly<Record<string, string>>;
}

export interface BitMatrix {
  readonly kind: DataCarrierType;
  readonly rows: number;
  readonly cols: number;
  readonly modules: readonly boolean[];
  readonly versionLabel: string;
}

export interface MatrixRenderOptions {
  readonly quietZone?: number;
  readonly moduleSizePx?: number;
  readonly darkColor?: string;
  readonly lightColor?: string;
  readonly title?: string;
}

export interface PngArtifact {
  readonly bytes: Uint8Array;
  readonly base64: string;
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

export interface CarrierArtifactBundle {
  readonly digitalLinkUri: string;
  readonly carrierType: DataCarrierType;
  readonly matrix: BitMatrix;
  readonly svg: string;
  readonly png: PngArtifact;
}

// ============================================================================
// 1. GS1 GTIN Check Digit & Digital Link URI Compiler / Parser
// ============================================================================

const VALID_GTIN_LENGTHS = new Set([8, 12, 13, 14]);

export function computeGtinCheckDigit(bodyWithoutCheckDigit: string): string {
  const clean = bodyWithoutCheckDigit.trim();
  if (!/^\d{7,13}$/.test(clean)) {
    throw new Error(
      `Invalid GTIN payload "${bodyWithoutCheckDigit}": expected 7 to 13 numeric digits before check digit`,
    );
  }
  let weightedSum = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const digit = Number(clean[clean.length - 1 - i]);
    weightedSum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (weightedSum % 10)) % 10);
}

export function isValidGtin(gtin: string): boolean {
  const clean = gtin.trim();
  if (!/^\d{8,14}$/.test(clean) || !VALID_GTIN_LENGTHS.has(clean.length)) {
    return false;
  }
  const body = clean.slice(0, -1);
  const check = clean.slice(-1);
  return computeGtinCheckDigit(body) === check;
}

export function normalizeGtin14(gtin: string): string {
  const clean = gtin.trim();
  if (!isValidGtin(clean)) {
    throw new Error(`Invalid GS1 GTIN "${gtin}": failed length or Modulo-10 check digit validation`);
  }
  return clean.padStart(14, '0');
}

export function extractGtinFromDigitalLink(uri: string): string | null {
  const match = /^https?:\/\/[^/]+\/(?:.*\/)?01\/(\d{8,14})(?:\/.*|\?.*)?$/.exec(uri.trim());
  return match?.[1] ?? null;
}

export function buildGs1DigitalLinkUri(input: Gs1DigitalLinkInput): string {
  const rawDomain = input.domain.trim().replace(/\/+$/, '');
  let parsedDomain: URL;
  try {
    parsedDomain = new URL(rawDomain);
  } catch {
    throw new Error(`Invalid GS1 Digital Link domain "${input.domain}"`);
  }
  if (parsedDomain.protocol !== 'https:' && parsedDomain.protocol !== 'http:') {
    throw new Error(`GS1 Digital Link domain must use https:// or http:// (got "${parsedDomain.protocol}")`);
  }

  const gtin14 = normalizeGtin14(input.gtin);
  const segments = [parsedDomain.origin, '01', gtin14];

  if (input.lotOrBatch && input.lotOrBatch.trim().length > 0) {
    segments.push('10', encodeURIComponent(input.lotOrBatch.trim()));
  }
  if (input.serialNumber && input.serialNumber.trim().length > 0) {
    segments.push('21', encodeURIComponent(input.serialNumber.trim()));
  }

  const url = new URL(segments.join('/'));
  if (input.queryParams) {
    for (const [key, value] of Object.entries(input.queryParams)) {
      if (key.trim().length > 0 && value.trim().length > 0) {
        url.searchParams.set(key.trim(), value.trim());
      }
    }
  }
  return url.toString();
}

export function parseGs1DigitalLinkUri(uri: string): ParsedGs1DigitalLink {
  let parsed: URL;
  try {
    parsed = new URL(uri.trim());
  } catch {
    throw new Error(`Invalid GS1 Digital Link URI "${uri}"`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`GS1 Digital Link URI must use https:// or http://`);
  }

  const parts = parsed.pathname.split('/').filter((segment) => segment.length > 0);
  const ai01Index = parts.indexOf('01');
  if (ai01Index === -1 || !parts[ai01Index + 1]) {
    throw new Error(`GS1 Digital Link URI "${uri}" does not contain AI (01) GTIN path segment`);
  }

  const gtin = decodeURIComponent(parts[ai01Index + 1]!);
  if (!/^\d{8,14}$/.test(gtin)) {
    throw new Error(`GS1 AI (01) value "${gtin}" must contain 8-14 digits`);
  }

  let lotOrBatch: string | undefined;
  let serialNumber: string | undefined;
  for (let i = ai01Index + 2; i + 1 < parts.length; i += 2) {
    const ai = parts[i];
    const val = decodeURIComponent(parts[i + 1]!);
    if (ai === '10') {
      lotOrBatch = val;
    } else if (ai === '21') {
      serialNumber = val;
    }
  }

  const queryParams: Record<string, string> = {};
  parsed.searchParams.forEach((value, key) => {
    queryParams[key] = value;
  });

  return {
    uri: parsed.toString(),
    origin: parsed.origin,
    gtin,
    gtin14: gtin.padStart(14, '0'),
    isCheckDigitValid: isValidGtin(gtin),
    lotOrBatch,
    serialNumber,
    queryParams,
  };
}

// ============================================================================
// 2. Shared GF(256) Reed-Solomon & CRC-32 / Adler-32 Primitives
// ============================================================================

interface GaloisField {
  readonly exp: Uint8Array;
  readonly log: Uint8Array;
  mul(a: number, b: number): number;
}

function createGaloisField(primitivePoly: number): GaloisField {
  const exp = new Uint8Array(512);
  const log = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    exp[i] = x;
    exp[i + 255] = x;
    log[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= primitivePoly;
    }
  }
  return {
    exp,
    log,
    mul(a: number, b: number): number {
      if (a === 0 || b === 0) {
        return 0;
      }
      return exp[(log[a]! + log[b]!) % 255]!;
    },
  };
}

function computeReedSolomonEcc(
  data: readonly number[],
  eccLength: number,
  gf: GaloisField,
  firstConsecutiveRoot: number,
): number[] {
  let generator = [1];
  for (let i = 0; i < eccLength; i += 1) {
    const root = gf.exp[(firstConsecutiveRoot + i) % 255]!;
    const nextGen = new Array<number>(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j += 1) {
      nextGen[j] ^= generator[j]!;
      nextGen[j + 1] ^= gf.mul(generator[j]!, root);
    }
    generator = nextGen;
  }

  const remainder = new Array<number>(eccLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0]!;
    remainder.shift();
    remainder.push(0);
    if (factor !== 0) {
      for (let j = 0; j < eccLength; j += 1) {
        remainder[j] = remainder[j]! ^ gf.mul(generator[j + 1]!, factor);
      }
    }
  }
  return remainder;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

// ============================================================================
// 3. ISO/IEC 18004 QR Code Encoder (Versions 1..12, Byte Mode, L/M/Q/H)
// ============================================================================

const QR_GF = createGaloisField(0x11d);

interface QrRsBlockSpec {
  readonly eccPerBlock: number;
  readonly group1Blocks: number;
  readonly group1DataCw: number;
  readonly group2Blocks: number;
  readonly group2DataCw: number;
}

// ISO/IEC 18004 Table 9 specs for Versions 1..12 across L, M, Q, H
const QR_VERSION_TABLE: ReadonlyArray<Record<QrErrorCorrectionLevel, QrRsBlockSpec>> = [
  // V1 (21x21, 26 cw)
  {
    L: { eccPerBlock: 7, group1Blocks: 1, group1DataCw: 19, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 10, group1Blocks: 1, group1DataCw: 16, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 13, group1Blocks: 1, group1DataCw: 13, group2Blocks: 0, group2DataCw: 0 },
    H: { eccPerBlock: 17, group1Blocks: 1, group1DataCw: 9, group2Blocks: 0, group2DataCw: 0 },
  },
  // V2 (25x25, 44 cw)
  {
    L: { eccPerBlock: 10, group1Blocks: 1, group1DataCw: 34, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 16, group1Blocks: 1, group1DataCw: 28, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 22, group1Blocks: 1, group1DataCw: 22, group2Blocks: 0, group2DataCw: 0 },
    H: { eccPerBlock: 28, group1Blocks: 1, group1DataCw: 16, group2Blocks: 0, group2DataCw: 0 },
  },
  // V3 (29x29, 70 cw)
  {
    L: { eccPerBlock: 15, group1Blocks: 1, group1DataCw: 55, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 26, group1Blocks: 1, group1DataCw: 44, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 17, group2Blocks: 0, group2DataCw: 0 },
    H: { eccPerBlock: 22, group1Blocks: 2, group1DataCw: 13, group2Blocks: 0, group2DataCw: 0 },
  },
  // V4 (33x33, 100 cw)
  {
    L: { eccPerBlock: 20, group1Blocks: 1, group1DataCw: 80, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 32, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 26, group1Blocks: 2, group1DataCw: 24, group2Blocks: 0, group2DataCw: 0 },
    H: { eccPerBlock: 16, group1Blocks: 4, group1DataCw: 9, group2Blocks: 0, group2DataCw: 0 },
  },
  // V5 (37x37, 134 cw)
  {
    L: { eccPerBlock: 26, group1Blocks: 1, group1DataCw: 108, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 24, group1Blocks: 2, group1DataCw: 43, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 15, group2Blocks: 2, group2DataCw: 16 },
    H: { eccPerBlock: 22, group1Blocks: 2, group1DataCw: 11, group2Blocks: 2, group2DataCw: 12 },
  },
  // V6 (41x41, 172 cw)
  {
    L: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 68, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 16, group1Blocks: 4, group1DataCw: 27, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 24, group1Blocks: 4, group1DataCw: 19, group2Blocks: 0, group2DataCw: 0 },
    H: { eccPerBlock: 28, group1Blocks: 4, group1DataCw: 15, group2Blocks: 0, group2DataCw: 0 },
  },
  // V7 (45x45, 196 cw)
  {
    L: { eccPerBlock: 20, group1Blocks: 2, group1DataCw: 78, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 18, group1Blocks: 4, group1DataCw: 31, group2Blocks: 0, group2DataCw: 0 },
    Q: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 14, group2Blocks: 4, group2DataCw: 15 },
    H: { eccPerBlock: 26, group1Blocks: 4, group1DataCw: 13, group2Blocks: 1, group2DataCw: 14 },
  },
  // V8 (49x49, 242 cw)
  {
    L: { eccPerBlock: 24, group1Blocks: 2, group1DataCw: 97, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 22, group1Blocks: 2, group1DataCw: 38, group2Blocks: 2, group2DataCw: 39 },
    Q: { eccPerBlock: 22, group1Blocks: 4, group1DataCw: 18, group2Blocks: 2, group2DataCw: 19 },
    H: { eccPerBlock: 26, group1Blocks: 4, group1DataCw: 14, group2Blocks: 2, group2DataCw: 15 },
  },
  // V9 (53x53, 292 cw)
  {
    L: { eccPerBlock: 30, group1Blocks: 2, group1DataCw: 116, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 22, group1Blocks: 3, group1DataCw: 36, group2Blocks: 2, group2DataCw: 37 },
    Q: { eccPerBlock: 20, group1Blocks: 4, group1DataCw: 16, group2Blocks: 4, group2DataCw: 17 },
    H: { eccPerBlock: 24, group1Blocks: 4, group1DataCw: 12, group2Blocks: 4, group2DataCw: 13 },
  },
  // V10 (57x57, 346 cw)
  {
    L: { eccPerBlock: 18, group1Blocks: 2, group1DataCw: 68, group2Blocks: 2, group2DataCw: 69 },
    M: { eccPerBlock: 26, group1Blocks: 4, group1DataCw: 43, group2Blocks: 1, group2DataCw: 44 },
    Q: { eccPerBlock: 24, group1Blocks: 6, group1DataCw: 19, group2Blocks: 2, group2DataCw: 20 },
    H: { eccPerBlock: 28, group1Blocks: 6, group1DataCw: 15, group2Blocks: 2, group2DataCw: 16 },
  },
  // V11 (61x61, 404 cw)
  {
    L: { eccPerBlock: 20, group1Blocks: 4, group1DataCw: 81, group2Blocks: 0, group2DataCw: 0 },
    M: { eccPerBlock: 30, group1Blocks: 1, group1DataCw: 50, group2Blocks: 4, group2DataCw: 51 },
    Q: { eccPerBlock: 28, group1Blocks: 4, group1DataCw: 22, group2Blocks: 4, group2DataCw: 23 },
    H: { eccPerBlock: 24, group1Blocks: 3, group1DataCw: 12, group2Blocks: 8, group2DataCw: 13 },
  },
  // V12 (65x65, 466 cw)
  {
    L: { eccPerBlock: 24, group1Blocks: 2, group1DataCw: 92, group2Blocks: 2, group2DataCw: 93 },
    M: { eccPerBlock: 22, group1Blocks: 6, group1DataCw: 36, group2Blocks: 2, group2DataCw: 37 },
    Q: { eccPerBlock: 26, group1Blocks: 4, group1DataCw: 20, group2Blocks: 6, group2DataCw: 21 },
    H: { eccPerBlock: 28, group1Blocks: 7, group1DataCw: 14, group2Blocks: 4, group2DataCw: 15 },
  },
];

const QR_ALIGNMENT_CENTERS: ReadonlyArray<readonly number[]> = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
];

const QR_EC_BITS: Record<QrErrorCorrectionLevel, number> = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2,
};

function qrFormatBits(ecLevel: QrErrorCorrectionLevel, maskId: number): number {
  const data = (QR_EC_BITS[ecLevel] << 3) | maskId;
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if (rem & (1 << (i + 10))) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function qrVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if (rem & (1 << (i + 12))) {
      rem ^= 0x1f25 << i;
    }
  }
  return (version << 12) | rem;
}

function qrMaskCondition(maskId: number, row: number, col: number): boolean {
  switch (maskId) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function computeQrPenalty(modules: readonly boolean[], size: number): number {
  let penalty = 0;

  // Rule 1: 5+ consecutive same-color modules in rows and columns
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r * size]!;
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      const val = modules[r * size + c]!;
      if (val === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) {
          penalty += 3 + (runLen - 5);
        }
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) {
      penalty += 3 + (runLen - 5);
    }
  }

  for (let c = 0; c < size; c += 1) {
    let runColor = modules[c]!;
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      const val = modules[r * size + c]!;
      if (val === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) {
          penalty += 3 + (runLen - 5);
        }
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) {
      penalty += 3 + (runLen - 5);
    }
  }

  // Rule 2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r * size + c]!;
      if (
        v === modules[r * size + c + 1] &&
        v === modules[(r + 1) * size + c] &&
        v === modules[(r + 1) * size + c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Finder-like 1:1:3:1:1 patterns (dark-light-dark-dark-dark-light-dark with 4 light)
  const matchesPattern = (line: boolean[]): number => {
    let count = 0;
    for (let i = 0; i <= line.length - 11; i += 1) {
      const p1 =
        line[i] &&
        !line[i + 1] &&
        line[i + 2] &&
        line[i + 3] &&
        line[i + 4] &&
        !line[i + 5] &&
        line[i + 6] &&
        !line[i + 7] &&
        !line[i + 8] &&
        !line[i + 9] &&
        !line[i + 10];
      const p2 =
        !line[i] &&
        !line[i + 1] &&
        !line[i + 2] &&
        !line[i + 3] &&
        line[i + 4] &&
        !line[i + 5] &&
        line[i + 6] &&
        line[i + 7] &&
        line[i + 8] &&
        !line[i + 9] &&
        line[i + 10];
      if (p1 || p2) {
        count += 40;
      }
    }
    return count;
  };

  for (let r = 0; r < size; r += 1) {
    const rowSlice = modules.slice(r * size, (r + 1) * size);
    penalty += matchesPattern(rowSlice);
  }
  for (let c = 0; c < size; c += 1) {
    const colSlice: boolean[] = [];
    for (let r = 0; r < size; r += 1) {
      colSlice.push(modules[r * size + c]!);
    }
    penalty += matchesPattern(colSlice);
  }

  // Rule 4: Dark module balance deviation from 50%
  let darkCount = 0;
  for (const m of modules) {
    if (m) {
      darkCount += 1;
    }
  }
  const darkPct = (darkCount * 100) / modules.length;
  const k = Math.floor(Math.abs(darkPct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function generateQrMatrix(
  payload: string,
  ecLevel: QrErrorCorrectionLevel = 'M',
): BitMatrix {
  const bytes = new TextEncoder().encode(payload);
  if (bytes.length === 0) {
    throw new Error('QR payload must not be empty');
  }

  let selectedVersion = -1;
  let selectedSpec: QrRsBlockSpec | undefined;

  for (let v = 1; v <= QR_VERSION_TABLE.length; v += 1) {
    const spec = QR_VERSION_TABLE[v - 1]![ecLevel];
    const totalDataCw = spec.group1Blocks * spec.group1DataCw + spec.group2Blocks * spec.group2DataCw;
    const headerBits = 4 + (v >= 10 ? 16 : 8);
    const availablePayloadBytes = Math.floor((totalDataCw * 8 - headerBits) / 8);
    if (bytes.length <= availablePayloadBytes) {
      selectedVersion = v;
      selectedSpec = spec;
      break;
    }
  }

  if (selectedVersion === -1 || !selectedSpec) {
    throw new Error(`QR payload length (${bytes.length} bytes) exceeds supported Version 12 capacity`);
  }

  const totalDataCw =
    selectedSpec.group1Blocks * selectedSpec.group1DataCw +
    selectedSpec.group2Blocks * selectedSpec.group2DataCw;

  // Build bit stream: Mode (0100 = Byte) + Char Count + Bytes + Terminator + Pad to byte + 0xEC/0x11
  const bits: number[] = [];
  const pushBits = (value: number, width: number) => {
    for (let i = width - 1; i >= 0; i -= 1) {
      bits.push((value >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, selectedVersion >= 10 ? 16 : 8);
  for (const byte of bytes) {
    pushBits(byte, 8);
  }
  const maxDataBits = totalDataCw * 8;
  const terminatorLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bits[i + b]!;
    }
    dataCodewords.push(val);
  }
  let padToggle = 0;
  while (dataCodewords.length < totalDataCw) {
    dataCodewords.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle += 1;
  }

  // Split into RS blocks and compute ECC codewords
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;

  for (let b = 0; b < selectedSpec.group1Blocks; b += 1) {
    const slice = dataCodewords.slice(offset, offset + selectedSpec.group1DataCw);
    offset += selectedSpec.group1DataCw;
    dataBlocks.push(slice);
    eccBlocks.push(computeReedSolomonEcc(slice, selectedSpec.eccPerBlock, QR_GF, 0));
  }
  for (let b = 0; b < selectedSpec.group2Blocks; b += 1) {
    const slice = dataCodewords.slice(offset, offset + selectedSpec.group2DataCw);
    offset += selectedSpec.group2DataCw;
    dataBlocks.push(slice);
    eccBlocks.push(computeReedSolomonEcc(slice, selectedSpec.eccPerBlock, QR_GF, 0));
  }

  // Interleave data codewords, then ECC codewords
  const finalCodewords: number[] = [];
  const maxDataLen = Math.max(selectedSpec.group1DataCw, selectedSpec.group2DataCw);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) {
        finalCodewords.push(block[i]!);
      }
    }
  }
  for (let i = 0; i < selectedSpec.eccPerBlock; i += 1) {
    for (const block of eccBlocks) {
      finalCodewords.push(block[i]!);
    }
  }

  const finalBits: boolean[] = [];
  for (const cw of finalCodewords) {
    for (let b = 7; b >= 0; b -= 1) {
      finalBits.push(((cw >>> b) & 1) === 1);
    }
  }

  // Build function pattern matrix & reserved mask
  const size = 21 + 4 * (selectedVersion - 1);
  const baseModules = new Array<boolean>(size * size).fill(false);
  const isReserved = new Array<boolean>(size * size).fill(false);

  const setFunctionModule = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) {
      return;
    }
    baseModules[r * size + c] = dark;
    isReserved[r * size + c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) {
          continue;
        }
        const inBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const onOuterRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInnerSquare = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(r, c, !inBorder && (onOuterRing || inInnerSquare));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const centers = QR_ALIGNMENT_CENTERS[selectedVersion - 1] ?? [];
  for (const cr of centers) {
    for (const cc of centers) {
      const overlapsTopLeft = cr <= 8 && cc <= 8;
      const overlapsTopRight = cr <= 8 && cc >= size - 9;
      const overlapsBottomLeft = cr >= size - 9 && cc <= 8;
      if (overlapsTopLeft || overlapsTopRight || overlapsBottomLeft) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunctionModule(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Timing strips
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    if (!isReserved[6 * size + i]) {
      setFunctionModule(6, i, dark);
    }
    if (!isReserved[i * size + 6]) {
      setFunctionModule(i, 6, dark);
    }
  }

  // Dark module
  setFunctionModule(4 * selectedVersion + 9, 8, true);

  // Reserve format info strips
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isReserved[8 * size + i] = true;
      isReserved[i * size + 8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isReserved[8 * size + (size - 1 - i)] = true;
    if (i < 7) {
      isReserved[(size - 1 - i) * size + 8] = true;
    }
  }

  // Version info for Version >= 7
  if (selectedVersion >= 7) {
    const vBits = qrVersionBits(selectedVersion);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunctionModule(r, c, dark);
      setFunctionModule(c, r, dark);
    }
  }

  // Zigzag placement of codeword bits
  const dataGrid = [...baseModules];
  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (const col of [right, right - 1]) {
        if (!isReserved[row * size + col]) {
          const bit = bitIdx < finalBits.length ? finalBits[bitIdx]! : false;
          dataGrid[row * size + col] = bit;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and choose lowest penalty
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = dataGrid;

  const applyFormatInfo = (grid: boolean[], maskId: number) => {
    const fBits = qrFormatBits(ecLevel, maskId);
    for (let i = 0; i < 15; i += 1) {
      const dark = ((fBits >>> i) & 1) === 1;
      // Vertical copy (top-left cols/rows)
      if (i < 6) {
        grid[i * size + 8] = dark;
      } else if (i < 8) {
        grid[(i + 1) * size + 8] = dark;
      } else {
        grid[(size - 15 + i) * size + 8] = dark;
      }

      // Horizontal copy
      if (i < 8) {
        grid[8 * size + (size - 1 - i)] = dark;
      } else if (i < 9) {
        grid[8 * size + 7] = dark;
      } else {
        grid[8 * size + (14 - i)] = dark;
      }
    }
  };

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = [...dataGrid];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isReserved[r * size + c] && qrMaskCondition(maskId, r, c)) {
          candidate[r * size + c] = !candidate[r * size + c]!;
        }
      }
    }
    applyFormatInfo(candidate, maskId);
    const penalty = computeQrPenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = maskId;
      bestModules = candidate;
    }
  }

  return {
    kind: 'qr_code',
    rows: size,
    cols: size,
    modules: bestModules,
    versionLabel: `QR-V${selectedVersion}-${ecLevel}-M${bestMask}`,
  };
}

// ============================================================================
// 4. ISO/IEC 16022 GS1 Data Matrix (ECC 200) Encoder
// ============================================================================

const DM_GF = createGaloisField(0x12d);

interface DmSymbolSpec {
  readonly size: number;
  readonly regionRows: number;
  readonly regionCols: number;
  readonly regionsPerSide: number;
  readonly dataCw: number;
  readonly eccCw: number;
  readonly blocks: number;
}

const DM_SYMBOL_TABLE: readonly DmSymbolSpec[] = [
  { size: 10, regionRows: 8, regionCols: 8, regionsPerSide: 1, dataCw: 3, eccCw: 5, blocks: 1 },
  { size: 12, regionRows: 10, regionCols: 10, regionsPerSide: 1, dataCw: 5, eccCw: 7, blocks: 1 },
  { size: 14, regionRows: 12, regionCols: 12, regionsPerSide: 1, dataCw: 8, eccCw: 10, blocks: 1 },
  { size: 16, regionRows: 14, regionCols: 14, regionsPerSide: 1, dataCw: 12, eccCw: 12, blocks: 1 },
  { size: 18, regionRows: 16, regionCols: 16, regionsPerSide: 1, dataCw: 18, eccCw: 14, blocks: 1 },
  { size: 20, regionRows: 18, regionCols: 18, regionsPerSide: 1, dataCw: 22, eccCw: 18, blocks: 1 },
  { size: 22, regionRows: 20, regionCols: 20, regionsPerSide: 1, dataCw: 30, eccCw: 20, blocks: 1 },
  { size: 24, regionRows: 22, regionCols: 22, regionsPerSide: 1, dataCw: 36, eccCw: 24, blocks: 1 },
  { size: 26, regionRows: 24, regionCols: 24, regionsPerSide: 1, dataCw: 44, eccCw: 28, blocks: 1 },
  { size: 32, regionRows: 14, regionCols: 14, regionsPerSide: 2, dataCw: 62, eccCw: 36, blocks: 1 },
  { size: 36, regionRows: 16, regionCols: 16, regionsPerSide: 2, dataCw: 86, eccCw: 42, blocks: 1 },
  { size: 40, regionRows: 18, regionCols: 18, regionsPerSide: 2, dataCw: 114, eccCw: 48, blocks: 1 },
  { size: 44, regionRows: 20, regionCols: 20, regionsPerSide: 2, dataCw: 144, eccCw: 56, blocks: 1 },
  { size: 48, regionRows: 22, regionCols: 22, regionsPerSide: 2, dataCw: 174, eccCw: 68, blocks: 1 },
  { size: 52, regionRows: 24, regionCols: 24, regionsPerSide: 2, dataCw: 204, eccCw: 84, blocks: 2 },
  { size: 64, regionRows: 14, regionCols: 14, regionsPerSide: 4, dataCw: 280, eccCw: 112, blocks: 2 },
  { size: 72, regionRows: 16, regionCols: 16, regionsPerSide: 4, dataCw: 368, eccCw: 144, blocks: 4 },
  { size: 80, regionRows: 18, regionCols: 18, regionsPerSide: 4, dataCw: 456, eccCw: 192, blocks: 4 },
];

export function encodeDataMatrixAscii(payload: string, gs1Fnc1Prefix: boolean): number[] {
  const bytes = new TextEncoder().encode(payload);
  const codewords: number[] = [];
  if (gs1Fnc1Prefix) {
    codewords.push(232); // FNC1 for GS1 Data Matrix
  }

  let idx = 0;
  while (idx < bytes.length) {
    const b1 = bytes[idx]!;
    const b2 = idx + 1 < bytes.length ? bytes[idx + 1]! : -1;
    const isDigit1 = b1 >= 48 && b1 <= 57;
    const isDigit2 = b2 >= 48 && b2 <= 57;
    if (isDigit1 && isDigit2) {
      const pairVal = (b1 - 48) * 10 + (b2 - 48);
      codewords.push(130 + pairVal);
      idx += 2;
    } else if (b1 <= 127) {
      codewords.push(b1 + 1);
      idx += 1;
    } else {
      codewords.push(235);
      codewords.push(b1 - 128 + 1);
      idx += 1;
    }
  }
  return codewords;
}

function buildDataMatrixPlacementMatrix(
  codewords: readonly number[],
  mapRows: number,
  mapCols: number,
): boolean[] {
  const grid = new Array<number>(mapRows * mapCols).fill(-1);

  const setBit = (row: number, col: number, cw: number, bitMask: number) => {
    let r = row;
    let c = col;
    if (r < 0) {
      r += mapRows;
      c += 4 - ((mapRows + 4) % 8);
    }
    if (c < 0) {
      c += mapCols;
      r += 4 - ((mapCols + 4) % 8);
    }
    grid[r * mapCols + c] = (cw & bitMask) !== 0 ? 1 : 0;
  };

  const utah = (row: number, col: number, cw: number) => {
    setBit(row - 2, col - 2, cw, 128);
    setBit(row - 2, col - 1, cw, 64);
    setBit(row - 1, col - 2, cw, 32);
    setBit(row - 1, col - 1, cw, 16);
    setBit(row - 1, col, cw, 8);
    setBit(row, col - 2, cw, 4);
    setBit(row, col - 1, cw, 2);
    setBit(row, col, cw, 1);
  };

  const corner1 = (cw: number) => {
    setBit(mapRows - 1, 0, cw, 128);
    setBit(mapRows - 1, 1, cw, 64);
    setBit(mapRows - 1, 2, cw, 32);
    setBit(0, mapCols - 2, cw, 16);
    setBit(0, mapCols - 1, cw, 8);
    setBit(1, mapCols - 1, cw, 4);
    setBit(2, mapCols - 1, cw, 2);
    setBit(3, mapCols - 1, cw, 1);
  };

  const corner2 = (cw: number) => {
    setBit(mapRows - 3, 0, cw, 128);
    setBit(mapRows - 2, 0, cw, 64);
    setBit(mapRows - 1, 0, cw, 32);
    setBit(0, mapCols - 4, cw, 16);
    setBit(0, mapCols - 3, cw, 8);
    setBit(0, mapCols - 2, cw, 4);
    setBit(0, mapCols - 1, cw, 2);
    setBit(1, mapCols - 1, cw, 1);
  };

  const corner3 = (cw: number) => {
    setBit(mapRows - 3, 0, cw, 128);
    setBit(mapRows - 2, 0, cw, 64);
    setBit(mapRows - 1, 0, cw, 32);
    setBit(0, mapCols - 2, cw, 16);
    setBit(0, mapCols - 1, cw, 8);
    setBit(1, mapCols - 1, cw, 4);
    setBit(2, mapCols - 1, cw, 2);
    setBit(3, mapCols - 1, cw, 1);
  };

  const corner4 = (cw: number) => {
    setBit(mapRows - 1, 0, cw, 128);
    setBit(mapRows - 1, mapCols - 1, cw, 64);
    setBit(0, mapCols - 3, cw, 32);
    setBit(0, mapCols - 2, cw, 16);
    setBit(0, mapCols - 1, cw, 8);
    setBit(1, mapCols - 3, cw, 4);
    setBit(1, mapCols - 2, cw, 2);
    setBit(1, mapCols - 1, cw, 1);
  };

  let pos = 0;
  let row = 4;
  let col = 0;

  do {
    if (row === mapRows && col === 0) {
      corner1(codewords[pos++]!);
    }
    if (row === mapRows - 2 && col === 0 && mapCols % 4 !== 0) {
      corner2(codewords[pos++]!);
    }
    if (row === mapRows - 2 && col === 0 && mapCols % 8 === 4) {
      corner3(codewords[pos++]!);
    }
    if (row === mapRows + 4 && col === 2 && mapCols % 8 === 0) {
      corner4(codewords[pos++]!);
    }

    do {
      if (row < mapRows && col >= 0 && grid[row * mapCols + col] === -1) {
        utah(row, col, codewords[pos++]!);
      }
      row -= 2;
      col += 2;
    } while (row >= 0 && col < mapCols);
    row += 1;
    col += 3;

    do {
      if (row >= 0 && col < mapCols && grid[row * mapCols + col] === -1) {
        utah(row, col, codewords[pos++]!);
      }
      row += 2;
      col -= 2;
    } while (row < mapRows && col >= 0);
    row += 3;
    col += 1;
  } while (row < mapRows || col < mapCols);

  if (grid[mapRows * mapCols - 1] === -1) {
    grid[mapRows * mapCols - 1] = 1;
    grid[mapRows * mapCols - mapCols - 2] = 1;
  }

  return grid.map((cell) => cell === 1);
}

export function generateDataMatrix(payload: string, gs1Fnc1Prefix?: boolean): BitMatrix {
  if (payload.length === 0) {
    throw new Error('Data Matrix payload must not be empty');
  }
  const useFnc1 = gs1Fnc1Prefix ?? !/^https?:\/\//i.test(payload.trim());
  const encoded = encodeDataMatrixAscii(payload, useFnc1);
  const spec = DM_SYMBOL_TABLE.find((entry) => entry.dataCw >= encoded.length);
  if (!spec) {
    throw new Error(
      `Data Matrix payload (${encoded.length} codewords) exceeds supported 80x80 ECC 200 capacity`,
    );
  }

  const padded = [...encoded];
  if (padded.length < spec.dataCw) {
    padded.push(129);
    while (padded.length < spec.dataCw) {
      const pos1Based = padded.length + 1;
      const rand = ((149 * pos1Based) % 253) + 1;
      const val = 129 + rand;
      padded.push(val <= 254 ? val : val - 254);
    }
  }

  // Interleaved ECC blocks per ISO/IEC 16022
  const blockDataSize = Math.floor(spec.dataCw / spec.blocks);
  const blockEccSize = Math.floor(spec.eccCw / spec.blocks);
  const eccChunks: number[][] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const blockData: number[] = [];
    for (let i = b; i < padded.length; i += spec.blocks) {
      blockData.push(padded[i]!);
    }
    if (blockData.length !== blockDataSize) {
      throw new Error('Data Matrix internal block alignment mismatch');
    }
    eccChunks.push(computeReedSolomonEcc(blockData, blockEccSize, DM_GF, 1));
  }

  const allCodewords = [...padded];
  for (let i = 0; i < blockEccSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      allCodewords.push(eccChunks[b]![i]!);
    }
  }

  const mapSide = spec.regionRows * spec.regionsPerSide;
  const placed = buildDataMatrixPlacementMatrix(allCodewords, mapSide, mapSide);

  // Assemble full symbol including L-shaped alignment borders and alternating clocks
  const fullSize = spec.size;
  const fullModules = new Array<boolean>(fullSize * fullSize).fill(false);
  const stepRegionW = spec.regionCols + 2;
  const stepRegionH = spec.regionRows + 2;

  for (let ry = 0; ry < spec.regionsPerSide; ry += 1) {
    for (let rx = 0; rx < spec.regionsPerSide; rx += 1) {
      const baseY = ry * stepRegionH;
      const baseX = rx * stepRegionW;

      // Top clock & bottom solid
      for (let x = 0; x < stepRegionW; x += 1) {
        fullModules[baseY * fullSize + (baseX + x)] = x % 2 === 0;
        fullModules[(baseY + stepRegionH - 1) * fullSize + (baseX + x)] = true;
      }
      // Left solid & right clock
      for (let y = 0; y < stepRegionH; y += 1) {
        fullModules[(baseY + y) * fullSize + baseX] = true;
        fullModules[(baseY + y) * fullSize + (baseX + stepRegionW - 1)] = y % 2 === 1;
      }
      // Copy mapped region interior
      for (let y = 0; y < spec.regionRows; y += 1) {
        for (let x = 0; x < spec.regionCols; x += 1) {
          const mapY = ry * spec.regionRows + y;
          const mapX = rx * spec.regionCols + x;
          fullModules[(baseY + 1 + y) * fullSize + (baseX + 1 + x)] = placed[mapY * mapSide + mapX]!;
        }
      }
    }
  }

  return {
    kind: 'data_matrix',
    rows: fullSize,
    cols: fullSize,
    modules: fullModules,
    versionLabel: `DM-${fullSize}x${fullSize}-ECC200`,
  };
}

// ============================================================================
// 5. Deterministic SVG & Pure TypeScript PNG Renderers
// ============================================================================

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderMatrixSvg(matrix: BitMatrix, options: MatrixRenderOptions = {}): string {
  const defaultQuiet = matrix.kind === 'qr_code' ? 4 : 2;
  const quietZone = options.quietZone ?? defaultQuiet;
  const modulePx = options.moduleSizePx ?? 6;
  const darkColor = options.darkColor ?? '#0F172A';
  const lightColor = options.lightColor ?? '#FFFFFF';
  const totalCols = matrix.cols + quietZone * 2;
  const totalRows = matrix.rows + quietZone * 2;
  const widthPx = totalCols * modulePx;
  const heightPx = totalRows * modulePx;

  const pathCommands: string[] = [];
  for (let r = 0; r < matrix.rows; r += 1) {
    for (let c = 0; c < matrix.cols; c += 1) {
      if (matrix.modules[r * matrix.cols + c]) {
        const x = (c + quietZone) * modulePx;
        const y = (r + quietZone) * modulePx;
        pathCommands.push(`M${x} ${y}h${modulePx}v${modulePx}h-${modulePx}z`);
      }
    }
  }

  const titleEl = options.title ? `<title>${escapeXmlAttr(options.title)}</title>` : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthPx} ${heightPx}" width="${widthPx}" height="${heightPx}" shape-rendering="crispEdges" role="img" data-carrier="${matrix.kind}" data-version="${escapeXmlAttr(matrix.versionLabel)}">`,
    titleEl,
    `<rect width="${widthPx}" height="${heightPx}" fill="${escapeXmlAttr(lightColor)}" />`,
    `<path d="${pathCommands.join('')}" fill="${escapeXmlAttr(darkColor)}" />`,
    '</svg>',
  ]
    .filter(Boolean)
    .join('');
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crcInput = chunk.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return chunk;
}

function encodeUncompressedZlib(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const totalLen = 2 + raw.length + blockCount * 5 + 4;
  const out = new Uint8Array(totalLen);
  let pos = 0;

  // Zlib header: CM=8 (deflate), CINFO=7 (32K window), FCHECK making 0x7801 % 31 === 0
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  for (let i = 0; i < blockCount; i += 1) {
    const start = i * maxBlock;
    const end = Math.min(raw.length, start + maxBlock);
    const slice = raw.subarray(start, end);
    const isFinal = i === blockCount - 1 ? 1 : 0;
    const len = slice.length;
    const nlen = (~len) & 0xffff;

    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(slice, pos);
    pos += len;
  }

  const adler = adler32(raw);
  const view = new DataView(out.buffer);
  view.setUint32(pos, adler, false);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1]! : 0;
    const b2 = has2 ? bytes[i + 2]! : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    result += chars[(triplet >>> 18) & 63]!;
    result += chars[(triplet >>> 12) & 63]!;
    result += has1 ? chars[(triplet >>> 6) & 63]! : '=';
    result += has2 ? chars[triplet & 63]! : '=';
  }
  return result;
}

export function renderMatrixPng(
  matrix: BitMatrix,
  options: Pick<MatrixRenderOptions, 'quietZone' | 'moduleSizePx'> = {},
): PngArtifact {
  const quietZone = options.quietZone ?? (matrix.kind === 'qr_code' ? 4 : 2);
  const modulePx = options.moduleSizePx ?? 6;
  const width = (matrix.cols + quietZone * 2) * modulePx;
  const height = (matrix.rows + quietZone * 2) * modulePx;

  // Grayscale (colorType 0, bitDepth 8): 1 filter byte (0) + width pixel bytes per row
  const stride = 1 + width;
  const rawScanlines = new Uint8Array(height * stride);
  rawScanlines.fill(255);

  for (let py = 0; py < height; py += 1) {
    rawScanlines[py * stride] = 0; // Filter type 0 (None)
  }

  for (let r = 0; r < matrix.rows; r += 1) {
    for (let c = 0; c < matrix.cols; c += 1) {
      if (!matrix.modules[r * matrix.cols + c]) {
        continue;
      }
      const startY = (r + quietZone) * modulePx;
      const startX = (c + quietZone) * modulePx;
      for (let dy = 0; dy < modulePx; dy += 1) {
        const rowOffset = (startY + dy) * stride + 1;
        for (let dx = 0; dx < modulePx; dx += 1) {
          rawScanlines[rowOffset + startX + dx] = 15; // Deep slate #0F...
        }
      }
    }
  }

  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth 8
  ihdrData[9] = 0; // grayscale
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // no interlace

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdrData);
  const idatChunk = makePngChunk('IDAT', encodeUncompressedZlib(rawScanlines));
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const bytes = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let cursor = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    bytes.set(part, cursor);
    cursor += part.length;
  }

  const base64 = bytesToBase64(bytes);
  return {
    bytes,
    base64,
    dataUrl: `data:image/png;base64,${base64}`,
    width,
    height,
  };
}

export function generateCarrierArtifacts(
  passport: BatteryPassport,
  options: MatrixRenderOptions & { carrierType?: DataCarrierType; ecLevel?: QrErrorCorrectionLevel } = {},
): CarrierArtifactBundle {
  const digitalLinkUri = passport.passportGovernance.gs1DigitalLinkUri;
  const parsed = parseGs1DigitalLinkUri(digitalLinkUri);
  if (!parsed.isCheckDigitValid) {
    throw new Error(
      `GS1 Digital Link GTIN "${parsed.gtin}" failed Modulo-10 check digit validation`,
    );
  }

  const carrierType = options.carrierType ?? passport.passportGovernance.dataCarrierType;
  const matrix =
    carrierType === 'data_matrix'
      ? generateDataMatrix(digitalLinkUri, false)
      : generateQrMatrix(digitalLinkUri, options.ecLevel ?? 'M');

  const svg = renderMatrixSvg(matrix, {
    ...options,
    title: options.title ?? `EU Battery Passport ${passport.generalProductInfo.batteryUniqueIdentifier}`,
  });
  const png = renderMatrixPng(matrix, options);

  return {
    digitalLinkUri,
    carrierType,
    matrix,
    svg,
    png,
  };
}
