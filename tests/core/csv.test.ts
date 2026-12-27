import { describe, expect, it } from 'vitest';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
  DEMO_SAMPLE_PASSPORTS,
} from '@/core/samples.ts';
import {
  FREE_TIER_MAX_SKUS,
  exportPassportsToCsv,
  generateCsvTemplate,
  importPassportsFromCsv,
  parseCsvText,
} from '@/core/csv.ts';

describe('RFC-4180 CSV Parser', () => {
  it('parses BOM, CRLF, quoted commas, escaped double quotes, and embedded newlines', () => {
    const csv =
      '\uFEFFcolA,colB,colC\r\n"hello, world","quote ""here""","line1\nline2"\r\nplain,123,true\n';
    const parsed = parseCsvText(csv);

    expect(parsed.errors).toEqual([]);
    expect(parsed.headers).toEqual(['colA', 'colB', 'colC']);
    expect(parsed.rows).toEqual([
      ['hello, world', 'quote "here"', 'line1\nline2'],
      ['plain', '123', 'true'],
    ]);
  });

  it('reports empty CSV and unterminated quotes cleanly', () => {
    expect(parseCsvText('   \n').errors.length).toBeGreaterThan(0);
    expect(parseCsvText('a,b\n"unclosed,2').errors).toContain(
      'Unterminated quoted string before end of CSV input',
    );
  });
});

describe('BatteryPass CSV Template & Batch Importer', () => {
  it('round-trips all 3 DEMO passports cleanly via dot-path and Field-ID headers', () => {
    const pathCsv = generateCsvTemplate({ includeDemoRows: true, headerFormat: 'path' });
    const importedFromPaths = importPassportsFromCsv(pathCsv);

    expect(importedFromPaths.headerErrors).toEqual([]);
    expect(importedFromPaths.totalRows).toBe(3);
    expect(importedFromPaths.validCount).toBe(3);
    expect(importedFromPaths.errorRowCount).toBe(0);
    expect(importedFromPaths.validPassports).toEqual(
      DEMO_SAMPLE_PASSPORTS.map((entry) => entry.passport),
    );

    const idCsv = exportPassportsToCsv(
      [DEMO_EV_NMC_PASSPORT, DEMO_LMT_LFP_PASSPORT],
      { headerFormat: 'id' },
    );
    const importedFromIds = importPassportsFromCsv(idCsv);
    expect(importedFromIds.validCount).toBe(2);
    expect(importedFromIds.errorRowCount).toBe(0);
    expect(importedFromIds.validPassports[0]).toEqual(DEMO_EV_NMC_PASSPORT);
    expect(importedFromIds.validPassports[1]).toEqual(DEMO_LMT_LFP_PASSPORT);
  });

  it('emits accurate row-level coercion and validation errors without dropping valid sibling rows', () => {
    const baseCsv = exportPassportsToCsv([
      DEMO_EV_NMC_PASSPORT,
      DEMO_LMT_LFP_PASSPORT,
      DEMO_EV_NMC_PASSPORT,
    ]);
    const parsed = parseCsvText(baseCsv);
    const headers = [...parsed.headers];
    const rows = parsed.rows.map((r) => [...r]);

    const weightCol = headers.indexOf('generalProductInfo.batteryWeightKg');
    const ceCol = headers.indexOf('labelsCertifications.ceMarkingPresent');
    const dismantleCol = headers.indexOf('circularityRecycledContent.dismantlingManualUrl');
    const recycledCoCol = headers.indexOf('circularityRecycledContent.recycledCobaltSharePct');

    // Corrupt row 2 (CSV line 3): non-numeric weight + invalid boolean
    rows[1]![weightCol] = 'not-a-number';
    rows[1]![ceCol] = 'maybe';

    // Corrupt row 3 (CSV line 4): missing mandatory URL + out-of-range percentage
    rows[2]![dismantleCol] = '';
    rows[2]![recycledCoCol] = '145';

    const serialized = [
      headers.join(','),
      ...rows.map((row) =>
        row
          .map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell))
          .join(','),
      ),
    ].join('\n');

    const result = importPassportsFromCsv(serialized);
    expect(result.totalRows).toBe(3);
    expect(result.validCount).toBe(1);
    expect(result.errorRowCount).toBe(2);
    expect(result.validPassports).toEqual([DEMO_EV_NMC_PASSPORT]);

    const row2 = result.rows[1]!;
    expect(row2.rowNumber).toBe(3);
    expect(row2.isValid).toBe(false);
    expect(row2.errors.some((e) => e.rowNumber === 3 && e.fieldId === 'BP-GEN-13')).toBe(true);
    expect(row2.errors.some((e) => e.rowNumber === 3 && e.fieldId === 'BP-LBL-03')).toBe(true);

    const row3 = result.rows[2]!;
    expect(row3.rowNumber).toBe(4);
    expect(row3.isValid).toBe(false);
    expect(row3.errors.some((e) => e.rowNumber === 4 && e.fieldId === 'BP-CIR-06')).toBe(true);
    expect(row3.errors.some((e) => e.rowNumber === 4 && e.fieldId === 'BP-CIR-01')).toBe(true);
  });

  it('rejects unknown column headers and enforces optional maxRows browser limit', () => {
    const unknownHeaderCsv = `BP-GEN-01,bogusColumn\nDEMO-1,val\n`;
    const badHeaderResult = importPassportsFromCsv(unknownHeaderCsv);
    expect(badHeaderResult.headerErrors.some((e) => e.fieldId === 'BP-CSV-02')).toBe(true);
    expect(badHeaderResult.validCount).toBe(0);

    const sixPassportsCsv = exportPassportsToCsv(Array(6).fill(DEMO_EV_NMC_PASSPORT));
    const limited = importPassportsFromCsv(sixPassportsCsv, { maxRows: FREE_TIER_MAX_SKUS });
    expect(limited.totalRows).toBe(6);
    expect(limited.truncatedByLimit).toBe(true);
    expect(limited.rows).toHaveLength(FREE_TIER_MAX_SKUS);
    expect(limited.validCount).toBe(FREE_TIER_MAX_SKUS);
  });
});
