import {
  BATTERY_PASS_FIELDS,
  type AccessTier,
  type BatteryPassport,
  type PassportCategoryId,
} from './types.ts';
import { projectPassportByAccessTier } from './validator.ts';

export interface JsonLdExportOptions {
  readonly accessTier?: AccessTier;
  readonly pretty?: boolean;
}

export interface PassportJsonLdDocument {
  readonly '@context': readonly [string, Readonly<Record<string, string>>];
  readonly '@id': string;
  readonly '@type': readonly [string, string];
  readonly schemaVersion: '2.0.0';
  readonly accessTier: AccessTier;
  readonly gs1DigitalLink: string;
  readonly visibleFieldCount: number;
  readonly redactedFieldCount: number;
  readonly data: Partial<Record<PassportCategoryId, Record<string, unknown>>>;
}

const BATTERY_PASS_CONTEXT_TERMS: Readonly<Record<string, string>> = (() => {
  const ctx: Record<string, string> = {
    bp: 'https://w3id.org/batterypass/v2/',
    eu2023: 'https://data.europa.eu/eli/reg/2023/1542/',
    gs1: 'https://gs1.org/voc/',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    schemaVersion: 'bp:schemaVersion',
    accessTier: 'bp:accessTier',
    gs1DigitalLink: 'gs1:digitalLink',
    visibleFieldCount: 'bp:visibleFieldCount',
    redactedFieldCount: 'bp:redactedFieldCount',
    data: 'bp:data',
    generalProductInfo: 'bp:generalProductInfo',
    labelsCertifications: 'bp:labelsCertifications',
    carbonFootprint: 'bp:carbonFootprint',
    supplyChainDueDiligence: 'bp:supplyChainDueDiligence',
    materialComposition: 'bp:materialComposition',
    circularityRecycledContent: 'bp:circularityRecycledContent',
    performanceDurability: 'bp:performanceDurability',
    passportGovernance: 'bp:passportGovernance',
    // Nested object keys used in temperatureRangeOperatingC and hazardousSubstancesDeclared
    minC: 'bp:minC',
    maxC: 'bp:maxC',
    substanceName: 'bp:substanceName',
    casNumber: 'bp:casNumber',
    concentrationPct: 'bp:concentrationPct',
    hazardClass: 'bp:hazardClass',
  };

  for (const field of BATTERY_PASS_FIELDS) {
    const leafKey = field.path.split('.')[1];
    if (leafKey) {
      ctx[leafKey] = `bp:${leafKey}`;
    }
  }
  return ctx;
})();

/**
 * Projects and wraps a BatteryPassport into a BatteryPass-Ready v2.0 / EU 2023/1542
 * JSON-LD 1.1 document respecting Annex XIII access-tier boundaries.
 */
export function exportPassportToJsonLd(
  passport: BatteryPassport,
  options: JsonLdExportOptions = {},
): PassportJsonLdDocument {
  const accessTier = options.accessTier ?? 'authorities';
  const projection = projectPassportByAccessTier(passport, accessTier);

  return {
    '@context': ['https://www.w3.org/ns/credentials/v2', BATTERY_PASS_CONTEXT_TERMS],
    '@id': passport.generalProductInfo.passportIdentifier,
    '@type': ['eu2023:BatteryPassport', 'bp:BatteryPassV2'],
    schemaVersion: passport.passportGovernance.passportSchemaVersion,
    accessTier,
    gs1DigitalLink: passport.passportGovernance.gs1DigitalLinkUri,
    visibleFieldCount: projection.visibleFieldCount,
    redactedFieldCount: projection.redactedFieldCount,
    data: projection.data,
  };
}

export function serializePassportJsonLd(
  passport: BatteryPassport,
  options: JsonLdExportOptions = {},
): string {
  const doc = exportPassportToJsonLd(passport, options);
  return options.pretty === false ? JSON.stringify(doc) : `${JSON.stringify(doc, null, 2)}\n`;
}
