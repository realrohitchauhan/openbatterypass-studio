import { z } from 'zod';

/**
 * Annex XIII data access tiers defined by Regulation (EU) 2023/1542, Article 77(2) and Annex XIII.
 */
export const ACCESS_TIERS = ['public', 'legitimate_interest', 'authorities'] as const;
export const AccessTierSchema = z.enum(ACCESS_TIERS);
export type AccessTier = z.infer<typeof AccessTierSchema>;

/**
 * In-scope battery categories subject to the 18 February 2027 digital battery passport mandate.
 */
export const BATTERY_CATEGORIES = ['EV', 'LMT', 'INDUSTRIAL_GT_2KWH'] as const;
export const BatteryCategorySchema = z.enum(BATTERY_CATEGORIES);
export type BatteryCategory = z.infer<typeof BatteryCategorySchema>;

/**
 * Operational lifecycle status under Annex XIII Part 4.
 */
export const BATTERY_STATUSES = ['original', 'repurposed', 'remanufactured', 'reused', 'waste'] as const;
export const BatteryStatusSchema = z.enum(BATTERY_STATUSES);
export type BatteryStatus = z.infer<typeof BatteryStatusSchema>;

/**
 * EU Battery Regulation Article 7 carbon footprint performance classes.
 */
export const CARBON_FOOTPRINT_CLASSES = ['A', 'B', 'C', 'D', 'E'] as const;
export const CarbonFootprintClassSchema = z.enum(CARBON_FOOTPRINT_CLASSES);
export type CarbonFootprintClass = z.infer<typeof CarbonFootprintClassSchema>;

/**
 * Heavy-metal label symbols required above Annex VI thresholds (Cd > 0.002%, Pb > 0.004%).
 */
export const CADMIUM_LEAD_SYMBOLS = ['none', 'Cd', 'Pb', 'Cd_Pb'] as const;
export const CadmiumLeadSymbolSchema = z.enum(CADMIUM_LEAD_SYMBOLS);
export type CadmiumLeadSymbol = z.infer<typeof CadmiumLeadSymbolSchema>;

/**
 * Supply-chain due diligence verification status under Chapter VII / Article 48-52.
 */
export const DUE_DILIGENCE_STATUSES = ['verified', 'pending_audit', 'exempt_below_threshold'] as const;
export const DueDiligenceVerificationStatusSchema = z.enum(DUE_DILIGENCE_STATUSES);
export type DueDiligenceVerificationStatus = z.infer<typeof DueDiligenceVerificationStatusSchema>;

/**
 * Physical data carrier formats permitted by Article 13 and EN 18216.
 */
export const DATA_CARRIER_TYPES = ['qr_code', 'data_matrix'] as const;
export const DataCarrierTypeSchema = z.enum(DATA_CARRIER_TYPES);
export type DataCarrierType = z.infer<typeof DataCarrierTypeSchema>;

/**
 * Standardized cell chemistry identifiers.
 */
export const BATTERY_CHEMISTRIES = [
  'NMC811',
  'NMC622',
  'NMC532',
  'NMC111',
  'NCA',
  'LFP',
  'LMFP',
  'LTO',
  'Na-ion',
] as const;
export const BatteryChemistrySchema = z.enum(BATTERY_CHEMISTRIES);
export type BatteryChemistry = z.infer<typeof BatteryChemistrySchema>;

/**
 * Eight attribute clusters defined by the BatteryPass-Ready Data Model v2.0.
 */
export const PASSPORT_CATEGORY_IDS = [
  'generalProductInfo',
  'labelsCertifications',
  'carbonFootprint',
  'supplyChainDueDiligence',
  'materialComposition',
  'circularityRecycledContent',
  'performanceDurability',
  'passportGovernance',
] as const;
export const PassportCategoryIdSchema = z.enum(PASSPORT_CATEGORY_IDS);
export type PassportCategoryId = z.infer<typeof PassportCategoryIdSchema>;

const nonEmptyText = (max = 256) => z.string().trim().min(1).max(max);

const httpUrlSchema = z
  .url()
  .refine((value) => value.startsWith('https://') || value.startsWith('http://'), {
    message: 'URL must use the https:// or http:// scheme',
  });

const passportIdentifierSchema = z
  .string()
  .trim()
  .min(8)
  .max(300)
  .refine((value) => value.startsWith('https://') || value.startsWith('urn:'), {
    message: 'Passport identifier must be an https:// URI or urn: identifier',
  });

const gs1DigitalLinkUriSchema = httpUrlSchema.refine(
  (value) => /^https?:\/\/[^/]+\/(?:.*\/)?01\/\d{8,14}(?:[/?].*)?$/.test(value),
  {
    message: 'GS1 Digital Link URI must include a valid AI (01) GTIN path segment (/01/<8-14 digits>)',
  },
);

const isoCountryCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{2}$/, 'Must be an uppercase ISO 3166-1 alpha-2 country code (e.g. DE, CN, KR)');

const isoDateSchema = z.iso.date();
const isoDateTimeSchema = z.iso.datetime({ offset: true });

const contactPointSchema = z
  .string()
  .trim()
  .min(3)
  .max(256)
  .refine((value) => z.email().safeParse(value).success || httpUrlSchema.safeParse(value).success, {
    message: 'Contact point must be a valid email address or http(s) URL',
  });

const percentageSchema = z.number().finite().min(0).max(100);
const positiveNumberSchema = z.number().finite().positive();
const nonNegativeNumberSchema = z.number().finite().min(0);

export function isValidCasNumber(cas: string): boolean {
  const match = /^(\d{2,7})-(\d{2})-(\d)$/.exec(cas.trim());
  if (!match) {
    return false;
  }
  const digits = `${match[1]!}${match[2]!}`;
  const expectedCheck = Number(match[3]!);
  let weightedSum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    const digit = Number(digits[digits.length - 1 - i]!);
    weightedSum += digit * (i + 1);
  }
  return weightedSum % 10 === expectedCheck;
}

export interface HazardousSubstanceDeclaration {
  substanceName: string;
  casNumber: string;
  concentrationPct: number;
  hazardClass: string;
}

export const HazardousSubstanceSchema: z.ZodType<HazardousSubstanceDeclaration> = z.strictObject({
  substanceName: nonEmptyText(160),
  casNumber: z
    .string()
    .trim()
    .regex(/^\d{2,7}-\d{2}-\d$/, 'Must be a valid CAS Registry Number (e.g. 7440-48-4)')
    .refine(isValidCasNumber, 'CAS Registry Number failed Modulo-10 check-digit verification'),
  concentrationPct: z.number().finite().gt(0).max(100),
  hazardClass: nonEmptyText(120),
});

export interface OperatingTemperatureRange {
  minC: number;
  maxC: number;
}

export const OperatingTemperatureRangeSchema: z.ZodType<OperatingTemperatureRange> = z
  .strictObject({
    minC: z.number().finite().min(-60).max(80),
    maxC: z.number().finite().min(-40).max(120),
  })
  .refine((range) => range.minC < range.maxC, {
    message: 'Operating minimum temperature must be strictly lower than maximum temperature',
    path: ['minC'],
  });

export interface GeneralProductInfo {
  batteryUniqueIdentifier: string;
  passportIdentifier: string;
  batteryCategory: BatteryCategory;
  batteryModelName: string;
  serialOrBatchNumber: string;
  manufacturerName: string;
  manufacturerAddress: string;
  manufacturerContact: string;
  economicOperatorId: string;
  manufacturingPlantName: string;
  manufacturingCountryCode: string;
  manufacturingDate: string;
  batteryWeightKg: number;
  batteryStatus: BatteryStatus;
  puttingIntoServiceDate?: string;
  warrantyPeriodMonths?: number;
}

export const GeneralProductInfoSchema: z.ZodType<GeneralProductInfo> = z.strictObject({
  batteryUniqueIdentifier: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._:/-]{6,128}$/, 'Must be a 6-128 character ISO/IEC 15459 or GS1 battery identifier'),
  passportIdentifier: passportIdentifierSchema,
  batteryCategory: BatteryCategorySchema,
  batteryModelName: nonEmptyText(160),
  serialOrBatchNumber: nonEmptyText(100),
  manufacturerName: nonEmptyText(180),
  manufacturerAddress: nonEmptyText(300),
  manufacturerContact: contactPointSchema,
  economicOperatorId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{6,40}$/, 'Must be an alphanumeric EORI, GLN, or national operator ID (6-40 chars)'),
  manufacturingPlantName: nonEmptyText(160),
  manufacturingCountryCode: isoCountryCodeSchema,
  manufacturingDate: isoDateSchema,
  batteryWeightKg: positiveNumberSchema,
  batteryStatus: BatteryStatusSchema,
  puttingIntoServiceDate: isoDateSchema.optional(),
  warrantyPeriodMonths: z.number().int().positive().max(360).optional(),
});

export interface LabelsCertifications {
  separateCollectionSymbol: boolean;
  cadmiumLeadSymbol: CadmiumLeadSymbol;
  ceMarkingPresent: boolean;
  euDeclarationOfConformityUrl: string;
  euDeclarationOfConformityId: string;
  extinguishingAgent: string;
  testReportsSummaryUrl: string;
  unTransportClassification?: string;
  notifiedBodyId?: string;
}

export const LabelsCertificationsSchema: z.ZodType<LabelsCertifications> = z.strictObject({
  separateCollectionSymbol: z.boolean(),
  cadmiumLeadSymbol: CadmiumLeadSymbolSchema,
  ceMarkingPresent: z.boolean(),
  euDeclarationOfConformityUrl: httpUrlSchema,
  euDeclarationOfConformityId: nonEmptyText(120),
  extinguishingAgent: nonEmptyText(160),
  testReportsSummaryUrl: httpUrlSchema,
  unTransportClassification: z
    .string()
    .trim()
    .regex(/^UN\s?\d{4}$/, 'Must be a UN transport number such as UN 3480 or UN 3171')
    .optional(),
  notifiedBodyId: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'EU Notified Body identifier must be 4 digits (NANDO)')
    .optional(),
});

export interface CarbonFootprint {
  carbonFootprintPerKwhKgCo2e: number;
  absoluteCarbonFootprintKgCo2e: number;
  rawMaterialStageSharePct: number;
  manufacturingStageSharePct: number;
  distributionStageSharePct: number;
  endOfLifeStageSharePct: number;
  carbonFootprintPerformanceClass: CarbonFootprintClass;
  carbonFootprintStudyUrl: string;
  calculationMethodologyReference: string;
  verificationBodyName?: string;
  verificationDate?: string;
}

export const CarbonFootprintSchema: z.ZodType<CarbonFootprint> = z
  .strictObject({
    carbonFootprintPerKwhKgCo2e: positiveNumberSchema,
    absoluteCarbonFootprintKgCo2e: positiveNumberSchema,
    rawMaterialStageSharePct: percentageSchema,
    manufacturingStageSharePct: percentageSchema,
    distributionStageSharePct: percentageSchema,
    endOfLifeStageSharePct: percentageSchema,
    carbonFootprintPerformanceClass: CarbonFootprintClassSchema,
    carbonFootprintStudyUrl: httpUrlSchema,
    calculationMethodologyReference: nonEmptyText(200),
    verificationBodyName: nonEmptyText(160).optional(),
    verificationDate: isoDateSchema.optional(),
  })
  .superRefine((cfp, ctx) => {
    const stageSum =
      cfp.rawMaterialStageSharePct +
      cfp.manufacturingStageSharePct +
      cfp.distributionStageSharePct +
      cfp.endOfLifeStageSharePct;

    if (stageSum < 99.5 || stageSum > 100.5) {
      ctx.addIssue({
        code: 'custom',
        path: ['rawMaterialStageSharePct'],
        message: `Lifecycle carbon footprint stage shares must sum to 100% (+/-0.5%), got ${stageSum.toFixed(2)}%`,
      });
    }
  });

export interface SupplyChainDueDiligence {
  dueDiligenceReportUrl: string;
  dueDiligencePolicyAdopted: boolean;
  thirdPartyVerificationStatus: DueDiligenceVerificationStatus;
  notifiedBodyDueDiligenceCertId: string;
  cobaltOriginCountries: string[];
  lithiumOriginCountries: string[];
  nickelOriginCountries?: string[];
  naturalGraphiteOriginCountries?: string[];
  esgAuditSchemeName?: string;
}

export const SupplyChainDueDiligenceSchema: z.ZodType<SupplyChainDueDiligence> = z.strictObject({
  dueDiligenceReportUrl: httpUrlSchema,
  dueDiligencePolicyAdopted: z.boolean(),
  thirdPartyVerificationStatus: DueDiligenceVerificationStatusSchema,
  notifiedBodyDueDiligenceCertId: nonEmptyText(120),
  cobaltOriginCountries: z.array(isoCountryCodeSchema),
  lithiumOriginCountries: z.array(isoCountryCodeSchema),
  nickelOriginCountries: z.array(isoCountryCodeSchema).optional(),
  naturalGraphiteOriginCountries: z.array(isoCountryCodeSchema).optional(),
  esgAuditSchemeName: nonEmptyText(160).optional(),
});

export interface MaterialComposition {
  batteryChemistry: BatteryChemistry;
  cathodeActiveMaterial: string;
  anodeActiveMaterial: string;
  electrolyteComposition: string;
  criticalRawMaterialsPresent: string[];
  hazardousSubstancesDeclared: HazardousSubstanceDeclaration[];
  cobaltMassKg: number;
  lithiumMassKg: number;
  nickelMassKg: number;
  leadMassKg?: number;
  naturalGraphiteMassKg?: number;
  electrolyteMassKg?: number;
}

export const MaterialCompositionSchema: z.ZodType<MaterialComposition> = z.strictObject({
  batteryChemistry: BatteryChemistrySchema,
  cathodeActiveMaterial: nonEmptyText(160),
  anodeActiveMaterial: nonEmptyText(160),
  electrolyteComposition: nonEmptyText(200),
  criticalRawMaterialsPresent: z.array(nonEmptyText(80)).min(1),
  hazardousSubstancesDeclared: z.array(HazardousSubstanceSchema),
  cobaltMassKg: nonNegativeNumberSchema,
  lithiumMassKg: nonNegativeNumberSchema,
  nickelMassKg: nonNegativeNumberSchema,
  leadMassKg: nonNegativeNumberSchema.optional(),
  naturalGraphiteMassKg: nonNegativeNumberSchema.optional(),
  electrolyteMassKg: nonNegativeNumberSchema.optional(),
});

export interface CircularityRecycledContent {
  recycledCobaltSharePct: number;
  recycledLithiumSharePct: number;
  recycledNickelSharePct: number;
  recycledLeadSharePct: number;
  renewableContentSharePct: number;
  dismantlingManualUrl: string;
  explodedDiagramUrl: string;
  partNumbersForComponentsUrl: string;
  sparePartsContactSource: string;
  safetyInstructionsForHandlersUrl: string;
  wastePreventionAndEndOfLifeRoleUrl: string;
  separateCollectionInformation: string;
  preConsumerVsPostConsumerSplitDocUrl?: string;
  secondLifeSuitabilityNote?: string;
  recyclingEfficiencyTargetPct?: number;
}

export const CircularityRecycledContentSchema: z.ZodType<CircularityRecycledContent> = z.strictObject({
  recycledCobaltSharePct: percentageSchema,
  recycledLithiumSharePct: percentageSchema,
  recycledNickelSharePct: percentageSchema,
  recycledLeadSharePct: percentageSchema,
  renewableContentSharePct: percentageSchema,
  dismantlingManualUrl: httpUrlSchema,
  explodedDiagramUrl: httpUrlSchema,
  partNumbersForComponentsUrl: httpUrlSchema,
  sparePartsContactSource: nonEmptyText(256),
  safetyInstructionsForHandlersUrl: httpUrlSchema,
  wastePreventionAndEndOfLifeRoleUrl: httpUrlSchema,
  separateCollectionInformation: nonEmptyText(300),
  preConsumerVsPostConsumerSplitDocUrl: httpUrlSchema.optional(),
  secondLifeSuitabilityNote: nonEmptyText(300).optional(),
  recyclingEfficiencyTargetPct: percentageSchema.optional(),
});

export interface PerformanceDurability {
  ratedCapacityAh: number;
  ratedEnergyKwh: number;
  nominalVoltageV: number;
  minimumVoltageV: number;
  maximumVoltageV: number;
  originalPowerCapabilityW: number;
  expectedLifetimeCycles: number;
  expectedLifetimeYears: number;
  capacityFadeThresholdPct: number;
  roundTripEnergyEfficiencyPct: number;
  stateOfHealthPct: number;
  remainingCapacityAh?: number;
  internalResistanceMOhm?: number;
  temperatureRangeOperatingC?: OperatingTemperatureRange;
  fullChargeCyclesCompleted?: number;
  extremeTemperatureEventsCount?: number;
}

export const PerformanceDurabilitySchema: z.ZodType<PerformanceDurability> = z
  .strictObject({
    ratedCapacityAh: positiveNumberSchema,
    ratedEnergyKwh: positiveNumberSchema,
    nominalVoltageV: positiveNumberSchema,
    minimumVoltageV: positiveNumberSchema,
    maximumVoltageV: positiveNumberSchema,
    originalPowerCapabilityW: positiveNumberSchema,
    expectedLifetimeCycles: z.number().int().positive(),
    expectedLifetimeYears: positiveNumberSchema,
    capacityFadeThresholdPct: percentageSchema,
    roundTripEnergyEfficiencyPct: percentageSchema,
    stateOfHealthPct: percentageSchema,
    remainingCapacityAh: nonNegativeNumberSchema.optional(),
    internalResistanceMOhm: positiveNumberSchema.optional(),
    temperatureRangeOperatingC: OperatingTemperatureRangeSchema.optional(),
    fullChargeCyclesCompleted: z.number().int().min(0).optional(),
    extremeTemperatureEventsCount: z.number().int().min(0).optional(),
  })
  .superRefine((perf, ctx) => {
    if (perf.minimumVoltageV >= perf.nominalVoltageV) {
      ctx.addIssue({
        code: 'custom',
        path: ['minimumVoltageV'],
        message: 'Minimum cut-off voltage must be strictly lower than nominal voltage',
      });
    }
    if (perf.maximumVoltageV <= perf.nominalVoltageV) {
      ctx.addIssue({
        code: 'custom',
        path: ['maximumVoltageV'],
        message: 'Maximum charge voltage must be strictly higher than nominal voltage',
      });
    }
    if (
      perf.remainingCapacityAh !== undefined &&
      perf.remainingCapacityAh > perf.ratedCapacityAh * 1.1
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['remainingCapacityAh'],
        message: 'Remaining capacity cannot exceed 110% of rated capacity',
      });
    }
  });

export interface PassportGovernance {
  gs1DigitalLinkUri: string;
  dataCarrierType: DataCarrierType;
  passportSchemaVersion: '2.0.0';
  lastUpdatedAt?: string;
}

export const PassportGovernanceSchema: z.ZodType<PassportGovernance> = z.strictObject({
  gs1DigitalLinkUri: gs1DigitalLinkUriSchema,
  dataCarrierType: DataCarrierTypeSchema,
  passportSchemaVersion: z.literal('2.0.0'),
  lastUpdatedAt: isoDateTimeSchema.optional(),
});

/**
 * Complete BatteryPass-Ready v2.0 / EU Commission Guidance v2.0 Battery Passport payload.
 */
export interface BatteryPassport {
  generalProductInfo: GeneralProductInfo;
  labelsCertifications: LabelsCertifications;
  carbonFootprint: CarbonFootprint;
  supplyChainDueDiligence: SupplyChainDueDiligence;
  materialComposition: MaterialComposition;
  circularityRecycledContent: CircularityRecycledContent;
  performanceDurability: PerformanceDurability;
  passportGovernance: PassportGovernance;
}

export const BatteryPassportSchema: z.ZodType<BatteryPassport> = z
  .strictObject({
    generalProductInfo: GeneralProductInfoSchema,
    labelsCertifications: LabelsCertificationsSchema,
    carbonFootprint: CarbonFootprintSchema,
    supplyChainDueDiligence: SupplyChainDueDiligenceSchema,
    materialComposition: MaterialCompositionSchema,
    circularityRecycledContent: CircularityRecycledContentSchema,
    performanceDurability: PerformanceDurabilitySchema,
    passportGovernance: PassportGovernanceSchema,
  })
  .superRefine((passport, ctx) => {
    if (
      passport.generalProductInfo.batteryCategory === 'INDUSTRIAL_GT_2KWH' &&
      passport.performanceDurability.ratedEnergyKwh <= 2
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['performanceDurability', 'ratedEnergyKwh'],
        message: 'Industrial batteries in scope under Annex XIII must have ratedEnergyKwh > 2 kWh',
      });
    }
    if (
      passport.materialComposition.cobaltMassKg > 0 &&
      passport.supplyChainDueDiligence.cobaltOriginCountries.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['supplyChainDueDiligence', 'cobaltOriginCountries'],
        message: 'Cobalt origin countries must be declared when cobaltMassKg > 0',
      });
    }
    if (
      passport.materialComposition.lithiumMassKg > 0 &&
      passport.supplyChainDueDiligence.lithiumOriginCountries.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['supplyChainDueDiligence', 'lithiumOriginCountries'],
        message: 'Lithium origin countries must be declared when lithiumMassKg > 0',
      });
    }
  });

/**
 * Metadata descriptor tagging every BatteryPass v2.0 attribute with its Annex XIII access tier
 * and EU Commission Guidance v2.0 mandatory status.
 */
export interface PassportFieldMeta {
  readonly id: string;
  readonly path: string;
  readonly category: PassportCategoryId;
  readonly label: string;
  readonly accessTier: AccessTier;
  readonly mandatory: boolean;
  readonly legalBasis: string;
  readonly applicableCategories: readonly BatteryCategory[];
  readonly unit?: string;
}

export const PassportFieldMetaSchema: z.ZodType<PassportFieldMeta> = z.strictObject({
  id: z.string().regex(/^BP-(GEN|LBL|CFP|SCD|MAT|CIR|PRF|GOV)-\d{2}$/),
  path: z.string().min(3),
  category: PassportCategoryIdSchema,
  label: nonEmptyText(180),
  accessTier: AccessTierSchema,
  mandatory: z.boolean(),
  legalBasis: nonEmptyText(160),
  applicableCategories: z.array(BatteryCategorySchema).min(1),
  unit: nonEmptyText(32).optional(),
});

export interface PassportCategoryMeta {
  readonly id: PassportCategoryId;
  readonly order: number;
  readonly title: string;
  readonly description: string;
}

export const PASSPORT_CATEGORIES: readonly PassportCategoryMeta[] = [
  {
    id: 'generalProductInfo',
    order: 1,
    title: 'General Product & Manufacturer Information',
    description: 'Unique identifiers, battery category, manufacturer details, plant, mass, and lifecycle status.',
  },
  {
    id: 'labelsCertifications',
    order: 2,
    title: 'Labels, Symbols & Conformity Documentation',
    description: 'Separate collection, Cd/Pb symbols, CE marking, Declaration of Conformity, and safety test reports.',
  },
  {
    id: 'carbonFootprint',
    order: 3,
    title: 'Carbon Footprint & Performance Class',
    description: 'Absolute and per-kWh carbon footprint, lifecycle stage shares, performance class, and public study URI.',
  },
  {
    id: 'supplyChainDueDiligence',
    order: 4,
    title: 'Supply Chain Due Diligence & Responsible Sourcing',
    description: 'Article 52 due diligence report, third-party assurance, and critical raw material origin traceability.',
  },
  {
    id: 'materialComposition',
    order: 5,
    title: 'Battery Materials, Chemistry & Hazardous Substances',
    description: 'Chemistry, cathode/anode/electrolyte specifications, CRM mass breakdown, and hazardous disclosures.',
  },
  {
    id: 'circularityRecycledContent',
    order: 6,
    title: 'Circularity, Recycled Content & End-of-Life',
    description: 'Recycled Co/Li/Ni/Pb shares, dismantling manuals, exploded diagrams, spare parts, and waste guidance.',
  },
  {
    id: 'performanceDurability',
    order: 7,
    title: 'Performance, Durability & Dynamic State',
    description: 'Capacity, energy, voltage window, power capability, cycle/calendar lifetime, efficiency, and SoH.',
  },
  {
    id: 'passportGovernance',
    order: 8,
    title: 'Passport Interoperability & Governance Metadata',
    description: 'GS1 Digital Link carrier URI, data carrier format, schema version, and dynamic audit timestamp.',
  },
] as const;

const ALL_CATEGORIES: readonly BatteryCategory[] = BATTERY_CATEGORIES;

/**
 * Authoritative registry of all 92 BatteryPass-Ready v2.0 attributes across 8 categories,
 * explicitly mapping the 71 mandatory EU Commission Guidance v2.0 data points and Annex XIII tiers.
 */
export const BATTERY_PASS_FIELDS: readonly PassportFieldMeta[] = [
  // 1. General Product & Manufacturer Information (16 attributes: 14 mandatory, 2 optional)
  {
    id: 'BP-GEN-01',
    path: 'generalProductInfo.batteryUniqueIdentifier',
    category: 'generalProductInfo',
    label: 'Unique Battery Identifier',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 77(1), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-02',
    path: 'generalProductInfo.passportIdentifier',
    category: 'generalProductInfo',
    label: 'Battery Passport Identifier',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 77(3), EN 18216',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-03',
    path: 'generalProductInfo.batteryCategory',
    category: 'generalProductInfo',
    label: 'Battery Category',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(2), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-04',
    path: 'generalProductInfo.batteryModelName',
    category: 'generalProductInfo',
    label: 'Battery Model Designation',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(2), Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-05',
    path: 'generalProductInfo.serialOrBatchNumber',
    category: 'generalProductInfo',
    label: 'Batch or Serial Number',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 38(6), Annex VI Pt. A(2)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-06',
    path: 'generalProductInfo.manufacturerName',
    category: 'generalProductInfo',
    label: 'Manufacturer Legal Name / Trade Name',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(1), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-07',
    path: 'generalProductInfo.manufacturerAddress',
    category: 'generalProductInfo',
    label: 'Manufacturer Registered Postal Address',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(1), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-08',
    path: 'generalProductInfo.manufacturerContact',
    category: 'generalProductInfo',
    label: 'Manufacturer Electronic Contact Point',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 38(7), Annex VI Pt. A(1)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-09',
    path: 'generalProductInfo.economicOperatorId',
    category: 'generalProductInfo',
    label: 'Economic Operator Identifier (EORI / GLN)',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 77(4), Annex XIII Pt. 3',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-10',
    path: 'generalProductInfo.manufacturingPlantName',
    category: 'generalProductInfo',
    label: 'Manufacturing Place / Plant Location',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(3), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-11',
    path: 'generalProductInfo.manufacturingCountryCode',
    category: 'generalProductInfo',
    label: 'Manufacturing Country (ISO 3166-1 alpha-2)',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(3), Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-12',
    path: 'generalProductInfo.manufacturingDate',
    category: 'generalProductInfo',
    label: 'Manufacturing Date',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(4), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-13',
    path: 'generalProductInfo.batteryWeightKg',
    category: 'generalProductInfo',
    label: 'Total Battery Mass',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(5), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-GEN-14',
    path: 'generalProductInfo.batteryStatus',
    category: 'generalProductInfo',
    label: 'Battery Lifecycle Status',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 4(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-15',
    path: 'generalProductInfo.puttingIntoServiceDate',
    category: 'generalProductInfo',
    label: 'Date of Putting into Service',
    accessTier: 'public',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(4), BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GEN-16',
    path: 'generalProductInfo.warrantyPeriodMonths',
    category: 'generalProductInfo',
    label: 'Commercial Warranty Period',
    accessTier: 'public',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'months',
  },

  // 2. Labels, Symbols & Conformity Documentation (9 attributes: 7 mandatory, 2 optional)
  {
    id: 'BP-LBL-01',
    path: 'labelsCertifications.separateCollectionSymbol',
    category: 'labelsCertifications',
    label: 'Separate Collection Symbol (Crossed-Out Wheeled Bin)',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 13(3), Annex VI Pt. B, Annex XIII Pt. 1(g)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-02',
    path: 'labelsCertifications.cadmiumLeadSymbol',
    category: 'labelsCertifications',
    label: 'Heavy Metal Chemical Symbol (Cd / Pb)',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 13(4), Annex VI Pt. B, Annex XIII Pt. 1(g)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-03',
    path: 'labelsCertifications.ceMarkingPresent',
    category: 'labelsCertifications',
    label: 'CE Marking Conformity Attestation',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 19-20, Annex XIII Pt. 1(g)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-04',
    path: 'labelsCertifications.euDeclarationOfConformityUrl',
    category: 'labelsCertifications',
    label: 'EU Declaration of Conformity Public URI',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 18, Annex XIII Pt. 1(g)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-05',
    path: 'labelsCertifications.euDeclarationOfConformityId',
    category: 'labelsCertifications',
    label: 'EU Declaration of Conformity Reference ID',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 18, Annex XIII Pt. 3',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-06',
    path: 'labelsCertifications.extinguishingAgent',
    category: 'labelsCertifications',
    label: 'Recommended Extinguishing Agent',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(8), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-07',
    path: 'labelsCertifications.testReportsSummaryUrl',
    category: 'labelsCertifications',
    label: 'Compliance Test Reports Repository URI',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 3',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-08',
    path: 'labelsCertifications.unTransportClassification',
    category: 'labelsCertifications',
    label: 'UN Dangerous Goods Transport Classification',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0 / ADR / UN38.3',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-LBL-09',
    path: 'labelsCertifications.notifiedBodyId',
    category: 'labelsCertifications',
    label: 'Notified Body NANDO Identifier',
    accessTier: 'authorities',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Art. 20, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },

  // 3. Carbon Footprint & Performance Class (11 attributes: 9 mandatory, 2 optional)
  {
    id: 'BP-CFP-01',
    path: 'carbonFootprint.carbonFootprintPerKwhKgCo2e',
    category: 'carbonFootprint',
    label: 'Carbon Footprint per kWh of Total Energy',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(d), Annex II, Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kgCO2e/kWh',
  },
  {
    id: 'BP-CFP-02',
    path: 'carbonFootprint.absoluteCarbonFootprintKgCo2e',
    category: 'carbonFootprint',
    label: 'Total Absolute Battery Carbon Footprint',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kgCO2e',
  },
  {
    id: 'BP-CFP-03',
    path: 'carbonFootprint.rawMaterialStageSharePct',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Share: Raw Material Acquisition & Pre-processing',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(e)(i), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CFP-04',
    path: 'carbonFootprint.manufacturingStageSharePct',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Share: Main Product Production',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(e)(ii), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CFP-05',
    path: 'carbonFootprint.distributionStageSharePct',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Share: Distribution',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(e)(iii), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CFP-06',
    path: 'carbonFootprint.endOfLifeStageSharePct',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Share: End-of-Life & Recycling',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(e)(iv), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CFP-07',
    path: 'carbonFootprint.carbonFootprintPerformanceClass',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Performance Class',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(2), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CFP-08',
    path: 'carbonFootprint.carbonFootprintStudyUrl',
    category: 'carbonFootprint',
    label: 'Public Carbon Footprint Study & Verification URI',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 7(1)(g), Annex XIII Pt. 1(b)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CFP-09',
    path: 'carbonFootprint.calculationMethodologyReference',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Calculation Methodology Reference',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex II, Annex XIII Pt. 3, EN 18220',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CFP-10',
    path: 'carbonFootprint.verificationBodyName',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Verification Body',
    accessTier: 'authorities',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Art. 7, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CFP-11',
    path: 'carbonFootprint.verificationDate',
    category: 'carbonFootprint',
    label: 'Carbon Footprint Verification Date',
    accessTier: 'authorities',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
  },

  // 4. Supply Chain Due Diligence & Responsible Sourcing (9 attributes: 6 mandatory, 3 optional)
  {
    id: 'BP-SCD-01',
    path: 'supplyChainDueDiligence.dueDiligenceReportUrl',
    category: 'supplyChainDueDiligence',
    label: 'Supply Chain Due Diligence Report URI',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 52(3), Annex XIII Pt. 1(e)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-02',
    path: 'supplyChainDueDiligence.dueDiligencePolicyAdopted',
    category: 'supplyChainDueDiligence',
    label: 'OECD-Aligned Due Diligence Policy Adopted',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 48-49, Annex XIII Pt. 1(e)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-03',
    path: 'supplyChainDueDiligence.thirdPartyVerificationStatus',
    category: 'supplyChainDueDiligence',
    label: 'Third-Party Due Diligence Verification Status',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 51, Annex XIII Pt. 1(e)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-04',
    path: 'supplyChainDueDiligence.notifiedBodyDueDiligenceCertId',
    category: 'supplyChainDueDiligence',
    label: 'Due Diligence Assurance Certificate ID',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 51, Annex XIII Pt. 3',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-05',
    path: 'supplyChainDueDiligence.cobaltOriginCountries',
    category: 'supplyChainDueDiligence',
    label: 'Cobalt Extraction & Refining Origin Countries',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex X, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-06',
    path: 'supplyChainDueDiligence.lithiumOriginCountries',
    category: 'supplyChainDueDiligence',
    label: 'Lithium Extraction & Refining Origin Countries',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex X, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-07',
    path: 'supplyChainDueDiligence.nickelOriginCountries',
    category: 'supplyChainDueDiligence',
    label: 'Nickel Extraction & Refining Origin Countries',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex X, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-08',
    path: 'supplyChainDueDiligence.naturalGraphiteOriginCountries',
    category: 'supplyChainDueDiligence',
    label: 'Natural Graphite Origin Countries',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex X, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-SCD-09',
    path: 'supplyChainDueDiligence.esgAuditSchemeName',
    category: 'supplyChainDueDiligence',
    label: 'Recognized Due Diligence Audit Scheme',
    accessTier: 'public',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Art. 53, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },

  // 5. Battery Materials, Chemistry & Hazardous Substances (12 attributes: 9 mandatory, 3 optional)
  {
    id: 'BP-MAT-01',
    path: 'materialComposition.batteryChemistry',
    category: 'materialComposition',
    label: 'Battery Cell Chemistry',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(6), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-02',
    path: 'materialComposition.cathodeActiveMaterial',
    category: 'materialComposition',
    label: 'Cathode Active Material Formulation',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, EN 18218',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-03',
    path: 'materialComposition.anodeActiveMaterial',
    category: 'materialComposition',
    label: 'Anode Active Material Formulation',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, EN 18218',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-04',
    path: 'materialComposition.electrolyteComposition',
    category: 'materialComposition',
    label: 'Electrolyte Composition',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-05',
    path: 'materialComposition.criticalRawMaterialsPresent',
    category: 'materialComposition',
    label: 'Critical Raw Materials Present',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(9), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-06',
    path: 'materialComposition.hazardousSubstancesDeclared',
    category: 'materialComposition',
    label: 'Hazardous Substances Declaration (>0.1% w/w)',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(7), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-MAT-07',
    path: 'materialComposition.cobaltMassKg',
    category: 'materialComposition',
    label: 'Cobalt Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-MAT-08',
    path: 'materialComposition.lithiumMassKg',
    category: 'materialComposition',
    label: 'Lithium Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-MAT-09',
    path: 'materialComposition.nickelMassKg',
    category: 'materialComposition',
    label: 'Nickel Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-MAT-10',
    path: 'materialComposition.leadMassKg',
    category: 'materialComposition',
    label: 'Lead Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-MAT-11',
    path: 'materialComposition.naturalGraphiteMassKg',
    category: 'materialComposition',
    label: 'Natural Graphite Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },
  {
    id: 'BP-MAT-12',
    path: 'materialComposition.electrolyteMassKg',
    category: 'materialComposition',
    label: 'Electrolyte Mass in Battery',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kg',
  },

  // 6. Circularity, Recycled Content & End-of-Life (15 attributes: 12 mandatory, 3 optional)
  {
    id: 'BP-CIR-01',
    path: 'circularityRecycledContent.recycledCobaltSharePct',
    category: 'circularityRecycledContent',
    label: 'Recycled Cobalt Share',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 8(1), Annex XIII Pt. 1(c)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CIR-02',
    path: 'circularityRecycledContent.recycledLithiumSharePct',
    category: 'circularityRecycledContent',
    label: 'Recycled Lithium Share',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 8(1), Annex XIII Pt. 1(c)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CIR-03',
    path: 'circularityRecycledContent.recycledNickelSharePct',
    category: 'circularityRecycledContent',
    label: 'Recycled Nickel Share',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 8(1), Annex XIII Pt. 1(c)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CIR-04',
    path: 'circularityRecycledContent.recycledLeadSharePct',
    category: 'circularityRecycledContent',
    label: 'Recycled Lead Share',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 8(1), Annex XIII Pt. 1(c)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CIR-05',
    path: 'circularityRecycledContent.renewableContentSharePct',
    category: 'circularityRecycledContent',
    label: 'Share of Renewable Content',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 1(d)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-CIR-06',
    path: 'circularityRecycledContent.dismantlingManualUrl',
    category: 'circularityRecycledContent',
    label: 'Battery Dismantling & Removal Instructions URI',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-07',
    path: 'circularityRecycledContent.explodedDiagramUrl',
    category: 'circularityRecycledContent',
    label: 'Exploded Battery Pack Architecture Diagram URI',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2(a)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-08',
    path: 'circularityRecycledContent.partNumbersForComponentsUrl',
    category: 'circularityRecycledContent',
    label: 'Component & Spare Parts Number Catalogue URI',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2(b)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-09',
    path: 'circularityRecycledContent.sparePartsContactSource',
    category: 'circularityRecycledContent',
    label: 'Spare Parts Ordering Contact & Sources',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2(b)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-10',
    path: 'circularityRecycledContent.safetyInstructionsForHandlersUrl',
    category: 'circularityRecycledContent',
    label: 'Safety Measures for Disassembly & Recycling Handlers URI',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 2(c)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-11',
    path: 'circularityRecycledContent.wastePreventionAndEndOfLifeRoleUrl',
    category: 'circularityRecycledContent',
    label: 'End-User Waste Prevention & Collection Role URI',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 74(1), Annex XIII Pt. 1(f)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-12',
    path: 'circularityRecycledContent.separateCollectionInformation',
    category: 'circularityRecycledContent',
    label: 'Separate Collection & Take-Back Guidance',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 74(1), Annex XIII Pt. 1(f)',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-13',
    path: 'circularityRecycledContent.preConsumerVsPostConsumerSplitDocUrl',
    category: 'circularityRecycledContent',
    label: 'Pre-Consumer vs. Post-Consumer Recycled Share Evidence URI',
    accessTier: 'authorities',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Art. 8(2), BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-14',
    path: 'circularityRecycledContent.secondLifeSuitabilityNote',
    category: 'circularityRecycledContent',
    label: 'Remanufacturing & Second-Life Suitability Note',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0, EN 18221',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-CIR-15',
    path: 'circularityRecycledContent.recyclingEfficiencyTargetPct',
    category: 'circularityRecycledContent',
    label: 'Applicable Recycling Efficiency Target',
    accessTier: 'public',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex XII, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },

  // 7. Performance, Durability & Dynamic State (16 attributes: 11 mandatory, 5 optional)
  {
    id: 'BP-PRF-01',
    path: 'performanceDurability.ratedCapacityAh',
    category: 'performanceDurability',
    label: 'Rated Capacity',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV, Annex VI Pt. A(5), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'Ah',
  },
  {
    id: 'BP-PRF-02',
    path: 'performanceDurability.ratedEnergyKwh',
    category: 'performanceDurability',
    label: 'Rated Energy Capacity',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 10, Annex IV, Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'kWh',
  },
  {
    id: 'BP-PRF-03',
    path: 'performanceDurability.nominalVoltageV',
    category: 'performanceDurability',
    label: 'Nominal Voltage',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex VI Pt. A(5), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'V',
  },
  {
    id: 'BP-PRF-04',
    path: 'performanceDurability.minimumVoltageV',
    category: 'performanceDurability',
    label: 'Minimum Cut-Off Voltage',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 1(a), Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'V',
  },
  {
    id: 'BP-PRF-05',
    path: 'performanceDurability.maximumVoltageV',
    category: 'performanceDurability',
    label: 'Maximum Charge Voltage',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 1(a), Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'V',
  },
  {
    id: 'BP-PRF-06',
    path: 'performanceDurability.originalPowerCapabilityW',
    category: 'performanceDurability',
    label: 'Original Power Capability',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV Pt. A(2), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'W',
  },
  {
    id: 'BP-PRF-07',
    path: 'performanceDurability.expectedLifetimeCycles',
    category: 'performanceDurability',
    label: 'Expected Battery Cycle Lifetime',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV Pt. A(4), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'cycles',
  },
  {
    id: 'BP-PRF-08',
    path: 'performanceDurability.expectedLifetimeYears',
    category: 'performanceDurability',
    label: 'Expected Calendar Lifetime',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV Pt. A(4), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'years',
  },
  {
    id: 'BP-PRF-09',
    path: 'performanceDurability.capacityFadeThresholdPct',
    category: 'performanceDurability',
    label: 'Capacity Threshold for Exhaustion',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV, Guidance v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-PRF-10',
    path: 'performanceDurability.roundTripEnergyEfficiencyPct',
    category: 'performanceDurability',
    label: 'Initial Round-Trip Energy Efficiency',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Annex IV Pt. A(3), Annex XIII Pt. 1(a)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-PRF-11',
    path: 'performanceDurability.stateOfHealthPct',
    category: 'performanceDurability',
    label: 'Current State of Health (SoH)',
    accessTier: 'legitimate_interest',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 14, Annex XIII Pt. 4(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: '%',
  },
  {
    id: 'BP-PRF-12',
    path: 'performanceDurability.remainingCapacityAh',
    category: 'performanceDurability',
    label: 'Remaining Usable Capacity',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex VII, Annex XIII Pt. 4(b)',
    applicableCategories: ['EV', 'INDUSTRIAL_GT_2KWH', 'LMT'],
    unit: 'Ah',
  },
  {
    id: 'BP-PRF-13',
    path: 'performanceDurability.internalResistanceMOhm',
    category: 'performanceDurability',
    label: 'Internal Cell/Pack Resistance',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex IV, Annex XIII Pt. 4(b)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'mOhm',
  },
  {
    id: 'BP-PRF-14',
    path: 'performanceDurability.temperatureRangeOperatingC',
    category: 'performanceDurability',
    label: 'Permitted Operating Temperature Window',
    accessTier: 'public',
    mandatory: false,
    legalBasis: 'BatteryPass Data Model v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'degC',
  },
  {
    id: 'BP-PRF-15',
    path: 'performanceDurability.fullChargeCyclesCompleted',
    category: 'performanceDurability',
    label: 'Cumulative Full Charge Cycles Completed',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex VII, Annex XIII Pt. 4(c)',
    applicableCategories: ALL_CATEGORIES,
    unit: 'cycles',
  },
  {
    id: 'BP-PRF-16',
    path: 'performanceDurability.extremeTemperatureEventsCount',
    category: 'performanceDurability',
    label: 'Extreme Temperature & Deep-Discharge Events Count',
    accessTier: 'legitimate_interest',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Annex XIII Pt. 4(c), BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
    unit: 'events',
  },

  // 8. Passport Interoperability & Governance Metadata (4 attributes: 3 mandatory, 1 optional)
  {
    id: 'BP-GOV-01',
    path: 'passportGovernance.gs1DigitalLinkUri',
    category: 'passportGovernance',
    label: 'GS1 Digital Link Data Carrier URI',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 13(6), Art. 77(3), EN 18216',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GOV-02',
    path: 'passportGovernance.dataCarrierType',
    category: 'passportGovernance',
    label: 'Physical Data Carrier Format',
    accessTier: 'public',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 13(6), EN 18216',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GOV-03',
    path: 'passportGovernance.passportSchemaVersion',
    category: 'passportGovernance',
    label: 'BatteryPass Data Model Schema Version',
    accessTier: 'authorities',
    mandatory: true,
    legalBasis: 'EU 2023/1542 Art. 78, BatteryPass v2.0',
    applicableCategories: ALL_CATEGORIES,
  },
  {
    id: 'BP-GOV-04',
    path: 'passportGovernance.lastUpdatedAt',
    category: 'passportGovernance',
    label: 'Last Dynamic Record Update Timestamp',
    accessTier: 'authorities',
    mandatory: false,
    legalBasis: 'EU 2023/1542 Art. 78(e), EN 18217',
    applicableCategories: ALL_CATEGORIES,
  },
] as const;

export const MANDATORY_GUIDANCE_V2_COUNT = BATTERY_PASS_FIELDS.filter((f) => f.mandatory).length;
export const BATTERY_PASS_V2_ATTRIBUTE_COUNT = BATTERY_PASS_FIELDS.length;

export function getFieldMetaByPath(path: string): PassportFieldMeta | undefined {
  return BATTERY_PASS_FIELDS.find((field) => field.path === path);
}

export function getFieldMetaById(id: string): PassportFieldMeta | undefined {
  return BATTERY_PASS_FIELDS.find((field) => field.id === id);
}

export function getFieldsByCategory(category: PassportCategoryId): readonly PassportFieldMeta[] {
  return BATTERY_PASS_FIELDS.filter((field) => field.category === category);
}

export function getFieldsByAccessTier(tier: AccessTier): readonly PassportFieldMeta[] {
  return BATTERY_PASS_FIELDS.filter((field) => field.accessTier === tier);
}

export function getMandatoryFields(): readonly PassportFieldMeta[] {
  return BATTERY_PASS_FIELDS.filter((field) => field.mandatory);
}
