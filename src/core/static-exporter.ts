import {
  PASSPORT_CATEGORIES,
  getFieldsByCategory,
  type AccessTier,
  type BatteryPassport,
  type DataCarrierType,
} from './types.ts';
import { crc32, generateCarrierArtifacts } from './gs1.ts';
import { serializePassportJsonLd } from './jsonld.ts';
import { projectPassportByAccessTier } from './validator.ts';

export interface PdfLabelOptions {
  readonly pageSize?: 'label_105x74' | 'a4';
  readonly carrierType?: DataCarrierType;
}

export interface StaticZipOptions {
  readonly accessTier?: AccessTier;
  readonly carrierType?: DataCarrierType;
  readonly generatedAt?: Date;
  readonly demoNotice?: boolean;
}

export interface ZipManifestEntry {
  readonly path: string;
  readonly sizeBytes: number;
  readonly crc32Hex: string;
}

export interface StaticZipArtifact {
  readonly fileName: string;
  readonly accessTier: AccessTier;
  readonly zipBytes: Uint8Array;
  readonly files: readonly ZipManifestEntry[];
  readonly html: string;
  readonly jsonLd: string;
  readonly labelPdf: Uint8Array;
}

export interface ZipInputEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly modifiedAt?: Date;
}

export interface ParsedZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly crc32: number;
  readonly uncompressedSize: number;
}

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

// ============================================================================
// 1. Pure TypeScript Vector PDF 1.4 Compliance Label Generator
// ============================================================================

export interface PdfLabelTextSupport {
  readonly hasUnsupportedChars: boolean;
  readonly affectedFields: readonly string[];
}

function foldToWinAnsiBase(text: string): string {
  const expandedGerman = text
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('·', '.')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replaceAll('°', ' deg')
    .replaceAll('Ω', 'Ohm')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('Ä', 'Ae')
    .replaceAll('Ö', 'Oe')
    .replaceAll('Ü', 'Ue')
    .replaceAll('ß', 'ss');
  return expandedGerman.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function sanitizePdfText(
  text: string,
  fallbackText = '[Non-Latin text - see QR/Digital Link]',
): { text: string; hadUnsupportedChars: boolean } {
  const folded = foldToWinAnsiBase(text);
  const hasUnsupportedChars = /[^\x20-\x7e]/.test(folded);
  if (!hasUnsupportedChars) {
    return { text: folded, hadUnsupportedChars: false };
  }
  const stripped = folded
    .replace(/[^\x20-\x7e]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\(\s*\)/g, '')
    .trim();
  if (stripped.length === 0) {
    return { text: fallbackText, hadUnsupportedChars: true };
  }
  return {
    text: `${stripped} [UTF-8]`,
    hadUnsupportedChars: true,
  };
}

export function checkPdfLabelTextSupport(passport: BatteryPassport): PdfLabelTextSupport {
  const gen = passport.generalProductInfo;
  const checks: Array<[string, string]> = [
    ['BP-GEN-04', gen.batteryModelName],
    ['BP-GEN-06', gen.manufacturerName],
    ['BP-GEN-01', gen.batteryUniqueIdentifier],
    ['BP-GOV-01', passport.passportGovernance.gs1DigitalLinkUri],
  ];
  const affectedFields: string[] = [];
  for (const [fieldId, val] of checks) {
    if (sanitizePdfText(val).hadUnsupportedChars) {
      affectedFields.push(fieldId);
    }
  }
  return {
    hasUnsupportedChars: affectedFields.length > 0,
    affectedFields,
  };
}

function escapePdfLiteral(text: string, fallbackText?: string): string {
  return sanitizePdfText(text, fallbackText).text
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

function wrapTextByChars(text: string, maxChars: number): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) {
    return [clean];
  }
  const lines: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    lines.push(clean.slice(cursor, cursor + maxChars));
    cursor += maxChars;
  }
  return lines;
}

function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const clean = text.trim();
  if (clean.length === 0) {
    return [''];
  }
  if (clean.length <= maxChars) {
    return [clean];
  }
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      for (const chunk of wrapTextByChars(word, maxChars)) {
        lines.push(chunk);
      }
      continue;
    }
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }

  if (lines.length <= maxLines) {
    return lines;
  }
  const clipped = lines.slice(0, maxLines);
  const last = clipped[maxLines - 1]!;
  clipped[maxLines - 1] =
    last.length > maxChars - 3 ? `${last.slice(0, Math.max(1, maxChars - 3))}...` : `${last}...`;
  return clipped;
}

/**
 * Draws the crossed-out wheeled bin separate collection symbol (EU 2023/1542 Annex VI Pt. B)
 * as crisp PDF vector line primitives inside a box at (x, y) of size `s`.
 */
function buildSeparateCollectionSymbolOps(x: number, y: number, s: number): string[] {
  const binX = x + s * 0.24;
  const binY = y + s * 0.22;
  const binW = s * 0.52;
  const binH = s * 0.56;
  const wheelR = s * 0.08;
  return [
    '0.059 0.090 0.165 RG 0.85 w',
    // Bin body + lid
    `${binX.toFixed(2)} ${binY.toFixed(2)} ${binW.toFixed(2)} ${binH.toFixed(2)} re S`,
    `${(binX - s * 0.06).toFixed(2)} ${(binY + binH).toFixed(2)} m ${(binX + binW + s * 0.06).toFixed(2)} ${(binY + binH).toFixed(2)} l S`,
    // Wheel rectangle indicator
    `${(binX + binW - wheelR * 1.6).toFixed(2)} ${(binY - wheelR * 1.4).toFixed(2)} ${(wheelR * 1.6).toFixed(2)} ${(wheelR * 1.4).toFixed(2)} re S`,
    // Bottom bar under bin
    `${(x + s * 0.16).toFixed(2)} ${(y + s * 0.08).toFixed(2)} m ${(x + s * 0.84).toFixed(2)} ${(y + s * 0.08).toFixed(2)} l S`,
    // Cross-out X
    `${(x + s * 0.1).toFixed(2)} ${(y + s * 0.16).toFixed(2)} m ${(x + s * 0.9).toFixed(2)} ${(y + s * 0.9).toFixed(2)} l S`,
    `${(x + s * 0.1).toFixed(2)} ${(y + s * 0.9).toFixed(2)} m ${(x + s * 0.9).toFixed(2)} ${(y + s * 0.16).toFixed(2)} l S`,
  ];
}

export function generateLabelPdf(
  passport: BatteryPassport,
  options: PdfLabelOptions = {},
): Uint8Array {
  const support = checkPdfLabelTextSupport(passport);
  if (support.hasUnsupportedChars) {
    // A compliance label must never print substituted product data.
    throw new Error(
      `Label PDF cannot print the characters in ${support.affectedFields.join(', ')} yet (no embedded Unicode font). No label was generated.`,
    );
  }
  const pageSize = options.pageSize ?? 'label_105x74';
  const pageWidth = pageSize === 'a4' ? 595.28 : 297.64; // 105mm = 297.64pt
  const pageHeight = pageSize === 'a4' ? 841.89 : 209.76; // 74mm = 209.76pt

  const carrier = generateCarrierArtifacts(passport, {
    carrierType: options.carrierType ?? passport.passportGovernance.dataCarrierType,
  });

  const gen = passport.generalProductInfo;
  const cfp = passport.carbonFootprint;
  const prf = passport.performanceDurability;
  const lbl = passport.labelsCertifications;

  const ops: string[] = [];

  const labelW = 297.64;
  const labelH = 209.76;
  const ox = pageSize === 'a4' ? (pageWidth - labelW) / 2 : 0;
  const oy = pageSize === 'a4' ? pageHeight - labelH - 48 : 0;

  // Outer card background & 1pt border
  ops.push('1 1 1 rg');
  ops.push(`${ox.toFixed(2)} ${oy.toFixed(2)} ${labelW.toFixed(2)} ${labelH.toFixed(2)} re f`);
  ops.push('0.796 0.835 0.882 RG 0.75 w');
  ops.push(
    `${(ox + 6).toFixed(2)} ${(oy + 6).toFixed(2)} ${(labelW - 12).toFixed(2)} ${(labelH - 12).toFixed(2)} re S`,
  );

  // Header band (#0F766E Deep Industrial Teal)
  const headerH = 22;
  const headerY = oy + labelH - 6 - headerH;
  ops.push('0.059 0.463 0.431 rg');
  ops.push(`${(ox + 6).toFixed(2)} ${headerY.toFixed(2)} ${(labelW - 12).toFixed(2)} ${headerH} re f`);

  ops.push('BT /F2 8 Tf 1 1 1 rg');
  ops.push(
    `1 0 0 1 ${(ox + 12).toFixed(2)} ${(headerY + 7.5).toFixed(2)} Tm (EU BATTERY PASSPORT | REG. (EU) 2023/1542) Tj ET`,
  );

  const catLabel =
    gen.batteryCategory === 'INDUSTRIAL_GT_2KWH' ? 'IND >2KWH' : gen.batteryCategory;
  ops.push('BT /F2 8 Tf 1 1 1 rg');
  ops.push(
    `1 0 0 1 ${(ox + labelW - 62).toFixed(2)} ${(headerY + 7.5).toFixed(2)} Tm (${escapePdfLiteral(catLabel)}) Tj ET`,
  );

  // Vector 2D Data Carrier box on left side
  const matrixBoxSize = 96;
  const matrixOriginX = ox + 14;
  const matrixOriginY = headerY - 12 - matrixBoxSize;
  const quiet = carrier.matrix.kind === 'qr_code' ? 2 : 1;
  const totalGrid = carrier.matrix.cols + quiet * 2;
  const modPt = matrixBoxSize / totalGrid;

  ops.push('0.059 0.090 0.165 rg');
  for (let r = 0; r < carrier.matrix.rows; r += 1) {
    for (let c = 0; c < carrier.matrix.cols; c += 1) {
      if (!carrier.matrix.modules[r * carrier.matrix.cols + c]) {
        continue;
      }
      const x = matrixOriginX + (c + quiet) * modPt;
      const y = matrixOriginY + (totalGrid - 1 - (r + quiet)) * modPt;
      ops.push(`${x.toFixed(3)} ${y.toFixed(3)} ${modPt.toFixed(3)} ${modPt.toFixed(3)} re f`);
    }
  }

  ops.push('BT /F3 6 Tf 0.278 0.333 0.412 rg');
  ops.push(
    `1 0 0 1 ${matrixOriginX.toFixed(2)} ${(matrixOriginY - 9).toFixed(2)} Tm (${escapePdfLiteral(carrier.matrix.versionLabel)}) Tj ET`,
  );

  // Right-side compliance metadata column (word-wrapped with dynamic line spacing)
  const textX = ox + 120;
  let lineY = headerY - 14;

  const drawText = (
    font: '/F1' | '/F2' | '/F3',
    size: number,
    rgb: string,
    text: string,
    y: number,
    fallbackText?: string,
  ) => {
    ops.push(`BT ${font} ${size} Tf ${rgb} rg`);
    ops.push(
      `1 0 0 1 ${textX.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfLiteral(text, fallbackText)}) Tj ET`,
    );
  };

  const modelSafe = sanitizePdfText(
    gen.batteryModelName,
    `Model (${gen.batteryCategory}) [UTF-8]`,
  ).text;
  const modelLines = wrapTextLines(modelSafe, 32, 2);
  const modelFontSize = modelLines.length > 1 ? 7.5 : 8.5;
  for (const line of modelLines) {
    drawText('/F2', modelFontSize, '0.059 0.090 0.165', line, lineY);
    lineY -= modelLines.length > 1 ? 9.5 : 11;
  }

  const mfgSafe = sanitizePdfText(
    gen.manufacturerName,
    `Manufacturer (${gen.manufacturingCountryCode}) [UTF-8]`,
  ).text;
  const mfgLines = wrapTextLines(`Mfg: ${mfgSafe} (${gen.manufacturingCountryCode})`, 38, 2);
  const mfgFontSize = mfgLines.length > 1 ? 6.5 : 7;
  for (const line of mfgLines) {
    drawText('/F1', mfgFontSize, '0.278 0.333 0.412', line, lineY);
    lineY -= mfgLines.length > 1 ? 8.5 : 10;
  }

  const idLines = wrapTextLines(`ID: ${gen.batteryUniqueIdentifier}`, 36, 2);
  for (const line of idLines) {
    drawText('/F3', 6.5, '0.059 0.090 0.165', line, lineY);
    lineY -= idLines.length > 1 ? 8.5 : 10;
  }

  drawText(
    '/F1',
    6.8,
    '0.059 0.090 0.165',
    `Spec: ${prf.ratedEnergyKwh} kWh | ${prf.nominalVoltageV} V | ${gen.batteryWeightKg} kg | ${passport.materialComposition.batteryChemistry}`,
    lineY,
  );
  lineY -= 9.5;
  drawText(
    '/F1',
    6.8,
    '0.059 0.090 0.165',
    `CFP: ${cfp.carbonFootprintPerKwhKgCo2e} kgCO2e/kWh (Class ${cfp.carbonFootprintPerformanceClass})`,
    lineY,
  );
  lineY -= 9.5;
  drawText(
    '/F1',
    6.5,
    '0.278 0.333 0.412',
    `Mfg Date: ${gen.manufacturingDate} | Status: ${gen.batteryStatus} | Cd/Pb: ${lbl.cadmiumLeadSymbol}`,
    lineY,
  );

  // Separate collection vector symbol + CE compliance badge
  const symY = Math.min(matrixOriginY - 2, lineY - 25);
  if (lbl.separateCollectionSymbol) {
    ops.push(...buildSeparateCollectionSymbolOps(textX, symY, 22));
  }
  if (lbl.ceMarkingPresent) {
    ops.push('BT /F2 11 Tf 0.059 0.090 0.165 rg');
    ops.push(`1 0 0 1 ${(textX + 28).toFixed(2)} ${(symY + 6).toFixed(2)} Tm (CE) Tj ET`);
  }
  ops.push('BT /F1 6.5 Tf 0.278 0.333 0.412 rg');
  ops.push(
    `1 0 0 1 ${(textX + 52).toFixed(2)} ${(symY + 7).toFixed(2)} Tm (${escapePdfLiteral(lbl.separateCollectionSymbol ? 'Separate Collection Required' : 'Missing Collection Mark')}) Tj ET`,
  );

  // Footer GS1 Digital Link URI strip
  const footerLineY = oy + 24;
  ops.push('0.886 0.910 0.941 RG 0.5 w');
  ops.push(`${(ox + 12).toFixed(2)} ${(footerLineY + 9).toFixed(2)} ${(labelW - 24).toFixed(2)} 0 re S`);
  const uriLines = wrapTextByChars(carrier.digitalLinkUri, 68).slice(0, 2);
  let uriY = footerLineY;
  for (const uriLine of uriLines) {
    ops.push('BT /F3 5.8 Tf 0.059 0.463 0.431 rg');
    ops.push(`1 0 0 1 ${(ox + 14).toFixed(2)} ${uriY.toFixed(2)} Tm (${escapePdfLiteral(uriLine)}) Tj ET`);
    uriY -= 8.5;
  }

  const streamContent = `${ops.join('\n')}\n`;
  const streamBytes = UTF8_ENCODER.encode(streamContent);

  const objects: Uint8Array[] = [
    UTF8_ENCODER.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    UTF8_ENCODER.encode('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    UTF8_ENCODER.encode(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    ),
    UTF8_ENCODER.encode('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'),
    UTF8_ENCODER.encode('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'),
    UTF8_ENCODER.encode('6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n'),
  ];

  const streamHead = UTF8_ENCODER.encode(`7 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
  const streamTail = UTF8_ENCODER.encode('endstream\nendobj\n');
  const obj7 = new Uint8Array(streamHead.length + streamBytes.length + streamTail.length);
  obj7.set(streamHead, 0);
  obj7.set(streamBytes, streamHead.length);
  obj7.set(streamTail, streamHead.length + streamBytes.length);
  objects.push(obj7);

  const pdfHeader = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ]);

  const chunks: Uint8Array[] = [pdfHeader];
  const offsets: number[] = [];
  let offset = pdfHeader.length;

  for (const objBytes of objects) {
    offsets.push(offset);
    chunks.push(objBytes);
    offset += objBytes.length;
  }

  const xrefOffset = offset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (const off of offsets) {
    xrefLines.push(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  const trailer =
    `${xrefLines.join('')}` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(UTF8_ENCODER.encode(trailer));

  const totalSize = chunks.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of chunks) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

// ============================================================================
// 2. PKZIP Archive Builder & Reader (Pure TypeScript, STORE method + CRC-32)
// ============================================================================

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export function createZipArchive(entries: readonly ZipInputEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = UTF8_ENCODER.encode(entry.name);
    const data = entry.bytes;
    const checksum = crc32(data);
    const { dosTime, dosDate } = toDosTimeDate(entry.modifiedAt ?? new Date());

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, (3 << 8) | 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0o100644 << 16, true);
    cv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, data);
    centralParts.push(centralHeader);
    localOffset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true);

  const totalBytes = localOffset + centralSize + eocd.length;
  const archive = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  return archive;
}

export function readZipEntries(zipBytes: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: End of Central Directory signature not found');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const parsed: ParsedZipEntry[] = [];

  for (let i = 0; i < entryCount; i += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory signature at offset ${cdOffset}`);
    }
    const checksum = view.getUint32(cdOffset + 16, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const uncompSize = view.getUint32(cdOffset + 24, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOff = view.getUint32(cdOffset + 42, true);

    const name = UTF8_DECODER.decode(zipBytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    const localNameLen = view.getUint16(localOff + 26, true);
    const localExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const bytes = zipBytes.slice(dataStart, dataStart + compSize);

    parsed.push({
      name,
      bytes,
      crc32: checksum,
      uncompressedSize: uncompSize,
    });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return parsed;
}

// ============================================================================
// 3. Self-Contained Offline HTML + JSON-LD Static Micro-Site ZIP Bundle
// ============================================================================

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatFieldValueForHtml(value: unknown, unit?: string): string {
  if (value === undefined || value === null) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return 'None declared';
    }
    if (typeof value[0] === 'object') {
      return value
        .map((entry) => {
          const item = entry as Record<string, unknown>;
          return `${String(item.substanceName ?? '')} (CAS ${String(item.casNumber ?? '')}, ${String(item.concentrationPct ?? '')}%)`;
        })
        .join('; ');
    }
    return value.map(String).join(', ');
  }
  if (typeof value === 'object') {
    const range = value as Record<string, unknown>;
    if ('minC' in range && 'maxC' in range) {
      return `${String(range.minC)} .. ${String(range.maxC)} degC`;
    }
    return JSON.stringify(value);
  }
  const str = String(value);
  if (str.startsWith('https://') || str.startsWith('http://')) {
    return `<a href="${escapeHtml(str)}" rel="noopener noreferrer" target="_blank">${escapeHtml(str)}</a>`;
  }
  return unit ? `${escapeHtml(str)} <span class="unit">${escapeHtml(unit)}</span>` : escapeHtml(str);
}

function renderStaticPassportHtml(
  passport: BatteryPassport,
  accessTier: AccessTier,
  carrierSvg: string,
  demoNotice = false,
): string {
  const projection = projectPassportByAccessTier(passport, accessTier);
  const gen = passport.generalProductInfo;

  const sectionsHtml = PASSPORT_CATEGORIES.map((catMeta) => {
    const catData = projection.data[catMeta.id];
    const fields = getFieldsByCategory(catMeta.id);
    const rows = fields
      .filter((f) => catData && f.path.split('.')[1]! in catData)
      .map((field) => {
        const leafKey = field.path.split('.')[1]!;
        const val = catData![leafKey];
        const renderedVal = formatFieldValueForHtml(val, field.unit);
        return `<tr><td class="mono fid">${escapeHtml(field.id)}</td><td class="attr">${escapeHtml(field.label)}</td><td class="tier-cell"><span class="tier tier-${escapeHtml(field.accessTier)}">${escapeHtml(field.accessTier)}</span></td><td class="mono val">${renderedVal}</td></tr>`;
      })
      .join('\n');

    if (!rows) {
      return '';
    }
    return `<section class="card"><h2>${catMeta.order}. ${escapeHtml(catMeta.title)}</h2><div class="table-wrap"><table><thead><tr><th class="col-fid">Field ID</th><th class="col-attr">Attribute</th><th class="col-tier">Access Tier</th><th class="col-val">Value</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  })
    .filter(Boolean)
    .join('\n');

  const demoNoticeHtml = demoNotice
    ? '\n    <div class="demo-notice" role="note"><strong>DEMO SAMPLE</strong> — Fictional dataset generated by OpenBatteryPass Studio (client-side).</div>'
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>EU Battery Passport — ${escapeHtml(gen.batteryModelName)}</title>
<style>
  :root { color-scheme: light; --bg: #F8FAFC; --surface: #FFFFFF; --border: #E2E8F0; --text: #0F172A; --muted: #475569; --accent: #0F766E; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "IBM Plex Sans", system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); font-size: 14px; line-height: 1.45; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 20px 16px 48px; }
  .demo-notice { background: #F0FDFA; border: 1px solid #99F6E4; border-left: 3px solid var(--accent); border-radius: 4px; padding: 8px 12px; margin-bottom: 12px; font-size: 12px; color: var(--text); }
  .topbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 16px; margin-bottom: 16px; }
  .topbar-info { flex: 1 1 280px; min-width: 0; }
  .topbar-meta { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .badge { display: inline-block; font-family: "IBM Plex Mono", monospace; font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #F0FDFA; color: var(--accent); border: 1px solid #99F6E4; }
  .mono { font-family: "IBM Plex Mono", monospace; font-variant-numeric: tabular-nums; }
  .actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .btn { display: inline-block; padding: 6px 10px; font-size: 12px; border: 1px solid var(--border); border-radius: 4px; color: var(--text); text-decoration: none; background: var(--bg); }
  .btn-primary { background: var(--accent); color: #FFFFFF; border-color: var(--accent); }
  .carrier { border: 1px solid var(--border); border-radius: 4px; padding: 8px; background: #FFFFFF; flex-shrink: 0; }
  .carrier svg { display: block; width: 132px; height: 132px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; margin-bottom: 14px; overflow: hidden; }
  .card h2 { margin: 0; padding: 10px 14px; font-size: 14px; border-bottom: 1px solid var(--border); background: #F8FAFC; }
  .table-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  table { width: 100%; min-width: 760px; border-collapse: collapse; table-layout: auto; }
  th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); white-space: nowrap; }
  .col-fid, .fid { width: 104px; white-space: nowrap; color: var(--muted); font-size: 12px; }
  .col-attr, .attr { width: 220px; min-width: 170px; }
  .col-tier, .tier-cell { width: 112px; white-space: nowrap; }
  .col-val, .val { min-width: 320px; overflow-wrap: anywhere; word-break: normal; }
  .unit { color: var(--muted); font-size: 12px; }
  .tier { font-family: "IBM Plex Mono", monospace; font-size: 11px; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--border); white-space: nowrap; }
  .tier-public { background: #F0FDFA; color: #0F766E; }
  .tier-legitimate_interest { background: #FEFCE8; color: #B45309; }
  .tier-authorities { background: #EEF2FF; color: #4338CA; }
  a { color: var(--accent); }
  @media (max-width: 640px) {
    .wrap { padding: 12px 10px 32px; }
    .topbar { padding: 12px; }
    th, td { padding: 6px 8px; font-size: 12px; }
  }
</style>
</head>
<body>
  <main class="wrap">${demoNoticeHtml}
    <header class="topbar">
      <div class="topbar-info">
        <span class="badge">EU 2023/1542 · ANNEX XIII · TIER: ${escapeHtml(accessTier.toUpperCase())}</span>
        <h1 style="margin:8px 0 4px;font-size:20px;">${escapeHtml(gen.batteryModelName)}</h1>
        <div class="mono topbar-meta">${escapeHtml(gen.batteryUniqueIdentifier)} · ${escapeHtml(gen.manufacturerName)}</div>
        <div class="actions">
          <a class="btn btn-primary" href="./passport.jsonld">Download JSON-LD</a>
          <a class="btn" href="./label.pdf">Print Compliance Label (PDF)</a>
          <a class="btn" href="./carrier.svg">Carrier SVG</a>
        </div>
      </div>
      <div class="carrier" aria-label="GS1 Digital Link Carrier">${carrierSvg}</div>
    </header>
    ${sectionsHtml}
  </main>
</body>
</html>
`;
}

function sanitizeFileSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'battery-passport';
}

export function exportStaticPassportZip(
  passport: BatteryPassport,
  options: StaticZipOptions = {},
): StaticZipArtifact {
  const accessTier = options.accessTier ?? 'public';
  const carrierType = options.carrierType ?? passport.passportGovernance.dataCarrierType;
  const generatedAt = options.generatedAt ?? new Date();

  const carrier = generateCarrierArtifacts(passport, { carrierType });
  const jsonLd = serializePassportJsonLd(passport, { accessTier, pretty: true });
  // The HTML and JSON-LD keep the full text, so only the label is left out.
  const labelSupported = !checkPdfLabelTextSupport(passport).hasUnsupportedChars;
  const labelPdf = labelSupported
    ? generateLabelPdf(passport, { carrierType })
    : UTF8_ENCODER.encode(
        'label.pdf was not generated: this passport has characters the label font cannot print.\n',
      );
  const html = renderStaticPassportHtml(passport, accessTier, carrier.svg, options.demoNotice ?? false);

  const rawEntries: ZipInputEntry[] = [
    { name: 'index.html', bytes: UTF8_ENCODER.encode(html), modifiedAt: generatedAt },
    { name: 'passport.jsonld', bytes: UTF8_ENCODER.encode(jsonLd), modifiedAt: generatedAt },
    { name: 'carrier.svg', bytes: UTF8_ENCODER.encode(carrier.svg), modifiedAt: generatedAt },
    { name: 'carrier.png', bytes: carrier.png.bytes, modifiedAt: generatedAt },
    { name: labelSupported ? 'label.pdf' : 'LABEL_NOT_GENERATED.txt', bytes: labelPdf, modifiedAt: generatedAt },
  ];

  const manifestFiles: ZipManifestEntry[] = rawEntries.map((entry) => ({
    path: entry.name,
    sizeBytes: entry.bytes.length,
    crc32Hex: crc32(entry.bytes).toString(16).padStart(8, '0'),
  }));

  const manifestJson = `${JSON.stringify(
    {
      schemaVersion: passport.passportGovernance.passportSchemaVersion,
      batteryUniqueIdentifier: passport.generalProductInfo.batteryUniqueIdentifier,
      accessTier,
      carrierType,
      gs1DigitalLinkUri: carrier.digitalLinkUri,
      generatedAt: generatedAt.toISOString(),
      files: manifestFiles,
    },
    null,
    2,
  )}\n`;

  const manifestBytes = UTF8_ENCODER.encode(manifestJson);
  const allEntries: ZipInputEntry[] = [
    ...rawEntries,
    { name: 'manifest.json', bytes: manifestBytes, modifiedAt: generatedAt },
  ];
  const allManifestFiles: ZipManifestEntry[] = [
    ...manifestFiles,
    {
      path: 'manifest.json',
      sizeBytes: manifestBytes.length,
      crc32Hex: crc32(manifestBytes).toString(16).padStart(8, '0'),
    },
  ];

  const zipBytes = createZipArchive(allEntries);
  const slug = sanitizeFileSlug(passport.generalProductInfo.batteryUniqueIdentifier);

  return {
    fileName: `${slug}-${accessTier}-passport-bundle.zip`,
    accessTier,
    zipBytes,
    files: allManifestFiles,
    html,
    jsonLd,
    labelPdf,
  };
}
