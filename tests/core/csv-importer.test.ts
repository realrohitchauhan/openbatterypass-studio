import { describe, expect, it } from 'vitest';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
  DEMO_SAMPLE_PASSPORTS,
} from '@/core/samples.ts';
import {
  FREE_TIER_MAX_SKUS,
  detectCsvDelimiter,
  exportPassportsToCsv,
  generateCsvTemplate,
  importPassportsFromCsv,
  parseCsvText,
  parseLocalizedNumber,
} from '@/core/csv-importer.ts';

describe('RFC-4180 & European Semicolon CSV Parser', () => {
  it('parses BOM, CRLF, quoted commas, escaped double quotes, and embedded newlines', () => {
    const csv =
      '\uFEFFcolA,colB,colC\r\n"hello, world","quote ""here""","line1\nline2"\r\nplain,123,true\n';
    const parsed = parseCsvText(csv);

    expect(parsed.delimiter).toBe(',');
    expect(parsed.errors).toEqual([]);
    expect(parsed.headers).toEqual(['colA', 'colB', 'colC']);
    expect(parsed.rows).toEqual([
      ['hello, world', 'quote "here"', 'line1\nline2'],
      ['plain', '123', 'true'],
    ]);
  });

  it('auto-detects semicolon delimiters and handles European comma decimals cleanly', () => {
    const euHeader = 'a;b;c\r\n"58,4";"4.520,2";"text;kept"\r\n';
    expect(detectCsvDelimiter(euHeader)).toBe(';');

    const parsed = parseCsvText(euHeader);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.rows).toEqual([['58,4', '4.520,2', 'text;kept']]);

    expect(parseLocalizedNumber('58.4', 'auto')).toBe(58.4);
    expect(parseLocalizedNumber('58,4', 'auto')).toBe(58.4);
    expect(parseLocalizedNumber('4.520,2', 'auto')).toBe(4520.2);
    expect(parseLocalizedNumber('4,520.2', 'auto')).toBe(4520.2);
    expect(parseLocalizedNumber('4,520', 'auto')).toBeNull();
    expect(parseLocalizedNumber('1,000', 'auto')).toBeNull();
    expect(parseLocalizedNumber('4,520', 'dot')).toBe(4520);
    expect(parseLocalizedNumber('4,520', 'comma')).toBe(4.52);
    expect(parseLocalizedNumber('1,000,000', 'auto')).toBe(1000000);
    expect(parseLocalizedNumber('58,4', 'dot')).toBeNull();
    expect(parseLocalizedNumber('12,34,56', 'auto')).toBeNull();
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

    expect(importedFromPaths.delimiter).toBe(',');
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

  it('round-trips European semicolon-delimited CSV with comma decimals and UTF-8 umlauts/CJK', () => {
    const utf8Ev = structuredClone(DEMO_EV_NMC_PASSPORT);
    utf8Ev.generalProductInfo.manufacturerName = 'Müller Speichertechnik GmbH (DEMO)';
    utf8Ev.generalProductInfo.manufacturerAddress = 'Industriestraße 42, 71034 Böblingen, Deutschland';
    utf8Ev.generalProductInfo.manufacturingPlantName = '宁德新能源电池工厂 — 磷酸铁锂/三元产线 (DEMO)';

    const utf8Lmt = structuredClone(DEMO_LMT_LFP_PASSPORT);
    utf8Lmt.generalProductInfo.manufacturerName = 'Énergie Mobilité SAS (DEMO)';

    const euCsv = exportPassportsToCsv([utf8Ev, utf8Lmt], {
      delimiter: ';',
      decimalSeparator: ',',
      headerFormat: 'path',
    });

    expect(euCsv).toContain(';58,4;');
    expect(euCsv).toContain(';4520,2;');
    expect(euCsv).toContain('Industriestraße 42, 71034 Böblingen');
    expect(euCsv).toContain('宁德新能源电池工厂');

    const imported = importPassportsFromCsv(`\uFEFF${euCsv}`);
    expect(imported.delimiter).toBe(';');
    expect(imported.headerErrors).toEqual([]);
    expect(imported.validCount).toBe(2);
    expect(imported.errorRowCount).toBe(0);
    expect(imported.validPassports[0]).toEqual(utf8Ev);
    expect(imported.validPassports[1]).toEqual(utf8Lmt);
  });

  it('supports European comma decimals inside temperature ranges and hazardous tuples', () => {
    const euCsv = exportPassportsToCsv([DEMO_EV_NMC_PASSPORT], {
      delimiter: ';',
      decimalSeparator: ',',
    });
    const parsed = parseCsvText(euCsv);
    const headers = [...parsed.headers];
    const row = [...parsed.rows[0]!];

    const hazCol = headers.indexOf('materialComposition.hazardousSubstancesDeclared');
    const tempCol = headers.indexOf('performanceDurability.temperatureRangeOperatingC');
    const cyclesCol = headers.indexOf('performanceDurability.expectedLifetimeCycles');

    row[hazCol] = 'Lithium hexafluorophosphate (LiPF6)|21324-40-3|1,85|Acute Tox. 3';
    row[tempCol] = '-25,5..55,5';
    row[cyclesCol] = '1800,0';

    const quoteSemi = (cell: string) =>
      /[;"\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
    const rebuilt = `${headers.map(quoteSemi).join(';')}\n${row.map(quoteSemi).join(';')}\n`;
    const result = importPassportsFromCsv(rebuilt);
    expect(result.validCount).toBe(1);
    expect(result.validPassports[0]!.materialComposition.hazardousSubstancesDeclared[0]!.concentrationPct).toBe(
      1.85,
    );
    expect(result.validPassports[0]!.performanceDurability.temperatureRangeOperatingC).toEqual({
      minC: -25.5,
      maxC: 55.5,
    });
    expect(result.validPassports[0]!.performanceDurability.expectedLifetimeCycles).toBe(1800);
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

    rows[1]![weightCol] = 'not-a-number';
    rows[1]![ceCol] = 'maybe';

    rows[2]![dismantleCol] = '';
    rows[2]![recycledCoCol] = '145,5';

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

    const sixPassports = Array.from({ length: 6 }, (_, index) => {
      const clone = structuredClone(DEMO_EV_NMC_PASSPORT);
      clone.generalProductInfo.batteryUniqueIdentifier = `${DEMO_EV_NMC_PASSPORT.generalProductInfo.batteryUniqueIdentifier}-${index + 1}`;
      return clone;
    });
    const sixPassportsCsv = exportPassportsToCsv(sixPassports);
    const limited = importPassportsFromCsv(sixPassportsCsv, { maxRows: FREE_TIER_MAX_SKUS });
    expect(limited.totalRows).toBe(6);
    expect(limited.truncatedByLimit).toBe(true);
    expect(limited.rows).toHaveLength(FREE_TIER_MAX_SKUS);
    expect(limited.validCount).toBe(FREE_TIER_MAX_SKUS);
  });

  it('flags duplicate batteryUniqueIdentifier rows across a batch CSV with BP-GEN-01', () => {
    const duplicateCsv = exportPassportsToCsv([DEMO_EV_NMC_PASSPORT, DEMO_EV_NMC_PASSPORT]);
    const result = importPassportsFromCsv(duplicateCsv);

    expect(result.totalRows).toBe(2);
    expect(result.validCount).toBe(1);
    expect(result.rows[0]?.isValid).toBe(true);
    expect(result.rows[1]?.isValid).toBe(false);
    expect(result.rows[1]?.errors.some((e) => e.fieldId === 'BP-GEN-01')).toBe(true);
  });
});
