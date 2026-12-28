import { describe, expect, it } from 'vitest';
import {
  ACCESS_TIERS,
  BATTERY_PASS_FIELDS,
  BATTERY_PASS_V2_ATTRIBUTE_COUNT,
  BatteryPassportSchema,
  MANDATORY_GUIDANCE_V2_COUNT,
  PASSPORT_CATEGORIES,
  PassportFieldMetaSchema,
  getFieldMetaById,
  getFieldMetaByPath,
  getFieldsByAccessTier,
  getFieldsByCategory,
  getMandatoryFields,
  isValidCasNumber,
} from '@/core/types.ts';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
  DEMO_SAMPLE_PASSPORTS,
} from '@/core/samples.ts';

function clonePassport<T>(value: T): T {
  return structuredClone(value);
}

function collectLeafPaths(obj: Record<string, unknown>, prefix = ''): string[] {
  const paths: string[] = [];
  for (const [key, val] of Object.entries(obj)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      nextPath !== 'performanceDurability.temperatureRangeOperatingC'
    ) {
      paths.push(...collectLeafPaths(val as Record<string, unknown>, nextPath));
    } else {
      paths.push(nextPath);
    }
  }
  return paths;
}

describe('BatteryPass v2.0 & EU 2023/1542 Schema Registry', () => {
  it('defines exactly 92 attributes across 8 categories with 71 mandatory Guidance v2.0 points', () => {
    expect(PASSPORT_CATEGORIES).toHaveLength(8);
    expect(BATTERY_PASS_FIELDS).toHaveLength(92);
    expect(BATTERY_PASS_V2_ATTRIBUTE_COUNT).toBe(92);
    expect(MANDATORY_GUIDANCE_V2_COUNT).toBe(71);
    expect(getMandatoryFields()).toHaveLength(71);

    const uniqueIds = new Set(BATTERY_PASS_FIELDS.map((field) => field.id));
    const uniquePaths = new Set(BATTERY_PASS_FIELDS.map((field) => field.path));
    expect(uniqueIds.size).toBe(92);
    expect(uniquePaths.size).toBe(92);
  });

  it('tags every field with a valid Annex XIII access tier and metadata schema', () => {
    for (const field of BATTERY_PASS_FIELDS) {
      const parsed = PassportFieldMetaSchema.safeParse(field);
      expect(parsed.success, `Invalid metadata for ${field.id}`).toBe(true);
      expect(ACCESS_TIERS).toContain(field.accessTier);
      expect(typeof field.mandatory).toBe('boolean');
    }

    const publicCount = getFieldsByAccessTier('public').length;
    const legitimateCount = getFieldsByAccessTier('legitimate_interest').length;
    const authoritiesCount = getFieldsByAccessTier('authorities').length;
    expect(publicCount + legitimateCount + authoritiesCount).toBe(92);
    expect(publicCount).toBeGreaterThan(0);
    expect(legitimateCount).toBeGreaterThan(0);
    expect(authoritiesCount).toBeGreaterThan(0);

    expect(getFieldMetaById('BP-GEN-01')?.path).toBe('generalProductInfo.batteryUniqueIdentifier');
    expect(getFieldMetaByPath('performanceDurability.stateOfHealthPct')?.accessTier).toBe(
      'legitimate_interest',
    );
    expect(getFieldsByCategory('passportGovernance')).toHaveLength(4);
  });

  it('maintains a 1-to-1 bijection between the 92 registry paths and sample passport attributes', () => {
    const sampleLeafPaths = new Set(
      collectLeafPaths(DEMO_EV_NMC_PASSPORT as unknown as Record<string, unknown>),
    );
    const registryPaths = new Set(BATTERY_PASS_FIELDS.map((field) => field.path));

    expect(sampleLeafPaths.size).toBe(92);
    expect(sampleLeafPaths).toEqual(registryPaths);
  });
});

describe('DEMO Sample Battery Passports', () => {
  it('exports 3 DEMO-tagged samples covering EV, LMT, and Industrial >2 kWh', () => {
    expect(DEMO_SAMPLE_PASSPORTS).toHaveLength(3);
    expect(DEMO_SAMPLE_PASSPORTS.map((entry) => entry.tag)).toEqual(['DEMO', 'DEMO', 'DEMO']);
    expect(DEMO_SAMPLE_PASSPORTS.map((entry) => entry.passport.generalProductInfo.batteryCategory)).toEqual([
      'EV',
      'LMT',
      'INDUSTRIAL_GT_2KWH',
    ]);
    for (const entry of DEMO_SAMPLE_PASSPORTS) {
      expect(entry.label).toContain('DEMO');
      expect(entry.passport.generalProductInfo.manufacturerName).toContain('DEMO');
    }
  });

  it('validates DEMO EV NMC811 sample strictly', () => {
    const result = BatteryPassportSchema.safeParse(DEMO_EV_NMC_PASSPORT);
    expect(result.success).toBe(true);
  });

  it('validates DEMO E-Bike LMT LFP sample strictly', () => {
    const result = BatteryPassportSchema.safeParse(DEMO_LMT_LFP_PASSPORT);
    expect(result.success).toBe(true);
  });

  it('validates DEMO Industrial >2 kWh sample strictly', () => {
    const result = BatteryPassportSchema.safeParse(DEMO_INDUSTRIAL_BESS_PASSPORT);
    expect(result.success).toBe(true);
  });

  it('passes validation when all 21 non-mandatory attributes are omitted', () => {
    const minimal = clonePassport(DEMO_EV_NMC_PASSPORT);
    for (const field of BATTERY_PASS_FIELDS) {
      if (!field.mandatory) {
        const [categoryKey, fieldKey] = field.path.split('.') as [keyof typeof minimal, string];
        delete (minimal[categoryKey] as unknown as Record<string, unknown>)[fieldKey];
      }
    }

    const result = BatteryPassportSchema.safeParse(minimal);
    expect(result.success).toBe(true);
  });
});

describe('Negative Validation & Field Path Diagnostics', () => {
  it('fails with exact path when a mandatory field is missing', () => {
    const broken = clonePassport(DEMO_EV_NMC_PASSPORT);
    delete (broken.generalProductInfo as unknown as Record<string, unknown>).batteryUniqueIdentifier;

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['generalProductInfo', 'batteryUniqueIdentifier']);
    }
  });

  it('fails with exact path when mandatory carbon footprint or dismantling fields are missing', () => {
    const broken = clonePassport(DEMO_LMT_LFP_PASSPORT);
    delete (broken.carbonFootprint as unknown as Record<string, unknown>).carbonFootprintPerKwhKgCo2e;
    delete (broken.circularityRecycledContent as unknown as Record<string, unknown>).dismantlingManualUrl;

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(paths).toContain('carbonFootprint.carbonFootprintPerKwhKgCo2e');
      expect(paths).toContain('circularityRecycledContent.dismantlingManualUrl');
    }
  });

  it('rejects invalid Annex XIII access tiers on field metadata', () => {
    const invalidMeta = {
      ...BATTERY_PASS_FIELDS[0],
      accessTier: 'internal_confidential',
    };
    const result = PassportFieldMetaSchema.safeParse(invalidMeta);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['accessTier']);
    }
  });

  it('rejects malformed URLs, calendar dates, country codes, and CAS numbers with exact paths', () => {
    const broken = clonePassport(DEMO_EV_NMC_PASSPORT);
    broken.labelsCertifications.euDeclarationOfConformityUrl = 'javascript:alert(1)';
    broken.generalProductInfo.manufacturingDate = '2026-02-30';
    broken.generalProductInfo.manufacturingCountryCode = 'deu';
    broken.materialComposition.hazardousSubstancesDeclared[0]!.casNumber = 'invalid-cas';
    broken.passportGovernance.gs1DigitalLinkUri = 'https://example.eu/pass/not-gs1';

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(paths).toContain('labelsCertifications.euDeclarationOfConformityUrl');
      expect(paths).toContain('generalProductInfo.manufacturingDate');
      expect(paths).toContain('generalProductInfo.manufacturingCountryCode');
      expect(paths).toContain('materialComposition.hazardousSubstancesDeclared.0.casNumber');
      expect(paths).toContain('passportGovernance.gs1DigitalLinkUri');
    }
  });

  it('rejects negative physical measurements and out-of-range percentages', () => {
    const broken = clonePassport(DEMO_LMT_LFP_PASSPORT);
    broken.generalProductInfo.batteryWeightKg = -2.5;
    broken.circularityRecycledContent.recycledLithiumSharePct = 104;

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(paths).toContain('generalProductInfo.batteryWeightKg');
      expect(paths).toContain('circularityRecycledContent.recycledLithiumSharePct');
    }
  });

  it('rejects lifecycle carbon footprint stage shares that do not sum to 100%', () => {
    const broken = clonePassport(DEMO_EV_NMC_PASSPORT);
    broken.carbonFootprint.rawMaterialStageSharePct = 20;

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['carbonFootprint', 'rawMaterialStageSharePct']);
    }
  });

  it('rejects physically invalid voltage envelopes, capacity, temp window, and <=2 kWh industrial batteries', () => {
    const broken = clonePassport(DEMO_INDUSTRIAL_BESS_PASSPORT);
    broken.performanceDurability.minimumVoltageV = 60;
    broken.performanceDurability.maximumVoltageV = 50;
    broken.performanceDurability.remainingCapacityAh = 400;
    broken.performanceDurability.temperatureRangeOperatingC = { minC: 55, maxC: 10 };
    broken.performanceDurability.ratedEnergyKwh = 1.9;

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(paths).toContain('performanceDurability.minimumVoltageV');
      expect(paths).toContain('performanceDurability.maximumVoltageV');
      expect(paths).toContain('performanceDurability.remainingCapacityAh');
      expect(paths).toContain('performanceDurability.temperatureRangeOperatingC.minC');
      expect(paths).toContain('performanceDurability.ratedEnergyKwh');
    }
  });

  it('rejects cobalt or lithium mass > 0 when origin countries are omitted', () => {
    const broken = clonePassport(DEMO_EV_NMC_PASSPORT);
    broken.supplyChainDueDiligence.cobaltOriginCountries = [];
    broken.supplyChainDueDiligence.lithiumOriginCountries = [];

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(paths).toContain('supplyChainDueDiligence.cobaltOriginCountries');
      expect(paths).toContain('supplyChainDueDiligence.lithiumOriginCountries');
    }
  });

  it('rejects unexpected extra fields under strict schema enforcement', () => {
    const broken = clonePassport(DEMO_LMT_LFP_PASSPORT) as unknown as Record<string, unknown>;
    (broken.generalProductInfo as Record<string, unknown>).unrecognizedAttribute = 'leak';

    const result = BatteryPassportSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it('enforces CAS Registry Number check-digit verification and accepts GS1 query-string URIs', () => {
    expect(isValidCasNumber('21324-40-3')).toBe(true);
    expect(isValidCasNumber('1234-56-0')).toBe(false);

    const badCas = clonePassport(DEMO_EV_NMC_PASSPORT);
    badCas.materialComposition.hazardousSubstancesDeclared[0]!.casNumber = '1234-56-0';
    const casResult = BatteryPassportSchema.safeParse(badCas);
    expect(casResult.success).toBe(false);
    if (!casResult.success) {
      expect(casResult.error.issues[0]?.path).toEqual([
        'materialComposition',
        'hazardousSubstancesDeclared',
        0,
        'casNumber',
      ]);
    }

    const queryUriPack = clonePassport(DEMO_LMT_LFP_PASSPORT);
    queryUriPack.passportGovernance.gs1DigitalLinkUri =
      'https://openbatterypass-studio.pages.dev/demo/01/04260912340021?cat=LMT';
    expect(BatteryPassportSchema.safeParse(queryUriPack).success).toBe(true);
  });
});
