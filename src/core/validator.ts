import { z } from 'zod';
import {
  extractGtinFromDigitalLink,
  isValidGtin,
  normalizeGtin14,
  parseGs1DigitalLinkUri,
} from './gs1.ts';
import {
  ACCESS_TIERS,
  BATTERY_PASS_FIELDS,
  CarbonFootprintSchema,
  CircularityRecycledContentSchema,
  GeneralProductInfoSchema,
  LabelsCertificationsSchema,
  MANDATORY_GUIDANCE_V2_COUNT,
  MaterialCompositionSchema,
  PASSPORT_CATEGORIES,
  PASSPORT_CATEGORY_IDS,
  PassportGovernanceSchema,
  PerformanceDurabilitySchema,
  SupplyChainDueDiligenceSchema,
  getFieldMetaById,
  getFieldMetaByPath,
  getFieldsByAccessTier,
  getFieldsByCategory,
  type AccessTier,
  type BatteryPassport,
  type PassportCategoryId,
  type PassportFieldMeta,
} from './types.ts';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  readonly fieldId: string;
  readonly path: string;
  readonly category: PassportCategoryId;
  readonly accessTier: AccessTier;
  readonly severity: ValidationSeverity;
  readonly message: string;
}

export interface CategoryValidationSummary {
  readonly category: PassportCategoryId;
  readonly title: string;
  readonly completed: number;
  readonly total: number;
  readonly mandatoryCompleted: number;
  readonly mandatoryTotal: number;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly completenessPercent: number;
}

export interface AccessTierSummary {
  readonly tier: AccessTier;
  readonly completed: number;
  readonly total: number;
  readonly mandatoryCompleted: number;
  readonly mandatoryTotal: number;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly compliant: boolean;
}

export type TierSummaryMap = Record<AccessTier, AccessTierSummary>;
export type CategoryBreakdownMap = Record<PassportCategoryId, CategoryValidationSummary>;

export interface ValidationReport {
  readonly isValid: boolean;
  readonly mandatoryCompleted: number;
  readonly mandatoryTotal: number;
  readonly completenessPercent: number;
  readonly totalCompleted: number;
  readonly totalAttributes: number;
  readonly categoryBreakdown: CategoryBreakdownMap;
  readonly tierSummary: TierSummaryMap;
  readonly issues: readonly ValidationIssue[];
}

export interface TierProjectionResult {
  readonly viewerTier: AccessTier;
  readonly visibleFieldCount: number;
  readonly redactedFieldCount: number;
  readonly redactedFieldIds: readonly string[];
  readonly data: Partial<Record<PassportCategoryId, Record<string, unknown>>>;
}

const CATEGORY_SCHEMAS: Record<PassportCategoryId, z.ZodType<unknown>> = {
  generalProductInfo: GeneralProductInfoSchema,
  labelsCertifications: LabelsCertificationsSchema,
  carbonFootprint: CarbonFootprintSchema,
  supplyChainDueDiligence: SupplyChainDueDiligenceSchema,
  materialComposition: MaterialCompositionSchema,
  circularityRecycledContent: CircularityRecycledContentSchema,
  performanceDurability: PerformanceDurabilitySchema,
  passportGovernance: PassportGovernanceSchema,
};

interface FieldHint {
  readonly expected: string;
  readonly fix: string;
}

const FIELD_HINTS: Record<string, FieldHint> = {
  'BP-GEN-01': {
    expected: '6-128 character ISO/IEC 15459 or GS1 battery identifier ([A-Za-z0-9._:/-])',
    fix: 'Provide a valid unique battery identifier such as "DEMO-RV-EV-NMC811-2026-000142"',
  },
  'BP-GEN-02': {
    expected: 'Valid https:// URI or urn: passport identifier (min 8 chars)',
    fix: 'Set an https:// URI or URN identifying the digital battery passport',
  },
  'BP-GEN-03': {
    expected: 'One of EV, LMT, or INDUSTRIAL_GT_2KWH',
    fix: 'Select EV, LMT, or INDUSTRIAL_GT_2KWH matching the battery legal scope',
  },
  'BP-GEN-08': {
    expected: 'Valid contact email address or http(s) URL',
    fix: 'Provide an official manufacturer support email or contact URL',
  },
  'BP-GEN-09': {
    expected: '6-40 character alphanumeric EORI, GLN, or national economic operator identifier',
    fix: 'Enter the operator EORI or GLN (e.g. DE4829103847120)',
  },
  'BP-GEN-11': {
    expected: '2-letter uppercase ISO 3166-1 alpha-2 country code',
    fix: 'Use a valid uppercase 2-letter code such as DE, CN, KR, or PL',
  },
  'BP-GEN-12': {
    expected: 'Valid ISO 8601 calendar date (YYYY-MM-DD)',
    fix: 'Enter the manufacturing date in YYYY-MM-DD format',
  },
  'BP-GEN-13': {
    expected: 'Positive finite battery mass in kg greater than declared active material sums',
    fix: 'Enter accurate positive pack mass in kilograms (kg)',
  },
  'BP-GEN-14': {
    expected: 'One of original, repurposed, remanufactured, reused, or waste',
    fix: 'Set batteryStatus to the current Annex XIII Pt. 4 lifecycle state',
  },
  'BP-GEN-15': {
    expected: 'Valid ISO date (YYYY-MM-DD) on or after manufacturingDate',
    fix: 'Ensure puttingIntoServiceDate is a valid ISO date not earlier than manufacturingDate',
  },
  'BP-LBL-01': {
    expected: 'Boolean true confirming crossed-out wheeled bin marking',
    fix: 'Affix the separate collection symbol per Art. 13(3) and set separateCollectionSymbol to true',
  },
  'BP-LBL-02': {
    expected: 'One of none, Cd, Pb, or Cd_Pb',
    fix: 'Specify Cd/Pb chemical marking per Annex VI Part B thresholds',
  },
  'BP-LBL-03': {
    expected: 'Boolean true confirming CE marking conformity assessment',
    fix: 'Complete EU conformity assessment per Art. 19-20 and set ceMarkingPresent to true',
  },
  'BP-CFP-01': {
    expected: 'Positive finite carbon intensity in kgCO2e/kWh',
    fix: 'Provide positive cradle-to-grave carbon footprint per kWh of total energy',
  },
  'BP-CFP-02': {
    expected: 'Positive finite absolute carbon footprint in kgCO2e',
    fix: 'Enter positive total absolute battery carbon footprint in kgCO2e',
  },
  'BP-CFP-03': {
    expected: 'Lifecycle carbon shares (raw material + manufacturing + distribution + EoL) summing to 100% (+/-0.5%)',
    fix: 'Adjust the four lifecycle stage percentages so their sum equals 100%',
  },
  'BP-SCD-05': {
    expected: 'Non-empty array of uppercase ISO 3166-1 alpha-2 codes when cobaltMassKg > 0',
    fix: 'Declare at least one cobalt origin country code or set cobaltMassKg to 0 for Co-free chemistries',
  },
  'BP-SCD-06': {
    expected: 'Non-empty array of uppercase ISO 3166-1 alpha-2 codes when lithiumMassKg > 0',
    fix: 'Declare at least one lithium origin country code when lithiumMassKg > 0',
  },
  'BP-MAT-01': {
    expected: 'One of NMC811, NMC622, NMC532, NMC111, NCA, LFP, LMFP, LTO, or Na-ion',
    fix: 'Provide a standardized battery cell chemistry identifier',
  },
  'BP-MAT-06': {
    expected: 'Array of hazardous substance declarations with valid CAS numbers (e.g. 21324-40-3)',
    fix: 'Use valid CAS Registry Number format NNNNNNN-NN-N and positive concentrationPct <= 100',
  },
  'BP-PRF-02': {
    expected: 'Positive rated energy in kWh (strictly > 2 kWh for INDUSTRIAL_GT_2KWH)',
    fix: 'Provide ratedEnergyKwh > 2 kWh for in-scope industrial batteries or verify nameplate Ah * V / 1000',
  },
  'BP-PRF-04': {
    expected: 'Positive minimum cut-off voltage strictly less than nominalVoltageV',
    fix: 'Set minimumVoltageV lower than nominalVoltageV',
  },
  'BP-PRF-05': {
    expected: 'Positive maximum charge voltage strictly greater than nominalVoltageV',
    fix: 'Set maximumVoltageV higher than nominalVoltageV',
  },
  'BP-PRF-11': {
    expected: 'Finite State of Health percentage between 0 and 100',
    fix: 'Enter current SoH percentage in the range 0..100',
  },
  'BP-GOV-01': {
    expected: 'Valid https:// GS1 Digital Link URI with /01/<8-14 digit GTIN> and valid Modulo-10 check digit',
    fix: 'Encode an https:// GS1 Digital Link URI with a valid Modulo-10 GTIN under /01/',
  },
  'BP-GOV-02': {
    expected: 'One of qr_code or data_matrix',
    fix: 'Set dataCarrierType to qr_code or data_matrix per EN 18216',
  },
  'BP-GOV-03': {
    expected: 'Exact schema version literal "2.0.0"',
    fix: 'Set passportGovernance.passportSchemaVersion to "2.0.0"',
  },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripTrailingPeriod(text: string): string {
  return text.trim().replace(/\.+$/, '');
}

export function formatDiagnosticMessage(
  fieldId: string,
  whatFailed: string,
  expected: string,
  fix: string,
): string {
  const cleanFail = stripTrailingPeriod(whatFailed);
  const cleanExpected = stripTrailingPeriod(expected);
  const cleanFix = stripTrailingPeriod(fix);
  return `[${fieldId}] — ${cleanFail}. Expected: ${cleanExpected}. Fix: ${cleanFix}.`;
}

function getDefaultHint(meta: PassportFieldMeta): FieldHint {
  const specific = FIELD_HINTS[meta.id];
  if (specific) {
    return specific;
  }
  if (meta.unit === '%') {
    return {
      expected: `Finite percentage value between 0 and 100 (${meta.label})`,
      fix: `Enter a numeric percentage between 0 and 100 for ${meta.path}`,
    };
  }
  if (meta.unit) {
    return {
      expected: `Valid numeric measurement in ${meta.unit} for ${meta.label}`,
      fix: `Provide a valid numeric value in ${meta.unit} at ${meta.path}`,
    };
  }
  if (meta.path.toLowerCase().includes('url')) {
    return {
      expected: 'Valid http(s) URL pointing to supporting documentation',
      fix: `Provide an accessible https:// URL for ${meta.path}`,
    };
  }
  return {
    expected: `Valid non-empty value conforming to ${meta.legalBasis}`,
    fix: `Populate ${meta.path} with a valid value matching ${meta.legalBasis}`,
  };
}

function getValueAtPath(root: Record<string, unknown>, dotPath: string): unknown {
  const segments = dotPath.split('.');
  let current: unknown = root;
  for (const segment of segments) {
    if (!isPlainRecord(current) || !(segment in current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function isFieldPresent(root: Record<string, unknown>, dotPath: string): boolean {
  const val = getValueAtPath(root, dotPath);
  if (val === undefined || val === null) {
    return false;
  }
  if (typeof val === 'string' && val.trim().length === 0) {
    return false;
  }
  return true;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildEmptyCategoryBreakdown(issues: readonly ValidationIssue[]): CategoryBreakdownMap {
  const result = {} as CategoryBreakdownMap;
  for (const catMeta of PASSPORT_CATEGORIES) {
    const fields = getFieldsByCategory(catMeta.id);
    const mandatoryFields = fields.filter((f) => f.mandatory);
    const catIssues = issues.filter((i) => i.category === catMeta.id);
    result[catMeta.id] = {
      category: catMeta.id,
      title: catMeta.title,
      completed: 0,
      total: fields.length,
      mandatoryCompleted: 0,
      mandatoryTotal: mandatoryFields.length,
      errorCount: catIssues.filter((i) => i.severity === 'error').length,
      warningCount: catIssues.filter((i) => i.severity === 'warning').length,
      completenessPercent: 0,
    };
  }
  return result;
}

function buildEmptyTierSummary(issues: readonly ValidationIssue[]): TierSummaryMap {
  const result = {} as TierSummaryMap;
  for (const tier of ACCESS_TIERS) {
    const fields = getFieldsByAccessTier(tier);
    const mandatoryFields = fields.filter((f) => f.mandatory);
    const tierIssues = issues.filter((i) => i.accessTier === tier);
    const errorCount = tierIssues.filter((i) => i.severity === 'error').length;
    result[tier] = {
      tier,
      completed: 0,
      total: fields.length,
      mandatoryCompleted: 0,
      mandatoryTotal: mandatoryFields.length,
      errorCount,
      warningCount: tierIssues.filter((i) => i.severity === 'warning').length,
      compliant: errorCount === 0,
    };
  }
  return result;
}

interface IssueCollector {
  readonly issues: ValidationIssue[];
  readonly erroredFieldIds: Set<string>;
  readonly dedupeKeys: Set<string>;
  add(issue: ValidationIssue, dedupeKey?: string): void;
}

function createIssueCollector(): IssueCollector {
  const issues: ValidationIssue[] = [];
  const erroredFieldIds = new Set<string>();
  const dedupeKeys = new Set<string>();

  return {
    issues,
    erroredFieldIds,
    dedupeKeys,
    add(issue: ValidationIssue, dedupeKey?: string) {
      const key = dedupeKey ?? `${issue.fieldId}::${issue.severity}::${issue.path}::${issue.message}`;
      if (dedupeKeys.has(key)) {
        return;
      }
      dedupeKeys.add(key);
      issues.push(issue);
      if (issue.severity === 'error') {
        erroredFieldIds.add(issue.fieldId);
      }
    },
  };
}

function runDomainRuleChecks(root: Record<string, unknown>, collector: IssueCollector): void {
  const gen = isPlainRecord(root.generalProductInfo) ? root.generalProductInfo : undefined;
  const lbl = isPlainRecord(root.labelsCertifications) ? root.labelsCertifications : undefined;
  const cfp = isPlainRecord(root.carbonFootprint) ? root.carbonFootprint : undefined;
  const scd = isPlainRecord(root.supplyChainDueDiligence) ? root.supplyChainDueDiligence : undefined;
  const mat = isPlainRecord(root.materialComposition) ? root.materialComposition : undefined;
  const cir = isPlainRecord(root.circularityRecycledContent) ? root.circularityRecycledContent : undefined;
  const prf = isPlainRecord(root.performanceDurability) ? root.performanceDurability : undefined;
  const gov = isPlainRecord(root.passportGovernance) ? root.passportGovernance : undefined;

  const pushRuleIssue = (
    fieldId: string,
    severity: ValidationSeverity,
    ruleKey: string,
    whatFailed: string,
    expectedOverride?: string,
    fixOverride?: string,
  ): void => {
    const meta = getFieldMetaById(fieldId);
    if (!meta) {
      return;
    }
    const hint = getDefaultHint(meta);
    collector.add(
      {
        fieldId: meta.id,
        path: meta.path,
        category: meta.category,
        accessTier: meta.accessTier,
        severity,
        message: formatDiagnosticMessage(
          meta.id,
          whatFailed,
          expectedOverride ?? hint.expected,
          fixOverride ?? hint.fix,
        ),
      },
      `${meta.id}::${ruleKey}`,
    );
  };

  // 1. Labels & EU market placement requirements beyond primitive boolean type checks
  if (lbl) {
    if (lbl.separateCollectionSymbol === false) {
      pushRuleIssue(
        'BP-LBL-01',
        'error',
        'separate-collection-false',
        'Separate collection symbol flag is false',
      );
    }
    if (lbl.ceMarkingPresent === false) {
      pushRuleIssue(
        'BP-LBL-03',
        'error',
        'ce-marking-false',
        'CE marking attestation is false',
      );
    }
  }

  // 2. Commissioning date cannot precede manufacturing date
  if (
    gen &&
    typeof gen.manufacturingDate === 'string' &&
    typeof gen.puttingIntoServiceDate === 'string' &&
    z.iso.date().safeParse(gen.manufacturingDate).success &&
    z.iso.date().safeParse(gen.puttingIntoServiceDate).success &&
    gen.puttingIntoServiceDate < gen.manufacturingDate
  ) {
    pushRuleIssue(
      'BP-GEN-15',
      'error',
      'service-before-mfg',
      `Putting into service date (${gen.puttingIntoServiceDate}) precedes manufacturing date (${gen.manufacturingDate})`,
    );
  }

  // 3. Carbon footprint stage percentage sum rule (100% +/- 0.5%)
  if (
    cfp &&
    typeof cfp.rawMaterialStageSharePct === 'number' &&
    typeof cfp.manufacturingStageSharePct === 'number' &&
    typeof cfp.distributionStageSharePct === 'number' &&
    typeof cfp.endOfLifeStageSharePct === 'number' &&
    Number.isFinite(cfp.rawMaterialStageSharePct) &&
    Number.isFinite(cfp.manufacturingStageSharePct) &&
    Number.isFinite(cfp.distributionStageSharePct) &&
    Number.isFinite(cfp.endOfLifeStageSharePct)
  ) {
    const stageSum =
      cfp.rawMaterialStageSharePct +
      cfp.manufacturingStageSharePct +
      cfp.distributionStageSharePct +
      cfp.endOfLifeStageSharePct;

    if (stageSum < 99.5 || stageSum > 100.5) {
      pushRuleIssue(
        'BP-CFP-03',
        'error',
        'cfp-stage-sum',
        `Lifecycle carbon footprint stage shares sum to ${stageSum.toFixed(2)}%`,
      );
    }
  }

  // 4. Performance & electrical envelope checks
  if (prf) {
    const minV = typeof prf.minimumVoltageV === 'number' ? prf.minimumVoltageV : undefined;
    const nomV = typeof prf.nominalVoltageV === 'number' ? prf.nominalVoltageV : undefined;
    const maxV = typeof prf.maximumVoltageV === 'number' ? prf.maximumVoltageV : undefined;
    const ratedAh = typeof prf.ratedCapacityAh === 'number' ? prf.ratedCapacityAh : undefined;
    const ratedKwh = typeof prf.ratedEnergyKwh === 'number' ? prf.ratedEnergyKwh : undefined;
    const remAh = typeof prf.remainingCapacityAh === 'number' ? prf.remainingCapacityAh : undefined;

    if (minV !== undefined && nomV !== undefined && minV >= nomV) {
      pushRuleIssue(
        'BP-PRF-04',
        'error',
        'min-voltage-gte-nom',
        `Minimum cut-off voltage (${minV} V) is not strictly below nominal voltage (${nomV} V)`,
      );
    }
    if (maxV !== undefined && nomV !== undefined && maxV <= nomV) {
      pushRuleIssue(
        'BP-PRF-05',
        'error',
        'max-voltage-lte-nom',
        `Maximum charge voltage (${maxV} V) is not strictly above nominal voltage (${nomV} V)`,
      );
    }
    if (remAh !== undefined && ratedAh !== undefined && remAh > ratedAh * 1.1) {
      pushRuleIssue(
        'BP-PRF-12',
        'error',
        'remaining-gt-rated',
        `Remaining capacity (${remAh} Ah) exceeds 110% of rated capacity (${ratedAh} Ah)`,
        'Remaining capacity <= 110% of ratedCapacityAh',
        'Verify BMS remaining capacity measurement against ratedCapacityAh',
      );
    }
    if (
      gen?.batteryCategory === 'INDUSTRIAL_GT_2KWH' &&
      ratedKwh !== undefined &&
      Number.isFinite(ratedKwh) &&
      ratedKwh <= 2
    ) {
      pushRuleIssue(
        'BP-PRF-02',
        'error',
        'industrial-gt-2kwh',
        `Industrial battery declares ratedEnergyKwh = ${ratedKwh} kWh`,
      );
    }
    if (
      ratedAh !== undefined &&
      nomV !== undefined &&
      ratedKwh !== undefined &&
      ratedAh > 0 &&
      nomV > 0 &&
      ratedKwh > 0
    ) {
      const nameplateKwh = (ratedAh * nomV) / 1000;
      const relativeDrift = Math.abs(ratedKwh - nameplateKwh) / nameplateKwh;
      if (relativeDrift > 0.15) {
        pushRuleIssue(
          'BP-PRF-02',
          'warning',
          'nameplate-energy-drift',
          `Rated energy (${ratedKwh} kWh) diverges by ${(relativeDrift * 100).toFixed(1)}% from ratedCapacityAh * nominalVoltageV / 1000 (${nameplateKwh.toFixed(2)} kWh)`,
          'Consistent nameplate energy within 15% of Ah * V / 1000',
          'Verify ratedCapacityAh, nominalVoltageV, and ratedEnergyKwh consistency',
        );
      }
    }
  }

  // 5. Material mass balance & chemistry consistency
  if (mat) {
    const coKg = typeof mat.cobaltMassKg === 'number' ? mat.cobaltMassKg : 0;
    const liKg = typeof mat.lithiumMassKg === 'number' ? mat.lithiumMassKg : 0;
    const niKg = typeof mat.nickelMassKg === 'number' ? mat.nickelMassKg : 0;
    const pbKg = typeof mat.leadMassKg === 'number' ? mat.leadMassKg : 0;
    const grKg = typeof mat.naturalGraphiteMassKg === 'number' ? mat.naturalGraphiteMassKg : 0;
    const elKg = typeof mat.electrolyteMassKg === 'number' ? mat.electrolyteMassKg : 0;

    if (gen && typeof gen.batteryWeightKg === 'number' && gen.batteryWeightKg > 0) {
      const componentMassSum = coKg + liKg + niKg + pbKg + grKg + elKg;
      if (componentMassSum > gen.batteryWeightKg) {
        pushRuleIssue(
          'BP-GEN-13',
          'error',
          'mass-balance-exceeded',
          `Sum of declared chemical component masses (${componentMassSum.toFixed(2)} kg) exceeds total batteryWeightKg (${gen.batteryWeightKg} kg)`,
        );
      }
    }

    if (typeof mat.batteryChemistry === 'string') {
      const isLithiumChemistry = mat.batteryChemistry !== 'Na-ion';
      if (isLithiumChemistry && liKg === 0) {
        pushRuleIssue(
          'BP-MAT-08',
          'error',
          'li-mass-zero-for-li-chem',
          `Lithium mass is 0 kg for lithium-based chemistry ${mat.batteryChemistry}`,
          'Positive lithiumMassKg > 0 for lithium-ion chemistries',
          'Enter actual lithium metal equivalent mass in kg',
        );
      }
      if ((mat.batteryChemistry.startsWith('NMC') || mat.batteryChemistry === 'NCA') && niKg === 0) {
        pushRuleIssue(
          'BP-MAT-09',
          'error',
          'ni-mass-zero-for-nmc',
          `Nickel mass is 0 kg for nickel-rich chemistry ${mat.batteryChemistry}`,
          'Positive nickelMassKg > 0 for NMC/NCA chemistries',
          'Enter actual nickel mass in kg',
        );
      }
    }

    // 6. Supply chain origin country consistency with declared material masses
    if (scd) {
      if (coKg > 0 && Array.isArray(scd.cobaltOriginCountries) && scd.cobaltOriginCountries.length === 0) {
        pushRuleIssue(
          'BP-SCD-05',
          'error',
          'co-origins-missing',
          `Cobalt mass is ${coKg} kg but cobaltOriginCountries is empty`,
        );
      }
      if (liKg > 0 && Array.isArray(scd.lithiumOriginCountries) && scd.lithiumOriginCountries.length === 0) {
        pushRuleIssue(
          'BP-SCD-06',
          'error',
          'li-origins-missing',
          `Lithium mass is ${liKg} kg but lithiumOriginCountries is empty`,
        );
      }
    }

    // 7. Article 8 2031 recycled content readiness warnings when element mass > 0
    if (cir) {
      if (coKg > 0 && typeof cir.recycledCobaltSharePct === 'number' && cir.recycledCobaltSharePct < 16) {
        pushRuleIssue(
          'BP-CIR-01',
          'warning',
          'art8-co-2031-target',
          `Recycled cobalt share (${cir.recycledCobaltSharePct}%) is below the EU Art. 8 2031 minimum target (16%)`,
          'At least 16% recycled cobalt share for post-2031 compliance',
          'Increase post/pre-consumer recycled cobalt feedstock or document pre-2031 transition timeline',
        );
      }
      if (liKg > 0 && typeof cir.recycledLithiumSharePct === 'number' && cir.recycledLithiumSharePct < 6) {
        pushRuleIssue(
          'BP-CIR-02',
          'warning',
          'art8-li-2031-target',
          `Recycled lithium share (${cir.recycledLithiumSharePct}%) is below the EU Art. 8 2031 minimum target (6%)`,
          'At least 6% recycled lithium share for post-2031 compliance',
          'Increase recycled lithium share or document pre-2031 transition timeline',
        );
      }
      if (niKg > 0 && typeof cir.recycledNickelSharePct === 'number' && cir.recycledNickelSharePct < 6) {
        pushRuleIssue(
          'BP-CIR-03',
          'warning',
          'art8-ni-2031-target',
          `Recycled nickel share (${cir.recycledNickelSharePct}%) is below the EU Art. 8 2031 minimum target (6%)`,
          'At least 6% recycled nickel share for post-2031 compliance',
          'Increase recycled nickel share or document pre-2031 transition timeline',
        );
      }
    }
  }

  // 8. Due diligence readiness warnings
  if (scd) {
    if (scd.dueDiligencePolicyAdopted === false) {
      pushRuleIssue(
        'BP-SCD-02',
        'warning',
        'dd-policy-not-adopted',
        'Supply chain due diligence policy adoption is false',
        'OECD-aligned due diligence policy adopted prior to market placement',
        'Adopt and document an EU 2023/1542 Art. 48-49 due diligence policy',
      );
    }
    if (scd.thirdPartyVerificationStatus === 'pending_audit') {
      pushRuleIssue(
        'BP-SCD-03',
        'warning',
        'dd-audit-pending',
        'Third-party due diligence audit status is pending_audit',
        'Verified third-party due diligence assurance status',
        'Complete Notified Body verification under Art. 51 and update status to verified',
      );
    }
  }

  // 9. GS1 Digital Link Modulo-10 GTIN check digit & battery record product match validation
  if (gov && typeof gov.gs1DigitalLinkUri === 'string') {
    const gtin = extractGtinFromDigitalLink(gov.gs1DigitalLinkUri);
    if (gtin !== null && !isValidGtin(gtin)) {
      pushRuleIssue(
        'BP-GOV-01',
        'error',
        'gs1-gtin-checkdigit',
        `GTIN "${gtin}" in GS1 Digital Link URI failed GS1 Modulo-10 check digit validation`,
      );
    } else if (gtin !== null && gen) {
      try {
        const parsedLink = parseGs1DigitalLinkUri(gov.gs1DigitalLinkUri);
        const serialOrBatch =
          typeof gen.serialOrBatchNumber === 'string' ? gen.serialOrBatchNumber.trim() : '';
        const batteryUid =
          typeof gen.batteryUniqueIdentifier === 'string' ? gen.batteryUniqueIdentifier.trim() : '';
        const passportId =
          typeof gen.passportIdentifier === 'string' ? gen.passportIdentifier.trim() : '';

        if (
          parsedLink.serialNumber &&
          serialOrBatch.length > 0 &&
          parsedLink.serialNumber !== serialOrBatch &&
          parsedLink.serialNumber !== batteryUid
        ) {
          pushRuleIssue(
            'BP-GOV-01',
            'error',
            'gs1-serial-mismatch',
            `GS1 Digital Link serial "${parsedLink.serialNumber}" does not match serialOrBatchNumber ("${serialOrBatch}") or batteryUniqueIdentifier ("${batteryUid}")`,
            'GS1 AI (21) serial matching battery serialOrBatchNumber or batteryUniqueIdentifier',
            'Align the /21/<serial> segment in gs1DigitalLinkUri with serialOrBatchNumber or batteryUniqueIdentifier',
          );
        }

        if (
          parsedLink.lotOrBatch &&
          serialOrBatch.length > 0 &&
          parsedLink.lotOrBatch !== serialOrBatch &&
          parsedLink.serialNumber !== serialOrBatch
        ) {
          pushRuleIssue(
            'BP-GOV-01',
            'error',
            'gs1-lot-mismatch',
            `GS1 Digital Link lot/batch "${parsedLink.lotOrBatch}" does not match serialOrBatchNumber ("${serialOrBatch}")`,
            'GS1 AI (10) lot/batch matching serialOrBatchNumber',
            'Align the /10/<lot> segment in gs1DigitalLinkUri with serialOrBatchNumber',
          );
        }

        if (/^\d{8,14}$/.test(batteryUid) && isValidGtin(batteryUid)) {
          const uidGtin14 = normalizeGtin14(batteryUid);
          if (uidGtin14 !== parsedLink.gtin14) {
            pushRuleIssue(
              'BP-GOV-01',
              'error',
              'gs1-gtin-uid-mismatch',
              `GS1 Digital Link GTIN (${parsedLink.gtin14}) does not match batteryUniqueIdentifier GTIN (${uidGtin14})`,
              'GS1 AI (01) GTIN matching the GTIN in batteryUniqueIdentifier',
              'Update gs1DigitalLinkUri /01/<gtin> or batteryUniqueIdentifier so both reference the same GTIN',
            );
          }
        }

        const passportIdGtin = extractGtinFromDigitalLink(passportId);
        if (passportIdGtin !== null && isValidGtin(passportIdGtin)) {
          const passportGtin14 = normalizeGtin14(passportIdGtin);
          if (passportGtin14 !== parsedLink.gtin14) {
            pushRuleIssue(
              'BP-GOV-01',
              'error',
              'gs1-gtin-passport-mismatch',
              `GS1 Digital Link GTIN (${parsedLink.gtin14}) does not match passportIdentifier GTIN (${passportGtin14})`,
              'GS1 AI (01) GTIN matching the GTIN in passportIdentifier',
              'Align the GTIN in gs1DigitalLinkUri and passportIdentifier',
            );
          }
        }
      } catch {
        // Malformed URI is already reported by PassportGovernanceSchema
      }
    }
  }
}

function mapZodIssueToFieldMeta(
  categoryId: PassportCategoryId,
  issue: z.core.$ZodIssue,
): PassportFieldMeta | undefined {
  const firstSegment = issue.path[0];
  if (typeof firstSegment === 'string') {
    const byTopField = getFieldMetaByPath(`${categoryId}.${firstSegment}`);
    if (byTopField) {
      return byTopField;
    }
  }
  const catFields = getFieldsByCategory(categoryId);
  return catFields[0];
}

function describeZodIssue(
  categoryId: PassportCategoryId,
  issue: z.core.$ZodIssue,
  meta: PassportFieldMeta,
  catInput: Record<string, unknown>,
): { whatFailed: string; expected: string; fix: string; ruleKey: string } {
  const hint = getDefaultHint(meta);
  const issuePathStr = issue.path.map(String).join('.');
  const fullPath = issuePathStr ? `${categoryId}.${issuePathStr}` : meta.path;

  if (issue.code === 'invalid_type') {
    const expectedType = (issue as { expected?: string }).expected ?? 'valid value';
    const rawValue = issuePathStr ? getValueAtPath({ [categoryId]: catInput }, fullPath) : undefined;
    if (rawValue === undefined) {
      return {
        whatFailed: `${meta.mandatory ? 'Missing mandatory' : 'Missing'} attribute "${meta.label}" (${fullPath})`,
        expected: hint.expected,
        fix: hint.fix,
        ruleKey: 'missing',
      };
    }
    return {
      whatFailed: `Invalid type at "${fullPath}" (expected ${expectedType}, received ${typeof rawValue})`,
      expected: hint.expected,
      fix: hint.fix,
      ruleKey: 'invalid-type',
    };
  }

  if (issue.code === 'unrecognized_keys') {
    const keys = (issue as { keys?: string[] }).keys ?? [];
    return {
      whatFailed: `Unrecognized property key(s) in ${categoryId}: ${keys.join(', ')}`,
      expected: 'Strictly BatteryPass-Ready v2.0 attributes defined for this category',
      fix: `Remove unsupported field(s) (${keys.join(', ')}) from ${categoryId}`,
      ruleKey: `unrecognized-${keys.join(',')}`,
    };
  }

  if (issue.code === 'custom') {
    const msg = issue.message;
    if (msg.includes('stage shares must sum to 100%')) {
      return {
        whatFailed: msg,
        expected: hint.expected,
        fix: hint.fix,
        ruleKey: 'cfp-stage-sum',
      };
    }
    if (msg.includes('Minimum cut-off voltage')) {
      return {
        whatFailed: msg,
        expected: hint.expected,
        fix: hint.fix,
        ruleKey: 'min-voltage-gte-nom',
      };
    }
    if (msg.includes('Maximum charge voltage')) {
      return {
        whatFailed: msg,
        expected: hint.expected,
        fix: hint.fix,
        ruleKey: 'max-voltage-lte-nom',
      };
    }
    if (msg.includes('Remaining capacity')) {
      return {
        whatFailed: msg,
        expected: hint.expected,
        fix: hint.fix,
        ruleKey: 'remaining-gt-rated',
      };
    }
  }

  return {
    whatFailed: `Invalid value at "${fullPath}": ${issue.message}`,
    expected: hint.expected,
    fix: hint.fix,
    ruleKey: `zod-${issue.code}-${issuePathStr}`,
  };
}

/**
 * Pure, deterministic EU 2023/1542 & Guidance v2.0 Battery Passport validator.
 * Never throws uncaught exceptions on malformed or empty inputs.
 */
export function validateBatteryPassport(input: unknown): ValidationReport {
  const collector = createIssueCollector();

  if (!isPlainRecord(input)) {
    const fallbackMeta = getFieldMetaById('BP-GOV-03')!;
    collector.add({
      fieldId: 'BP-SCHEMA-01',
      path: '$root',
      category: fallbackMeta.category,
      accessTier: 'authorities',
      severity: 'error',
      message: formatDiagnosticMessage(
        'BP-SCHEMA-01',
        'Payload is not a valid Battery Passport object',
        'JSON object containing the 8 BatteryPass-Ready v2.0 categories',
        'Provide a structured Battery Passport object or load one of the 3 DEMO samples',
      ),
    });

    return {
      isValid: false,
      mandatoryCompleted: 0,
      mandatoryTotal: MANDATORY_GUIDANCE_V2_COUNT,
      completenessPercent: 0,
      totalCompleted: 0,
      totalAttributes: BATTERY_PASS_FIELDS.length,
      categoryBreakdown: buildEmptyCategoryBreakdown(collector.issues),
      tierSummary: buildEmptyTierSummary(collector.issues),
      issues: collector.issues,
    };
  }

  // Flag unknown top-level category keys
  const allowedTopKeys = new Set<string>(PASSPORT_CATEGORY_IDS);
  const unknownTopKeys = Object.keys(input).filter((k) => !allowedTopKeys.has(k));
  if (unknownTopKeys.length > 0) {
    collector.add({
      fieldId: 'BP-SCHEMA-02',
      path: unknownTopKeys.join(','),
      category: 'passportGovernance',
      accessTier: 'authorities',
      severity: 'error',
      message: formatDiagnosticMessage(
        'BP-SCHEMA-02',
        `Unrecognized top-level passport section(s): ${unknownTopKeys.join(', ')}`,
        `Only the 8 BatteryPass v2.0 categories (${PASSPORT_CATEGORY_IDS.join(', ')})`,
        `Remove unexpected top-level key(s): ${unknownTopKeys.join(', ')}`,
      ),
    });
  }

  // Validate each of the 8 categories independently so partial passports report full field-level diagnostics
  for (const categoryId of PASSPORT_CATEGORY_IDS) {
    const rawSection = input[categoryId];
    const sectionFields = getFieldsByCategory(categoryId);

    if (!isPlainRecord(rawSection)) {
      if (rawSection !== undefined) {
        collector.add(
          {
            fieldId: sectionFields[0]?.id ?? 'BP-SCHEMA-03',
            path: categoryId,
            category: categoryId,
            accessTier: 'authorities',
            severity: 'error',
            message: formatDiagnosticMessage(
              sectionFields[0]?.id ?? 'BP-SCHEMA-03',
              `Category "${categoryId}" is malformed (expected object, received ${Array.isArray(rawSection) ? 'array' : typeof rawSection})`,
              `Object matching ${categoryId} BatteryPass v2.0 schema`,
              `Replace ${categoryId} with a valid key-value object`,
            ),
          },
          `${categoryId}::container-malformed`,
        );
      }

      for (const field of sectionFields) {
        if (field.mandatory) {
          const hint = getDefaultHint(field);
          collector.add(
            {
              fieldId: field.id,
              path: field.path,
              category: field.category,
              accessTier: field.accessTier,
              severity: 'error',
              message: formatDiagnosticMessage(
                field.id,
                `Missing mandatory attribute "${field.label}" (${field.path})`,
                hint.expected,
                hint.fix,
              ),
            },
            `${field.id}::missing`,
          );
        }
      }
      continue;
    }

    const parsed = CATEGORY_SCHEMAS[categoryId].safeParse(rawSection);
    if (!parsed.success) {
      for (const zodIssue of parsed.error.issues) {
        const meta = mapZodIssueToFieldMeta(categoryId, zodIssue);
        if (!meta) {
          continue;
        }
        const detail = describeZodIssue(categoryId, zodIssue, meta, rawSection);
        const issuePath = zodIssue.path.length > 0 ? `${categoryId}.${zodIssue.path.map(String).join('.')}` : meta.path;
        collector.add(
          {
            fieldId: meta.id,
            path: issuePath,
            category: meta.category,
            accessTier: meta.accessTier,
            severity: 'error',
            message: formatDiagnosticMessage(meta.id, detail.whatFailed, detail.expected, detail.fix),
          },
          `${meta.id}::${detail.ruleKey}`,
        );
      }
    }
  }

  // Run cross-field and physical/regulatory domain checks independently of Zod early-exit
  runDomainRuleChecks(input, collector);

  // Compute completion metrics across all 92 attributes, 8 categories, and 3 Annex XIII tiers
  const completedFieldIds = new Set<string>();
  for (const field of BATTERY_PASS_FIELDS) {
    if (isFieldPresent(input, field.path) && !collector.erroredFieldIds.has(field.id)) {
      completedFieldIds.add(field.id);
    }
  }

  const categoryBreakdown = {} as CategoryBreakdownMap;
  for (const catMeta of PASSPORT_CATEGORIES) {
    const fields = getFieldsByCategory(catMeta.id);
    const mandatoryFields = fields.filter((f) => f.mandatory);
    const completed = fields.filter((f) => completedFieldIds.has(f.id)).length;
    const mandatoryCompleted = mandatoryFields.filter((f) => completedFieldIds.has(f.id)).length;
    const catIssues = collector.issues.filter((i) => i.category === catMeta.id);
    categoryBreakdown[catMeta.id] = {
      category: catMeta.id,
      title: catMeta.title,
      completed,
      total: fields.length,
      mandatoryCompleted,
      mandatoryTotal: mandatoryFields.length,
      errorCount: catIssues.filter((i) => i.severity === 'error').length,
      warningCount: catIssues.filter((i) => i.severity === 'warning').length,
      completenessPercent:
        mandatoryFields.length === 0 ? 100 : roundOneDecimal((mandatoryCompleted / mandatoryFields.length) * 100),
    };
  }

  const tierSummary = {} as TierSummaryMap;
  for (const tier of ACCESS_TIERS) {
    const fields = getFieldsByAccessTier(tier);
    const mandatoryFields = fields.filter((f) => f.mandatory);
    const completed = fields.filter((f) => completedFieldIds.has(f.id)).length;
    const mandatoryCompleted = mandatoryFields.filter((f) => completedFieldIds.has(f.id)).length;
    const tierIssues = collector.issues.filter((i) => i.accessTier === tier);
    const errorCount = tierIssues.filter((i) => i.severity === 'error').length;
    tierSummary[tier] = {
      tier,
      completed,
      total: fields.length,
      mandatoryCompleted,
      mandatoryTotal: mandatoryFields.length,
      errorCount,
      warningCount: tierIssues.filter((i) => i.severity === 'warning').length,
      compliant: errorCount === 0,
    };
  }

  const mandatoryCompleted = BATTERY_PASS_FIELDS.filter(
    (f) => f.mandatory && completedFieldIds.has(f.id),
  ).length;
  const totalErrors = collector.issues.filter((i) => i.severity === 'error').length;

  return {
    isValid: totalErrors === 0,
    mandatoryCompleted,
    mandatoryTotal: MANDATORY_GUIDANCE_V2_COUNT,
    completenessPercent: roundOneDecimal((mandatoryCompleted / MANDATORY_GUIDANCE_V2_COUNT) * 100),
    totalCompleted: completedFieldIds.size,
    totalAttributes: BATTERY_PASS_FIELDS.length,
    categoryBreakdown,
    tierSummary,
    issues: collector.issues,
  };
}

const TIER_RANK: Record<AccessTier, number> = {
  public: 0,
  legitimate_interest: 1,
  authorities: 2,
};

/**
 * Projects a BatteryPassport to the attributes visible for a given Annex XIII access tier.
 * Visibility is cumulative per Regulation (EU) 2023/1542 Annex XIII:
 * public < legitimate_interest < authorities.
 */
export function projectPassportByAccessTier(
  passport: BatteryPassport,
  viewerTier: AccessTier,
): TierProjectionResult {
  const viewerRank = TIER_RANK[viewerTier];
  const data: Partial<Record<PassportCategoryId, Record<string, unknown>>> = {};
  const redactedFieldIds: string[] = [];
  let visibleFieldCount = 0;

  for (const field of BATTERY_PASS_FIELDS) {
    const [, leafKey] = field.path.split('.') as [PassportCategoryId, string];
    const section = passport[field.category] as unknown as Record<string, unknown>;
    const fieldRank = TIER_RANK[field.accessTier];

    if (fieldRank <= viewerRank) {
      if (!data[field.category]) {
        data[field.category] = {};
      }
      if (leafKey in section && section[leafKey] !== undefined) {
        data[field.category]![leafKey] = structuredClone(section[leafKey]);
      }
      visibleFieldCount += 1;
    } else {
      redactedFieldIds.push(field.id);
    }
  }

  return {
    viewerTier,
    visibleFieldCount,
    redactedFieldCount: redactedFieldIds.length,
    redactedFieldIds,
    data,
  };
}
