import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DEMO_SAMPLE_PASSPORTS } from '@/core/samples.ts';
import {
  buildGs1DigitalLinkUri,
  computeGtinCheckDigit,
  crc32,
  encodeDataMatrixAscii,
  extractGtinFromDigitalLink,
  generateCarrierArtifacts,
  generateDataMatrix,
  generateQrMatrix,
  isValidGtin,
  normalizeGtin14,
  parseGs1DigitalLinkUri,
  renderMatrixPng,
  renderMatrixSvg,
} from '@/core/gs1.ts';

function verifyPngStructure(pngBytes: Uint8Array, expectedWidth: number, expectedHeight: number): void {
  const sig = Array.from(pngBytes.subarray(0, 8));
  expect(sig).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let offset = 8;
  const chunkTypes: string[] = [];
  const idatParts: Uint8Array[] = [];

  while (offset < pngBytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4]!,
      pngBytes[offset + 5]!,
      pngBytes[offset + 6]!,
      pngBytes[offset + 7]!,
    );
    const data = pngBytes.subarray(offset + 8, offset + 8 + length);
    const expectedCrc = view.getUint32(offset + 8 + length, false);
    const actualCrc = crc32(pngBytes.subarray(offset + 4, offset + 8 + length));
    expect(actualCrc, `CRC mismatch in PNG chunk ${type}`).toBe(expectedCrc);

    chunkTypes.push(type);
    if (type === 'IHDR') {
      const ihdr = new DataView(data.buffer, data.byteOffset, data.byteLength);
      expect(ihdr.getUint32(0, false)).toBe(expectedWidth);
      expect(ihdr.getUint32(4, false)).toBe(expectedHeight);
    } else if (type === 'IDAT') {
      idatParts.push(data);
    }
    offset += 12 + length;
  }

  expect(chunkTypes).toEqual(['IHDR', 'IDAT', 'IEND']);
  const decompressed = inflateSync(Buffer.concat(idatParts));
  expect(decompressed.length).toBe(expectedHeight * (1 + expectedWidth));
}

describe('GS1 GTIN & Digital Link URI', () => {
  it('computes and validates GTIN-8, GTIN-12, GTIN-13, and GTIN-14 Modulo-10 check digits', () => {
    expect(computeGtinCheckDigit('0426078123001')).toBe('0');
    expect(computeGtinCheckDigit('0426091234002')).toBe('1');
    expect(computeGtinCheckDigit('0426055190003')).toBe('7');

    expect(isValidGtin('04260781230010')).toBe(true);
    expect(isValidGtin('4006381333931')).toBe(true); // valid EAN-13
    expect(isValidGtin('036000291452')).toBe(true); // valid UPC-A
    expect(isValidGtin('96385074')).toBe(true); // valid EAN-8

    expect(isValidGtin('04260781230019')).toBe(false);
    expect(isValidGtin('12345')).toBe(false);
    expect(normalizeGtin14('4006381333931')).toBe('04006381333931');
  });

  it('builds and parses GS1 Digital Link URIs with AI (01), (10), and (21)', () => {
    const uri = buildGs1DigitalLinkUri({
      domain: 'https://id.rheinvolt-demo.example.eu/',
      gtin: '04260781230010',
      lotOrBatch: 'W44',
      serialNumber: 'RV-000142',
      queryParams: { cat: 'EV' },
    });

    expect(uri).toBe(
      'https://id.rheinvolt-demo.example.eu/01/04260781230010/10/W44/21/RV-000142?cat=EV',
    );
    expect(extractGtinFromDigitalLink(uri)).toBe('04260781230010');

    const parsed = parseGs1DigitalLinkUri(uri);
    expect(parsed.gtin14).toBe('04260781230010');
    expect(parsed.isCheckDigitValid).toBe(true);
    expect(parsed.lotOrBatch).toBe('W44');
    expect(parsed.serialNumber).toBe('RV-000142');
    expect(parsed.queryParams.cat).toBe('EV');
  });

  it('rejects invalid GTIN check digits or malformed Digital Link URIs', () => {
    expect(() =>
      buildGs1DigitalLinkUri({
        domain: 'https://id.example.eu',
        gtin: '04260781230019',
      }),
    ).toThrow(/Modulo-10/);

    expect(() => parseGs1DigitalLinkUri('https://example.eu/missing-gtin')).toThrow(/AI \(01\)/);
  });
});

describe('ISO/IEC 18004 QR Code & ISO/IEC 16022 Data Matrix', () => {
  it('generates valid QR matrices with finder patterns and timing strips across versions and EC levels', () => {
    const small = generateQrMatrix('https://id.eu/01/04260781230010', 'M');
    expect(small.rows).toBe(small.cols);
    expect(small.rows).toBeGreaterThanOrEqual(21);
    expect(small.modules).toHaveLength(small.rows * small.cols);

    // Top-left 7x7 finder outer corners & center dot
    expect(small.modules[0]).toBe(true);
    expect(small.modules[6]).toBe(true);
    expect(small.modules[1 * small.cols + 1]).toBe(false);
    expect(small.modules[3 * small.cols + 3]).toBe(true);

    // Timing strip row 6 alternating
    expect(small.modules[6 * small.cols + 8]).toBe(true);
    expect(small.modules[6 * small.cols + 9]).toBe(false);

    // Multi-block V7+ and V12 capacity tests
    const longUri =
      'https://pass.rheinvolt-demo.example.eu/01/04260781230010/10/BATCH-2026W44-BOEBLINGEN/21/DEMO-RV-EV-NMC811-2026-000142?model=RV77&class=B';
    const v7Plus = generateQrMatrix(longUri, 'Q');
    expect(v7Plus.rows).toBeGreaterThanOrEqual(45);
    expect(v7Plus.versionLabel).toMatch(/^QR-V\d+-Q-M\d$/);

    const v12Matrix = generateQrMatrix('A'.repeat(280), 'M');
    expect(v12Matrix.rows).toBe(65);
    expect(v12Matrix.versionLabel).toMatch(/^QR-V12-M-M\d$/);
  });

  it('generates valid ECC 200 GS1 Data Matrix symbols with L-finder and clock edges across sizes', () => {
    for (const payload of [
      '0104260781230010',
      'https://openbatterypass-studio.pages.dev/demo/01/04260912340021/21/DEMO-BD-LMT-008914',
      'https://pass.hansegrid-demo.example.eu/01/04260551900037/10/BATCH2026-NINGDE/21/DEMO-HG-IND-000512?ver=2.0.0&cat=INDUSTRIAL_GT_2KWH',
      `https://pass.example.eu/01/04260781230010/21/${'X'.repeat(240)}`,
    ]) {
      const dm = generateDataMatrix(payload, true);
      expect(dm.kind).toBe('data_matrix');
      expect(dm.rows).toBe(dm.cols);
      expect(dm.modules).toHaveLength(dm.rows * dm.cols);

      // Left column solid dark, bottom row solid dark
      for (let r = 0; r < dm.rows; r += 1) {
        expect(dm.modules[r * dm.cols]).toBe(true);
      }
      for (let c = 0; c < dm.cols; c += 1) {
        expect(dm.modules[(dm.rows - 1) * dm.cols + c]).toBe(true);
      }
      // Top row alternating clock starting with dark
      for (let c = 0; c < dm.cols; c += 1) {
        expect(dm.modules[c]).toBe(c % 2 === 0);
      }
    }
  });

  it('renders crisp SVG and chunk-valid PNG outputs for all 3 DEMO battery passports', () => {
    for (const sample of DEMO_SAMPLE_PASSPORTS) {
      const bundle = generateCarrierArtifacts(sample.passport, {
        moduleSizePx: 4,
        quietZone: 2,
      });

      expect(bundle.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(bundle.svg).toContain('<path d="');
      expect(bundle.svg).toContain(`data-carrier="${sample.passport.passportGovernance.dataCarrierType}"`);

      const expectedSide = (bundle.matrix.cols + 4) * 4;
      expect(bundle.png.width).toBe(expectedSide);
      expect(bundle.png.height).toBe(expectedSide);
      expect(bundle.png.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
      verifyPngStructure(bundle.png.bytes, expectedSide, expectedSide);

      // Ensure explicit SVG/PNG helpers work directly on either matrix
      const svgDirect = renderMatrixSvg(bundle.matrix);
      const pngDirect = renderMatrixPng(bundle.matrix);
      expect(svgDirect).toContain('shape-rendering="crispEdges"');
      verifyPngStructure(pngDirect.bytes, pngDirect.width, pngDirect.height);
    }
  });

  it('does not inject leading FNC1 (codeword 232) when encoding GS1 Digital Link HTTP(S) URLs', () => {
    const uri = 'https://openbatterypass-studio.pages.dev/demo/01/04260912340021/21/DEMO-BD-LMT-008914';
    const noFnc1Codewords = encodeDataMatrixAscii(uri, false);
    const withFnc1Codewords = encodeDataMatrixAscii(uri, true);
    expect(noFnc1Codewords[0]).not.toBe(232);
    expect(withFnc1Codewords[0]).toBe(232);

    const defaultMatrix = generateDataMatrix(uri);
    const explicitFalseMatrix = generateDataMatrix(uri, false);
    const explicitTrueMatrix = generateDataMatrix(uri, true);
    expect(defaultMatrix.modules).toEqual(explicitFalseMatrix.modules);
    expect(defaultMatrix.modules).not.toEqual(explicitTrueMatrix.modules);

    // Element strings (non-HTTP) still include leading FNC1
    expect(generateDataMatrix('0104260781230010').modules).toEqual(
      generateDataMatrix('0104260781230010', true).modules,
    );
  });

  it('parses path-prefixed GS1 Digital Link URI for the live Cloudflare Pages demo sample', () => {
    const demoUri = 'https://openbatterypass-studio.pages.dev/demo/01/04260912340021/21/DEMO-BD-LMT-008914';
    expect(extractGtinFromDigitalLink(demoUri)).toBe('04260912340021');
    const parsed = parseGs1DigitalLinkUri(demoUri);
    expect(parsed.origin).toBe('https://openbatterypass-studio.pages.dev');
    expect(parsed.gtin14).toBe('04260912340021');
    expect(parsed.isCheckDigitValid).toBe(true);
    expect(parsed.serialNumber).toBe('DEMO-BD-LMT-008914');
  });
});
