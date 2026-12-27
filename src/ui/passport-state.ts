import {
  PASSPORT_CATEGORY_IDS,
  type BatteryPassport,
  type HazardousSubstanceDeclaration,
  type OperatingTemperatureRange,
  type PassportCategoryId,
} from '@/core/types.ts';

export type PassportDraft = Record<PassportCategoryId, Record<string, unknown>>;

export function createBlankPassportDraft(): PassportDraft {
  return {
    generalProductInfo: {
      batteryCategory: 'EV',
      batteryStatus: 'original',
    },
    labelsCertifications: {
      separateCollectionSymbol: false,
      cadmiumLeadSymbol: 'none',
      ceMarkingPresent: false,
    },
    carbonFootprint: {
      carbonFootprintPerformanceClass: 'B',
    },
    supplyChainDueDiligence: {
      dueDiligencePolicyAdopted: false,
      thirdPartyVerificationStatus: 'pending_audit',
      cobaltOriginCountries: [],
      lithiumOriginCountries: [],
    },
    materialComposition: {
      batteryChemistry: 'NMC811',
      criticalRawMaterialsPresent: [],
      hazardousSubstancesDeclared: [],
    },
    circularityRecycledContent: {},
    performanceDurability: {},
    passportGovernance: {
      dataCarrierType: 'qr_code',
      passportSchemaVersion: '2.0.0',
    },
  };
}

export function clonePassportAsDraft(passport: BatteryPassport): PassportDraft {
  return structuredClone(passport) as unknown as PassportDraft;
}

export function getDraftFieldValue(draft: PassportDraft | null, dotPath: string): unknown {
  if (!draft) {
    return undefined;
  }
  const [catKey, leafKey] = dotPath.split('.') as [PassportCategoryId, string];
  const section = draft[catKey];
  if (!section || typeof section !== 'object') {
    return undefined;
  }
  return section[leafKey];
}

export function setDraftFieldValue(
  draft: PassportDraft,
  dotPath: string,
  nextValue: unknown,
): PassportDraft {
  const [catKey, leafKey] = dotPath.split('.') as [PassportCategoryId, string];
  if (!(PASSPORT_CATEGORY_IDS as readonly string[]).includes(catKey) || !leafKey) {
    return draft;
  }

  const nextSection: Record<string, unknown> = { ...(draft[catKey] ?? {}) };
  if (nextValue === undefined) {
    delete nextSection[leafKey];
  } else {
    nextSection[leafKey] = nextValue;
  }

  return {
    ...draft,
    [catKey]: nextSection,
  };
}

export function coerceDraftRecordForInput(value: unknown): PassportDraft {
  const base = createBlankPassportDraft();
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return base;
  }
  const record = value as Record<string, unknown>;
  for (const catId of PASSPORT_CATEGORY_IDS) {
    const rawCat = record[catId];
    if (rawCat && typeof rawCat === 'object' && !Array.isArray(rawCat)) {
      base[catId] = { ...(rawCat as Record<string, unknown>) };
    }
  }
  return base;
}

export function parseHazardousList(value: unknown): HazardousSubstanceDeclaration[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      substanceName: typeof rec.substanceName === 'string' ? rec.substanceName : '',
      casNumber: typeof rec.casNumber === 'string' ? rec.casNumber : '',
      concentrationPct: typeof rec.concentrationPct === 'number' ? rec.concentrationPct : 0,
      hazardClass: typeof rec.hazardClass === 'string' ? rec.hazardClass : '',
    };
  });
}

export function parseTemperatureRange(value: unknown): Partial<OperatingTemperatureRange> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const rec = value as Record<string, unknown>;
  return {
    minC: typeof rec.minC === 'number' ? rec.minC : undefined,
    maxC: typeof rec.maxC === 'number' ? rec.maxC : undefined,
  };
}

export function sanitizeSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'battery-passport';
}
