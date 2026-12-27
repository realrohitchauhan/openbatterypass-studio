import { describe, expect, it } from 'vitest';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
} from '@/core/samples.ts';
import { crc32 } from '@/core/gs1.ts';
import { exportPassportToJsonLd, serializePassportJsonLd } from '@/core/jsonld.ts';
import {
  exportStaticPassportZip,
  generateLabelPdf,
  readZipEntries,
} from '@/core/static-exporter.ts';

const DECODER = new TextDecoder();

describe('JSON-LD Exporter (src/core/jsonld.ts)', () => {
  it('serializes valid BatteryPass v2.0 JSON-LD with Annex XIII tier projection', () => {
    const publicDoc = exportPassportToJsonLd(DEMO_EV_NMC_PASSPORT, { accessTier: 'public' });
    expect(publicDoc['@id']).toBe(DEMO_EV_NMC_PASSPORT.generalProductInfo.passportIdentifier);
    expect(publicDoc['@type']).toEqual(['eu2023:BatteryPassport', 'bp:BatteryPassV2']);
    expect(publicDoc.accessTier).toBe('public');
    expect(publicDoc.redactedFieldCount).toBeGreaterThan(0);
    expect(publicDoc.data.generalProductInfo?.economicOperatorId).toBeUndefined();
    expect(publicDoc.data.performanceDurability?.stateOfHealthPct).toBeUndefined();

    const fullJson = serializePassportJsonLd(DEMO_EV_NMC_PASSPORT, { accessTier: 'authorities' });
    const parsed = JSON.parse(fullJson) as ReturnType<typeof exportPassportToJsonLd>;
    expect(parsed.redactedFieldCount).toBe(0);
    expect(parsed.visibleFieldCount).toBe(92);
    expect(parsed.data.generalProductInfo?.economicOperatorId).toBe('DE4829103847120');
  });
});

describe('Printable EU Label PDF Generator (src/core/static-exporter.ts)', () => {
  it('generates valid PDF 1.4 binary with vector separate-collection symbol and exact xref offsets', () => {
    for (const [passport, pageSize] of [
      [DEMO_EV_NMC_PASSPORT, 'label_105x74'] as const,
      [DEMO_LMT_LFP_PASSPORT, 'a4'] as const,
      [DEMO_INDUSTRIAL_BESS_PASSPORT, 'label_105x74'] as const,
    ]) {
      const pdfBytes = generateLabelPdf(passport, { pageSize });
      const pdfText = DECODER.decode(pdfBytes);

      expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
      expect(pdfText.endsWith('%%EOF\n')).toBe(true);
      expect(pdfText).toContain('/Type /Catalog');
      expect(pdfText).toContain('/Type /Page');
      expect(pdfText).toContain('EU BATTERY PASSPORT | REG. (EU) 2023/1542');
      expect(pdfText).toContain('Separate Collection Required');
      expect(pdfText).toContain('(CE) Tj');
      expect(pdfText).toContain(passport.generalProductInfo.batteryUniqueIdentifier);

      const startxrefMatch = /startxref\n(\d+)\n%%EOF\n$/.exec(pdfText);
      expect(startxrefMatch).not.toBeNull();
      const xrefOffset = Number(startxrefMatch![1]);
      expect(DECODER.decode(pdfBytes.subarray(xrefOffset, xrefOffset + 4))).toBe('xref');
    }
  });
});

describe('Static HTML + JSON-LD ZIP Bundle Exporter (src/core/static-exporter.ts)', () => {
  it('packages valid PKZIP with matching CRC-32s, HTML, JSON-LD, SVG, PNG, PDF, and manifest', () => {
    const bundle = exportStaticPassportZip(DEMO_EV_NMC_PASSPORT, { accessTier: 'public' });

    expect(bundle.fileName).toBe('demo-rv-ev-nmc811-2026-000142-public-passport-bundle.zip');
    expect(bundle.files.map((f) => f.path)).toEqual([
      'index.html',
      'passport.jsonld',
      'carrier.svg',
      'carrier.png',
      'label.pdf',
      'manifest.json',
    ]);

    const entries = readZipEntries(bundle.zipBytes);
    expect(entries).toHaveLength(6);

    for (const entry of entries) {
      expect(entry.bytes.length).toBe(entry.uncompressedSize);
      expect(crc32(entry.bytes)).toBe(entry.crc32);
    }

    const htmlEntry = entries.find((e) => e.name === 'index.html')!;
    const htmlStr = DECODER.decode(htmlEntry.bytes);
    expect(htmlStr).toContain('<!doctype html>');
    expect(htmlStr).toContain(DEMO_EV_NMC_PASSPORT.generalProductInfo.batteryModelName);
    expect(htmlStr).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(htmlStr).toContain('./passport.jsonld');
    expect(htmlStr).toContain('./label.pdf');
    expect(htmlStr).not.toContain(DEMO_EV_NMC_PASSPORT.generalProductInfo.economicOperatorId);

    const manifestEntry = entries.find((e) => e.name === 'manifest.json')!;
    const manifest = JSON.parse(DECODER.decode(manifestEntry.bytes)) as {
      files: Array<{ path: string; sizeBytes: number; crc32Hex: string }>;
    };
    expect(manifest.files).toEqual(bundle.files.slice(0, 5));
  });

  it('escapes HTML-unsafe characters in static HTML output', () => {
    const xssPassport = structuredClone(DEMO_LMT_LFP_PASSPORT);
    xssPassport.generalProductInfo.batteryModelName = '<script>alert("xss")</script> Pack';

    const bundle = exportStaticPassportZip(xssPassport, { accessTier: 'public' });
    expect(bundle.html).not.toContain('<script>alert');
    expect(bundle.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; Pack');
  });
});
