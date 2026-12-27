import type {
  AccessTier,
  BatteryCategory,
  BatteryStatus,
  CadmiumLeadSymbol,
  DataCarrierType,
  DueDiligenceVerificationStatus,
  PassportCategoryId,
} from '@/core/types.ts';

export const SUPPORTED_LOCALES = ['en', 'de', 'fr', 'zh'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];
export const LOCALE_STORAGE_KEY = 'obp_studio_locale_v1';

export type BatteryPassFieldId =
  | 'BP-GEN-01'
  | 'BP-GEN-02'
  | 'BP-GEN-03'
  | 'BP-GEN-04'
  | 'BP-GEN-05'
  | 'BP-GEN-06'
  | 'BP-GEN-07'
  | 'BP-GEN-08'
  | 'BP-GEN-09'
  | 'BP-GEN-10'
  | 'BP-GEN-11'
  | 'BP-GEN-12'
  | 'BP-GEN-13'
  | 'BP-GEN-14'
  | 'BP-GEN-15'
  | 'BP-GEN-16'
  | 'BP-LBL-01'
  | 'BP-LBL-02'
  | 'BP-LBL-03'
  | 'BP-LBL-04'
  | 'BP-LBL-05'
  | 'BP-LBL-06'
  | 'BP-LBL-07'
  | 'BP-LBL-08'
  | 'BP-LBL-09'
  | 'BP-CFP-01'
  | 'BP-CFP-02'
  | 'BP-CFP-03'
  | 'BP-CFP-04'
  | 'BP-CFP-05'
  | 'BP-CFP-06'
  | 'BP-CFP-07'
  | 'BP-CFP-08'
  | 'BP-CFP-09'
  | 'BP-CFP-10'
  | 'BP-CFP-11'
  | 'BP-SCD-01'
  | 'BP-SCD-02'
  | 'BP-SCD-03'
  | 'BP-SCD-04'
  | 'BP-SCD-05'
  | 'BP-SCD-06'
  | 'BP-SCD-07'
  | 'BP-SCD-08'
  | 'BP-SCD-09'
  | 'BP-MAT-01'
  | 'BP-MAT-02'
  | 'BP-MAT-03'
  | 'BP-MAT-04'
  | 'BP-MAT-05'
  | 'BP-MAT-06'
  | 'BP-MAT-07'
  | 'BP-MAT-08'
  | 'BP-MAT-09'
  | 'BP-MAT-10'
  | 'BP-MAT-11'
  | 'BP-MAT-12'
  | 'BP-CIR-01'
  | 'BP-CIR-02'
  | 'BP-CIR-03'
  | 'BP-CIR-04'
  | 'BP-CIR-05'
  | 'BP-CIR-06'
  | 'BP-CIR-07'
  | 'BP-CIR-08'
  | 'BP-CIR-09'
  | 'BP-CIR-10'
  | 'BP-CIR-11'
  | 'BP-CIR-12'
  | 'BP-CIR-13'
  | 'BP-CIR-14'
  | 'BP-CIR-15'
  | 'BP-PRF-01'
  | 'BP-PRF-02'
  | 'BP-PRF-03'
  | 'BP-PRF-04'
  | 'BP-PRF-05'
  | 'BP-PRF-06'
  | 'BP-PRF-07'
  | 'BP-PRF-08'
  | 'BP-PRF-09'
  | 'BP-PRF-10'
  | 'BP-PRF-11'
  | 'BP-PRF-12'
  | 'BP-PRF-13'
  | 'BP-PRF-14'
  | 'BP-PRF-15'
  | 'BP-PRF-16'
  | 'BP-GOV-01'
  | 'BP-GOV-02'
  | 'BP-GOV-03'
  | 'BP-GOV-04';

export interface TranslationBundle {
  readonly localeName: string;
  readonly header: {
    readonly appTitle: string;
    readonly regulatorySubtitle: string;
    readonly localBadge: string;
    readonly loadSample: string;
    readonly clearWorkspace: string;
    readonly needBulkSetup: string;
    readonly languageLabel: string;
  };
  readonly samples: {
    readonly demoEv: string;
    readonly demoLmt: string;
    readonly demoIndustrial: string;
    readonly demoEvMeta: string;
    readonly demoLmtMeta: string;
    readonly demoIndustrialMeta: string;
  };
  readonly mobileTabs: {
    readonly tablistLabel: string;
    readonly edit: string;
    readonly validate: string;
    readonly preview: string;
  };
  readonly modeTabs: {
    readonly specEditor: string;
    readonly csvBatch: string;
    readonly diagnostics: string;
  };
  readonly sidebar: {
    readonly categoriesHeading: string;
    readonly mandatoryProgress: string;
    readonly totalProgress: string;
    readonly accessTiersHeading: string;
    readonly tierCompliant: string;
    readonly tierBlocked: string;
    readonly fieldsLabel: string;
    readonly errorsShort: string;
    readonly warningsShort: string;
    readonly emptyPrompt: string;
  };
  readonly emptyState: {
    readonly title: string;
    readonly description: string;
    readonly loadHint: string;
    readonly startBlank: string;
  };
  readonly editor: {
    readonly filterAll: string;
    readonly filterMandatory: string;
    readonly filterIssues: string;
    readonly searchPlaceholder: string;
    readonly mandatoryTag: string;
    readonly optionalTag: string;
    readonly legalBasisLabel: string;
    readonly booleanTrue: string;
    readonly booleanFalse: string;
    readonly listHint: string;
    readonly minTempLabel: string;
    readonly maxTempLabel: string;
    readonly addSubstance: string;
    readonly removeSubstance: string;
    readonly substanceName: string;
    readonly casNumber: string;
    readonly concentrationPct: string;
    readonly hazardClass: string;
    readonly emptySearch: string;
    readonly categoryCompleteBanner: string;
    readonly fullPassportValidBanner: string;
    readonly validationBlockedBanner: string;
    readonly autoSyncGs1: string;
    readonly jumpToField: string;
  };
  readonly batch: {
    readonly title: string;
    readonly subtitle: string;
    readonly dropzoneTitle: string;
    readonly dropzoneHint: string;
    readonly selectFileBtn: string;
    readonly downloadTemplateCsv: string;
    readonly downloadDemoCsv: string;
    readonly loadDemoCsvBtn: string;
    readonly decimalSelectLabel: string;
    readonly decimalAuto: string;
    readonly decimalDot: string;
    readonly decimalComma: string;
    readonly processingCsv: string;
    readonly summaryRows: string;
    readonly summaryValid: string;
    readonly summaryErrors: string;
    readonly summaryDelimiter: string;
    readonly freeCapTitle: string;
    readonly freeCapNotice: string;
    readonly freeCapTruncated: string;
    readonly openWaitlistBtn: string;
    readonly exportBatchZip: string;
    readonly colRow: string;
    readonly colUid: string;
    readonly colCompleteness: string;
    readonly colStatus: string;
    readonly colDiagnostics: string;
    readonly colAction: string;
    readonly loadIntoEditor: string;
    readonly statusValid: string;
    readonly statusInvalid: string;
    readonly headerErrorsTitle: string;
    readonly noCsvLoaded: string;
  };
  readonly preview: {
    readonly heading: string;
    readonly viewerTierLabel: string;
    readonly visibleCountLabel: string;
    readonly redactedCountLabel: string;
    readonly mobileCardTitle: string;
    readonly noPassportTitle: string;
    readonly noPassportBody: string;
    readonly specSummaryHeading: string;
    readonly carrierHeading: string;
    readonly carrierQr: string;
    readonly carrierDataMatrix: string;
    readonly digitalLinkLabel: string;
    readonly copyUri: string;
    readonly copiedUri: string;
    readonly gtinValid: string;
    readonly gtinInvalid: string;
    readonly carrierUnavailable: string;
    readonly exportsHeading: string;
    readonly exportPdf: string;
    readonly exportPdfA4: string;
    readonly exportZip: string;
    readonly exportJsonLd: string;
    readonly exportRequiresValid: string;
    readonly generatingArtifact: string;
    readonly lastExportStatus: string;
    readonly labelPdfName: string;
    readonly staticZipName: string;
    readonly jsonLdName: string;
  };
  readonly modals: {
    readonly waitlistTitle: string;
    readonly waitlistSubtitle: string;
    readonly waitlistBrowserLimitLabel: string;
    readonly waitlistBrowserLimitBody: string;
    readonly waitlistProTitle: string;
    readonly waitlistProFeatures: readonly string[];
    readonly openWaitlistLink: string;
    readonly copyInquiryBtn: string;
    readonly copiedInquiryBtn: string;
    readonly consultingTitle: string;
    readonly consultingBody: string;
    readonly openConsultingLink: string;
    readonly closeBtn: string;
  };
  readonly errorBoundary: {
    readonly title: string;
    readonly description: string;
    readonly copyDetails: string;
    readonly copiedDetails: string;
    readonly resetWorkbench: string;
    readonly reportBug: string;
  };
  readonly footer: {
    readonly zeroBackendNotice: string;
    readonly deadlineNotice: string;
    readonly reportBug: string;
    readonly consultingCta: string;
  };
  readonly enums: {
    readonly accessTiers: Record<AccessTier, string>;
    readonly batteryCategories: Record<BatteryCategory, string>;
    readonly batteryStatuses: Record<BatteryStatus, string>;
    readonly cadmiumLeadSymbols: Record<CadmiumLeadSymbol, string>;
    readonly dueDiligenceStatuses: Record<DueDiligenceVerificationStatus, string>;
    readonly dataCarrierTypes: Record<DataCarrierType, string>;
  };
  readonly categories: Record<PassportCategoryId, { readonly title: string; readonly description: string }>;
  readonly units: Readonly<Record<string, string>>;
  readonly fields: Record<BatteryPassFieldId, string>;
}
