import { describe, expect, it } from 'vitest';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
} from '@/core/samples.ts';
import { crc32 } from '@/core/gs1.ts';
import { exportPassportToJsonLd, serializePassportJsonLd } from '@/core/jsonld.ts';
import {
  checkPdfLabelTextSupport,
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

  it('maps every emitted field in @context so JSON-LD expansion retains product and attribute data', () => {
    const doc = exportPassportToJsonLd(DEMO_EV_NMC_PASSPORT, { accessTier: 'public' }) as unknown as Record<string, unknown>;
    const rawContext = doc['@context'] as [string, Record<string, string>];
    const context = rawContext[1];

    const resolveIri = (term: string): string | null => {
      const mapped = context[term];
      if (!mapped) return null;
      const colonIdx = mapped.indexOf(':');
      if (colonIdx === -1) return mapped;
      const prefix = mapped.slice(0, colonIdx);
      const local = mapped.slice(colonIdx + 1);
      const base = context[prefix];
      return base ? `${base}${local}` : mapped;
    };

    const expandNode = (node: unknown): unknown => {
      if (Array.isArray(node)) return node.map(expandNode);
      if (node === null || typeof node !== 'object') return { '@value': node };
      const obj = node as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      if (typeof obj['@id'] === 'string') out['@id'] = obj['@id'];
      if (Array.isArray(obj['@type'])) {
        out['@type'] = obj['@type'];
      } else if (typeof obj['@type'] === 'string') {
        out['@type'] = [obj['@type']];
      }
      for (const [k, v] of Object.entries(obj)) {
        if (k.startsWith('@')) continue;
        const iri = resolveIri(k);
        if (!iri) continue; // Unmapped terms are dropped during JSON-LD expansion
        out[iri] = Array.isArray(v) ? v.map(expandNode) : [expandNode(v)];
      }
      return out;
    };

    const expanded = expandNode(doc) as Record<string, unknown>;
    expect(expanded['@id']).toBe(DEMO_EV_NMC_PASSPORT.generalProductInfo.passportIdentifier);
    expect(expanded['@type']).toEqual(['eu2023:BatteryPassport', 'bp:BatteryPassV2']);

    const dataIri = resolveIri('data')!;
    const genInfoIri = resolveIri('generalProductInfo')!;
    const modelNameIri = resolveIri('batteryModelName')!;
    const capacityIri = resolveIri('ratedCapacityAh')!;
    const perfIri = resolveIri('performanceDurability')!;

    const expandedData = (expanded[dataIri] as Array<Record<string, unknown>>)[0]!;
    const expandedGenInfo = (expandedData[genInfoIri] as Array<Record<string, unknown>>)[0]!;
    const expandedPerf = (expandedData[perfIri] as Array<Record<string, unknown>>)[0]!;

    expect(expandedGenInfo[modelNameIri]).toEqual([
      { '@value': DEMO_EV_NMC_PASSPORT.generalProductInfo.batteryModelName },
    ]);
    expect(expandedPerf[capacityIri]).toEqual([
      { '@value': DEMO_EV_NMC_PASSPORT.performanceDurability.ratedCapacityAh },
    ]);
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
      generatedAt: string;
      files: Array<{ path: string; sizeBytes: number; crc32Hex: string }>;
    };
    expect(manifest.files).toEqual(bundle.files.slice(0, 5));
    expect(manifest.generatedAt).not.toBe('2026-12-27T00:00:00Z');
    expect(Number.isNaN(Date.parse(manifest.generatedAt))).toBe(false);
  });

  it('escapes HTML-unsafe characters in static HTML output', () => {
    const xssPassport = structuredClone(DEMO_LMT_LFP_PASSPORT);
    xssPassport.generalProductInfo.batteryModelName = '<script>alert("xss")</script> Pack';

    const bundle = exportStaticPassportZip(xssPassport, { accessTier: 'public' });
    expect(bundle.html).not.toContain('<script>alert');
    expect(bundle.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; Pack');
  });

  it('handles Chinese CJK text in PDF labels without ??? corruption and flags unsupported chars', () => {
    const zhPack = structuredClone(DEMO_LMT_LFP_PASSPORT);
    zhPack.generalProductInfo.batteryModelName = '宁德时代动力电池包';
    zhPack.generalProductInfo.manufacturerName = '深圳新能源科技有限公司';

    const support = checkPdfLabelTextSupport(zhPack);
    expect(support.hasUnsupportedChars).toBe(true);
    expect(support.affectedFields).toContain('BP-GEN-04');
    expect(support.affectedFields).toContain('BP-GEN-06');

    const pdfBytes = generateLabelPdf(zhPack);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).not.toContain('???');
    expect(pdfText).toContain('Model \\(LMT\\) [UTF-8]');
  });

  it('wraps long manufacturer and model names cleanly in PDF labels without mid-word truncation', () => {
    const longPack = structuredClone(DEMO_EV_NMC_PASSPORT);
    longPack.generalProductInfo.manufacturerName =
      'RheinVolt Traction Battery Systems GmbH Deutschland Industrial Division';
    longPack.generalProductInfo.batteryModelName =
      'RV-EV-NMC811-LongRange-HighDensity-Commercial-Pack-2026';

    const pdfBytes = generateLabelPdf(longPack);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText).toContain('Mfg: RheinVolt Traction Battery');
    expect(pdfText).toContain('Systems GmbH Deutschland Industrial');
    expect(pdfText).not.toContain('Systems GmbH (D');
  });

  it('wraps static passport HTML tables in an overflow-x-auto container with mobile-safe min-width and column widths', () => {
    const bundle = exportStaticPassportZip(DEMO_LMT_LFP_PASSPORT, {
      accessTier: 'public',
      generatedAt: new Date('2026-12-22T14:15:00Z'),
      demoNotice: true,
    });

    expect(bundle.html).toContain('<div class="table-wrap"><table>');
    expect(bundle.html).toContain('.table-wrap { width: 100%; overflow-x: auto;');
    expect(bundle.html).toContain('min-width: 760px;');
    expect(bundle.html).toContain('.col-val, .val { min-width: 320px;');
    expect(bundle.html).toContain('class="demo-notice"');
    expect(bundle.html).toContain(
      'https://openbatterypass-studio.pages.dev/demo/01/04260912340021/21/DEMO-BD-LMT-008914',
    );
    expect(bundle.html).not.toContain('bavariadrive-demo.example.de');
    expect(bundle.jsonLd).not.toContain('bavariadrive-demo.example.de');

    const defaultBundle = exportStaticPassportZip(DEMO_LMT_LFP_PASSPORT, {
      accessTier: 'public',
    });
    expect(defaultBundle.html).not.toContain('class="demo-notice"');
  });
});
