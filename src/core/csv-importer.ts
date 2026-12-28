import {
  BATTERY_PASS_FIELDS,
  getFieldMetaById,
  getFieldMetaByPath,
  type BatteryPassport,
  type HazardousSubstanceDeclaration,
  type PassportCategoryId,
  type PassportFieldMeta,
} from './types.ts';
import { DEMO_SAMPLE_PASSPORTS } from './samples.ts';
import {
  formatDiagnosticMessage,
  validateBatteryPassport,
  type ValidationReport,
  type ValidationSeverity,
} from './validator.ts';

export const FREE_TIER_MAX_SKUS = 5;

export type CsvDelimiter = ',' | ';';
export type DecimalSeparatorMode = 'auto' | 'dot' | 'comma';

export interface CsvParseOptions {
  readonly delimiter?: CsvDelimiter | 'auto';
}

export interface ParsedCsvResult {
  readonly delimiter: CsvDelimiter;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly errors: readonly string[];
}

export interface CsvRowError {
  readonly rowNumber: number;
  readonly skuIndex: number;
  readonly column?: string;
  readonly fieldId: string;
  readonly path: string;
  readonly severity: ValidationSeverity;
  readonly message: string;
}

export interface CsvRowImportResult {
  readonly rowNumber: number;
  readonly skuIndex: number;
  readonly batteryUniqueIdentifier?: string;
  readonly isValid: boolean;
  readonly mandatoryCompleted: number;
  readonly mandatoryTotal: number;
  readonly completenessPercent: number;
  readonly passport?: BatteryPassport;
  readonly rawRecord: Record<string, unknown>;
  readonly errors: readonly CsvRowError[];
  readonly warnings: readonly CsvRowError[];
  readonly validationReport: ValidationReport;
}

export interface CsvImportOptions {
  readonly delimiter?: CsvDelimiter | 'auto';
  readonly decimalMode?: DecimalSeparatorMode;
  readonly maxRows?: number;
}

export interface CsvExportOptions {
  readonly headerFormat?: 'path' | 'id';
  readonly delimiter?: CsvDelimiter;
  readonly decimalSeparator?: '.' | ',';
}

export interface CsvImportResult {
  readonly delimiter: CsvDelimiter;
  readonly headers: readonly string[];
  readonly totalRows: number;
  readonly validCount: number;
  readonly errorRowCount: number;
  readonly truncatedByLimit: boolean;
  readonly headerErrors: readonly CsvRowError[];
  readonly rows: readonly CsvRowImportResult[];
  readonly validPassports: readonly BatteryPassport[];
}

type FieldKind =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'string_array'
  | 'hazardous_array'
  | 'temp_range';

const FIELD_KIND_OVERRIDES: Record<string, FieldKind> = {
  'generalProductInfo.batteryWeightKg': 'number',
  'generalProductInfo.warrantyPeriodMonths': 'integer',
  'labelsCertifications.separateCollectionSymbol': 'boolean',
  'labelsCertifications.ceMarkingPresent': 'boolean',
  'carbonFootprint.carbonFootprintPerKwhKgCo2e': 'number',
  'carbonFootprint.absoluteCarbonFootprintKgCo2e': 'number',
  'carbonFootprint.rawMaterialStageSharePct': 'number',
  'carbonFootprint.manufacturingStageSharePct': 'number',
  'carbonFootprint.distributionStageSharePct': 'number',
  'carbonFootprint.endOfLifeStageSharePct': 'number',
  'supplyChainDueDiligence.dueDiligencePolicyAdopted': 'boolean',
  'supplyChainDueDiligence.cobaltOriginCountries': 'string_array',
  'supplyChainDueDiligence.lithiumOriginCountries': 'string_array',
  'supplyChainDueDiligence.nickelOriginCountries': 'string_array',
  'supplyChainDueDiligence.naturalGraphiteOriginCountries': 'string_array',
  'materialComposition.criticalRawMaterialsPresent': 'string_array',
  'materialComposition.hazardousSubstancesDeclared': 'hazardous_array',
  'materialComposition.cobaltMassKg': 'number',
  'materialComposition.lithiumMassKg': 'number',
  'materialComposition.nickelMassKg': 'number',
  'materialComposition.leadMassKg': 'number',
  'materialComposition.naturalGraphiteMassKg': 'number',
  'materialComposition.electrolyteMassKg': 'number',
  'circularityRecycledContent.recycledCobaltSharePct': 'number',
  'circularityRecycledContent.recycledLithiumSharePct': 'number',
  'circularityRecycledContent.recycledNickelSharePct': 'number',
  'circularityRecycledContent.recycledLeadSharePct': 'number',
  'circularityRecycledContent.renewableContentSharePct': 'number',
  'circularityRecycledContent.recyclingEfficiencyTargetPct': 'number',
  'performanceDurability.ratedCapacityAh': 'number',
  'performanceDurability.ratedEnergyKwh': 'number',
  'performanceDurability.nominalVoltageV': 'number',
  'performanceDurability.minimumVoltageV': 'number',
  'performanceDurability.maximumVoltageV': 'number',
  'performanceDurability.originalPowerCapabilityW': 'number',
  'performanceDurability.expectedLifetimeCycles': 'integer',
  'performanceDurability.expectedLifetimeYears': 'number',
  'performanceDurability.capacityFadeThresholdPct': 'number',
  'performanceDurability.roundTripEnergyEfficiencyPct': 'number',
  'performanceDurability.stateOfHealthPct': 'number',
  'performanceDurability.remainingCapacityAh': 'number',
  'performanceDurability.internalResistanceMOhm': 'number',
  'performanceDurability.temperatureRangeOperatingC': 'temp_range',
  'performanceDurability.fullChargeCyclesCompleted': 'integer',
  'performanceDurability.extremeTemperatureEventsCount': 'integer',
};

function getFieldKind(path: string): FieldKind {
  return FIELD_KIND_OVERRIDES[path] ?? 'string';
}

export function detectCsvDelimiter(csvText: string): CsvDelimiter {
  const normalized = csvText.replace(/^\uFEFF/, '');
  let inQuotes = false;
  let commaCount = 0;
  let semicolonCount = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = false;
        }
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === '\r' || ch === '\n') {
      if (commaCount > 0 || semicolonCount > 0) {
        break;
      }
    } else if (ch === ',') {
      commaCount += 1;
    } else if (ch === ';') {
      semicolonCount += 1;
    }
  }

  return semicolonCount > 0 && semicolonCount >= commaCount ? ';' : ',';
}

/**
 * Parses numeric values supporting both standard dot decimals (58.4)
 * and European comma decimals (58,4 / 4.520,2).
 */
export function parseLocalizedNumber(
  raw: string,
  decimalMode: DecimalSeparatorMode = 'auto',
): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (/^[+-]?\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  if (decimalMode === 'dot') {
    if (/^[+-]?(?:\d+\.\d+|\.\d+)$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed.replaceAll(',', ''));
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  if (decimalMode === 'comma') {
    if (/^[+-]?(?:\d+,\d+|,\d+)$/.test(trimmed)) {
      const n = Number(trimmed.replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    if (/^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(trimmed)) {
      const n = Number(trimmed.replaceAll('.', '').replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  // decimalMode === 'auto'
  // Reject ambiguous single 3-digit comma group (e.g. "4,520" or "1,000") instead of silently mutating to 4.52 / 1
  if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(trimmed)) {
    return null;
  }
  if (/^[+-]?\d{1,3}(?:,\d{3}){2,}$/.test(trimmed)) {
    const n = Number(trimmed.replaceAll(',', ''));
    return Number.isFinite(n) ? n : null;
  }
  if (/^[+-]?\d{1,3}(?:\.\d{3}){2,}$/.test(trimmed)) {
    const n = Number(trimmed.replaceAll('.', ''));
    return Number.isFinite(n) ? n : null;
  }
  if (/^[+-]?(?:\d+\.\d+|\.\d+)$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(trimmed)) {
    const n = Number(trimmed.replaceAll(',', ''));
    return Number.isFinite(n) ? n : null;
  }
  if (/^[+-]?(?:\d+,\d+|,\d+)$/.test(trimmed)) {
    const n = Number(trimmed.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(trimmed)) {
    const n = Number(trimmed.replaceAll('.', '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  return null;
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, umlauts/CJK, CRLF/LF,
 * comma or semicolon delimiters, quoted fields, escaped quotes (""), and embedded newlines.
 */
export function parseCsvText(csvText: string, options: CsvParseOptions = {}): ParsedCsvResult {
  const errors: string[] = [];
  const normalized = csvText.replace(/^\uFEFF/, '');
  const delimiter: CsvDelimiter =
    options.delimiter && options.delimiter !== 'auto'
      ? options.delimiter
      : detectCsvDelimiter(normalized);

  if (normalized.trim().length === 0) {
    return { delimiter, headers: [], rows: [], errors: ['CSV input is empty'] };
  }

  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentCell.length > 0) {
        errors.push(`Unexpected quote character mid-cell near row ${records.length + 1}`);
      }
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      records.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      records.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    errors.push('Unterminated quoted string before end of CSV input');
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    records.push(currentRow);
  }

  const nonEmptyRecords = records.filter(
    (row) => !(row.length === 1 && row[0]!.trim().length === 0),
  );
  if (nonEmptyRecords.length === 0) {
    return { delimiter, headers: [], rows: [], errors: ['CSV input contains no header row'] };
  }

  const headers = nonEmptyRecords[0]!.map((h) => h.trim());
  const rows = nonEmptyRecords.slice(1);
  return { delimiter, headers, rows, errors };
}

function escapeCsvCell(value: string, delimiter: CsvDelimiter): string {
  if (value.includes(delimiter) || /["\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function formatNumericString(num: number, decimalSeparator: '.' | ','): string {
  const str = String(num);
  return decimalSeparator === ',' ? str.replace('.', ',') : str;
}

function formatCellValue(
  passport: BatteryPassport,
  field: PassportFieldMeta,
  delimiter: CsvDelimiter,
  decimalSeparator: '.' | ',',
): string {
  const [catKey, leafKey] = field.path.split('.') as [PassportCategoryId, string];
  const section = passport[catKey] as unknown as Record<string, unknown>;
  const val = section[leafKey];

  if (val === undefined || val === null) {
    return '';
  }

  const kind = getFieldKind(field.path);
  if ((kind === 'number' || kind === 'integer') && typeof val === 'number') {
    return formatNumericString(val, decimalSeparator);
  }
  if (kind === 'string_array' && Array.isArray(val)) {
    return val.join(delimiter === ';' ? '|' : ';');
  }
  if (kind === 'hazardous_array' && Array.isArray(val)) {
    return JSON.stringify(val);
  }
  if (kind === 'temp_range' && typeof val === 'object') {
    const range = val as { minC: number; maxC: number };
    return `${formatNumericString(range.minC, decimalSeparator)}..${formatNumericString(range.maxC, decimalSeparator)}`;
  }
  return String(val);
}

export function exportPassportsToCsv(
  passports: readonly BatteryPassport[],
  options: CsvExportOptions = {},
): string {
  const headerFormat = options.headerFormat ?? 'path';
  const delimiter = options.delimiter ?? ',';
  const decimalSeparator = options.decimalSeparator ?? '.';

  const headers = BATTERY_PASS_FIELDS.map((field) =>
    headerFormat === 'id' ? field.id : field.path,
  );
  const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];

  for (const passport of passports) {
    const row = BATTERY_PASS_FIELDS.map((field) =>
      escapeCsvCell(formatCellValue(passport, field, delimiter, decimalSeparator), delimiter),
    );
    lines.push(row.join(delimiter));
  }
  return `${lines.join('\n')}\n`;
}

export function generateCsvTemplate(
  options: CsvExportOptions & { includeDemoRows?: boolean } = {},
): string {
  const includeDemo = options.includeDemoRows ?? true;
  const samples = includeDemo ? DEMO_SAMPLE_PASSPORTS.map((entry) => entry.passport) : [];
  return exportPassportsToCsv(samples, options);
}

const COLUMN_ALIAS_MAP: ReadonlyMap<string, PassportFieldMeta> = (() => {
  const map = new Map<string, PassportFieldMeta>();
  const leafCounts = new Map<string, number>();

  for (const field of BATTERY_PASS_FIELDS) {
    const [, leaf] = field.path.split('.');
    if (leaf) {
      leafCounts.set(leaf.toLowerCase(), (leafCounts.get(leaf.toLowerCase()) ?? 0) + 1);
    }
  }

  for (const field of BATTERY_PASS_FIELDS) {
    map.set(field.path.toLowerCase(), field);
    map.set(field.id.toLowerCase(), field);
    const [, leaf] = field.path.split('.');
    if (leaf && leafCounts.get(leaf.toLowerCase()) === 1) {
      map.set(leaf.toLowerCase(), field);
    }
  }
  return map;
})();

function resolveHeaderField(header: string): PassportFieldMeta | undefined {
  const clean = header.trim().toLowerCase();
  return COLUMN_ALIAS_MAP.get(clean) ?? getFieldMetaByPath(header.trim()) ?? getFieldMetaById(header.trim());
}

function parseCellToTypedValue(
  rawCell: string,
  meta: PassportFieldMeta,
  decimalMode: DecimalSeparatorMode,
): { ok: true; value: unknown } | { ok: false; error: string; expected: string; fix: string } {
  const trimmed = rawCell.trim();
  const kind = getFieldKind(meta.path);

  if (trimmed.length === 0) {
    if (
      kind === 'string_array' &&
      (meta.path.endsWith('cobaltOriginCountries') ||
        meta.path.endsWith('lithiumOriginCountries') ||
        meta.path.endsWith('nickelOriginCountries') ||
        meta.path.endsWith('naturalGraphiteOriginCountries'))
    ) {
      return { ok: true, value: [] };
    }
    if (kind === 'hazardous_array') {
      return { ok: true, value: [] };
    }
    return { ok: true, value: undefined };
  }

  if (kind === 'number' || kind === 'integer') {
    const num = parseLocalizedNumber(trimmed, decimalMode);
    if (num === null) {
      return {
        ok: false,
        error: `Non-numeric value "${trimmed}" in column "${meta.path}"`,
        expected:
          kind === 'integer'
            ? 'Finite integer number'
            : 'Finite decimal number (dot "." or European comma "," decimal)',
        fix: `Replace "${trimmed}" with a valid numeric value`,
      };
    }
    if (kind === 'integer' && !Number.isInteger(num)) {
      return {
        ok: false,
        error: `Non-integer value "${trimmed}" in column "${meta.path}"`,
        expected: 'Whole integer value',
        fix: `Round or replace "${trimmed}" with an integer`,
      };
    }
    return { ok: true, value: num };
  }

  if (kind === 'boolean') {
    const lower = trimmed.toLowerCase();
    if (lower === 'true' || lower === 'yes' || lower === 'ja' || lower === 'oui' || lower === '1') {
      return { ok: true, value: true };
    }
    if (lower === 'false' || lower === 'no' || lower === 'nein' || lower === 'non' || lower === '0') {
      return { ok: true, value: false };
    }
    return {
      ok: false,
      error: `Invalid boolean value "${trimmed}" in column "${meta.path}"`,
      expected: 'Boolean literal (true, false, yes, no, 1, or 0)',
      fix: `Replace "${trimmed}" with true or false`,
    };
  }

  if (kind === 'string_array') {
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
          return { ok: true, value: parsed.map((s) => s.trim()).filter(Boolean) };
        }
      } catch {
        return {
          ok: false,
          error: `Malformed JSON array "${trimmed}" in column "${meta.path}"`,
          expected: 'Semicolon/pipe-delimited list (e.g. "DE;FI" or "DE|FI") or JSON string array',
          fix: `Use delimited values like "DE;FI"`,
        };
      }
    }
    const parts = trimmed
      .split(/[;|]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    return { ok: true, value: parts };
  }

  if (kind === 'hazardous_array') {
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return { ok: true, value: parsed };
        }
      } catch {
        return {
          ok: false,
          error: `Malformed JSON hazardous substance list "${trimmed}"`,
          expected: 'Semicolon-separated entries "Name|CAS|pct|HazardClass" or valid JSON array',
          fix: 'Format entries as "LiPF6|21324-40-3|1.85|Acute Tox. 3"',
        };
      }
    }

    const entries = trimmed
      .split(';')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const parsedList: HazardousSubstanceDeclaration[] = [];

    for (const entry of entries) {
      const cols = entry.split('|').map((c) => c.trim());
      if (cols.length !== 4) {
        return {
          ok: false,
          error: `Malformed hazardous substance tuple "${entry}"`,
          expected: '4 pipe-delimited fields: substanceName|casNumber|concentrationPct|hazardClass',
          fix: 'Format as "Lithium hexafluorophosphate|21324-40-3|1.85|Acute Tox. 3"',
        };
      }
      const pct = parseLocalizedNumber(cols[2]!, decimalMode);
      if (pct === null) {
        return {
          ok: false,
          error: `Invalid hazardous substance concentration "${cols[2]}"`,
          expected: 'Numeric percentage > 0 and <= 100',
          fix: `Replace "${cols[2]}" with a finite concentration percentage`,
        };
      }
      parsedList.push({
        substanceName: cols[0]!,
        casNumber: cols[1]!,
        concentrationPct: pct,
        hazardClass: cols[3]!,
      });
    }
    return { ok: true, value: parsedList };
  }

  if (kind === 'temp_range') {
    if (trimmed.startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        return { ok: true, value: parsed };
      } catch {
        return {
          ok: false,
          error: `Malformed JSON temperature range "${trimmed}"`,
          expected: 'Range string like "-25..55" or JSON {"minC":-25,"maxC":55}',
          fix: 'Use "-25..55" format',
        };
      }
    }
    const rangeMatch =
      /^([+-]?\d+(?:[.,]\d+)?)\s*(?:\.\.|to)\s*([+-]?\d+(?:[.,]\d+)?)$/i.exec(trimmed);
    if (!rangeMatch) {
      return {
        ok: false,
        error: `Invalid temperature range "${trimmed}"`,
        expected: 'Range formatted as "minC..maxC" (e.g. "-25..55" or "-25,5..55,5")',
        fix: 'Enter operating range as "-25..55"',
      };
    }
    const minC = parseLocalizedNumber(rangeMatch[1]!, decimalMode);
    const maxC = parseLocalizedNumber(rangeMatch[2]!, decimalMode);
    if (minC === null || maxC === null) {
      return {
        ok: false,
        error: `Invalid temperature numbers in "${trimmed}"`,
        expected: 'Valid numeric temperature bounds',
        fix: 'Enter operating range as "-25..55"',
      };
    }
    return {
      ok: true,
      value: { minC, maxC },
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Compiles and validates a client-side CSV batch into BatteryPassport objects
 * with dot/comma decimal support, semicolon/comma delimiter handling, UTF-8 text,
 * and strict row-level diagnostics.
 */
export function importPassportsFromCsv(
  csvText: string,
  options: CsvImportOptions = {},
): CsvImportResult {
  const parsed = parseCsvText(csvText, { delimiter: options.delimiter });
  const decimalMode = options.decimalMode ?? 'auto';

  const headerErrors: CsvRowError[] = parsed.errors.map((err) => ({
    rowNumber: 1,
    skuIndex: 0,
    fieldId: 'BP-CSV-01',
    path: '$csv',
    severity: 'error',
    message: formatDiagnosticMessage(
      'BP-CSV-01',
      err,
      'Valid RFC-4180 CSV with BatteryPass header row and at least one data row',
      'Export the CSV template and verify quote/newline formatting',
    ),
  }));

  if (parsed.headers.length === 0) {
    return {
      delimiter: parsed.delimiter,
      headers: [],
      totalRows: 0,
      validCount: 0,
      errorRowCount: 0,
      truncatedByLimit: false,
      headerErrors,
      rows: [],
      validPassports: [],
    };
  }

  const columnFields: Array<PassportFieldMeta | undefined> = [];
  const seenFieldIds = new Set<string>();

  for (let colIdx = 0; colIdx < parsed.headers.length; colIdx += 1) {
    const header = parsed.headers[colIdx]!;
    const meta = resolveHeaderField(header);
    if (!meta) {
      headerErrors.push({
        rowNumber: 1,
        skuIndex: 0,
        column: header,
        fieldId: 'BP-CSV-02',
        path: header,
        severity: 'error',
        message: formatDiagnosticMessage(
          'BP-CSV-02',
          `Unknown CSV column header "${header}"`,
          'Valid BatteryPass v2.0 dot-path (e.g. generalProductInfo.batteryUniqueIdentifier) or Field ID (BP-GEN-01)',
          `Rename or remove unrecognized column "${header}"`,
        ),
      });
      columnFields.push(undefined);
      continue;
    }
    if (seenFieldIds.has(meta.id)) {
      headerErrors.push({
        rowNumber: 1,
        skuIndex: 0,
        column: header,
        fieldId: meta.id,
        path: meta.path,
        severity: 'error',
        message: formatDiagnosticMessage(
          meta.id,
          `Duplicate CSV column mapping to "${meta.path}" (${header})`,
          'Unique column mapping per BatteryPass v2.0 attribute',
          `Remove duplicate column "${header}"`,
        ),
      });
      columnFields.push(undefined);
      continue;
    }
    seenFieldIds.add(meta.id);
    columnFields.push(meta);
  }

  const maxRows = options.maxRows;
  const truncatedByLimit = maxRows !== undefined && parsed.rows.length > maxRows;
  const rowsToProcess = maxRows !== undefined ? parsed.rows.slice(0, maxRows) : parsed.rows;

  const rowResults: CsvRowImportResult[] = [];
  const validPassports: BatteryPassport[] = [];
  const seenBatteryIds = new Map<string, number>();

  for (let rIdx = 0; rIdx < rowsToProcess.length; rIdx += 1) {
    const rowCells = rowsToProcess[rIdx]!;
    const rowNumber = rIdx + 2;
    const skuIndex = rIdx + 1;
    const rawRecord: Record<string, Record<string, unknown>> = {};
    const coercionErrors: CsvRowError[] = [];

    if (rowCells.length !== parsed.headers.length) {
      coercionErrors.push({
        rowNumber,
        skuIndex,
        fieldId: 'BP-CSV-03',
        path: '$row',
        severity: 'error',
        message: formatDiagnosticMessage(
          'BP-CSV-03',
          `Row ${rowNumber} has ${rowCells.length} columns, header has ${parsed.headers.length}`,
          `Exactly ${parsed.headers.length} delimiter-separated cells per row`,
          `Align columns on CSV row ${rowNumber}`,
        ),
      });
    }

    for (let colIdx = 0; colIdx < parsed.headers.length; colIdx += 1) {
      const meta = columnFields[colIdx];
      if (!meta) {
        continue;
      }
      const rawCell = rowCells[colIdx] ?? '';
      const coerced = parseCellToTypedValue(rawCell, meta, decimalMode);
      if (!coerced.ok) {
        coercionErrors.push({
          rowNumber,
          skuIndex,
          column: parsed.headers[colIdx],
          fieldId: meta.id,
          path: meta.path,
          severity: 'error',
          message: formatDiagnosticMessage(
            meta.id,
            `Row ${rowNumber}: ${coerced.error}`,
            coerced.expected,
            coerced.fix,
          ),
        });
        continue;
      }

      if (coerced.value !== undefined) {
        const [categoryKey, leafKey] = meta.path.split('.') as [PassportCategoryId, string];
        if (!rawRecord[categoryKey]) {
          rawRecord[categoryKey] = {};
        }
        rawRecord[categoryKey][leafKey] = coerced.value;
      }
    }

    const validationReport = validateBatteryPassport(rawRecord);
    const coercedPaths = new Set(coercionErrors.map((e) => e.path));

    const validationRowErrors: CsvRowError[] = [];
    const validationRowWarnings: CsvRowError[] = [];

    for (const issue of validationReport.issues) {
      if (coercedPaths.has(issue.path)) {
        continue;
      }
      const rowIssue: CsvRowError = {
        rowNumber,
        skuIndex,
        fieldId: issue.fieldId,
        path: issue.path,
        severity: issue.severity,
        message: `[Row ${rowNumber}] ${issue.message}`,
      };
      if (issue.severity === 'error') {
        validationRowErrors.push(rowIssue);
      } else {
        validationRowWarnings.push(rowIssue);
      }
    }

    const uid =
      typeof rawRecord.generalProductInfo?.batteryUniqueIdentifier === 'string'
        ? rawRecord.generalProductInfo.batteryUniqueIdentifier.trim()
        : undefined;

    const duplicateErrors: CsvRowError[] = [];
    if (uid && uid.length > 0) {
      const firstSeenRow = seenBatteryIds.get(uid);
      if (firstSeenRow !== undefined) {
        duplicateErrors.push({
          rowNumber,
          skuIndex,
          fieldId: 'BP-GEN-01',
          path: 'generalProductInfo.batteryUniqueIdentifier',
          severity: 'error',
          message: formatDiagnosticMessage(
            'BP-GEN-01',
            `Row ${rowNumber}: Duplicate batteryUniqueIdentifier "${uid}" (first seen on row ${firstSeenRow})`,
            'Unique batteryUniqueIdentifier for every row in the CSV batch',
            `Assign a distinct batteryUniqueIdentifier on row ${rowNumber}`,
          ),
        });
      } else {
        seenBatteryIds.set(uid, rowNumber);
      }
    }

    const errors = [...headerErrors, ...coercionErrors, ...duplicateErrors, ...validationRowErrors];
    const isValid = errors.length === 0 && validationReport.isValid;

    if (isValid) {
      validPassports.push(rawRecord as unknown as BatteryPassport);
    }

    rowResults.push({
      rowNumber,
      skuIndex,
      batteryUniqueIdentifier: uid,
      isValid,
      mandatoryCompleted: validationReport.mandatoryCompleted,
      mandatoryTotal: validationReport.mandatoryTotal,
      completenessPercent: validationReport.completenessPercent,
      passport: isValid ? (rawRecord as unknown as BatteryPassport) : undefined,
      rawRecord,
      errors,
      warnings: validationRowWarnings,
      validationReport,
    });
  }

  const validCount = rowResults.filter((r) => r.isValid).length;
  return {
    delimiter: parsed.delimiter,
    headers: parsed.headers,
    totalRows: parsed.rows.length,
    validCount,
    errorRowCount: rowResults.length - validCount,
    truncatedByLimit,
    headerErrors,
    rows: rowResults,
    validPassports,
  };
}
