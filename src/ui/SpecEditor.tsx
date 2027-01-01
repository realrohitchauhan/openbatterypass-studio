import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  FilePlus2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { parseLocalizedNumber } from '@/core/csv-importer.ts';
import { DEMO_SAMPLE_PASSPORTS, type SamplePassportEntry } from '@/core/samples.ts';
import {
  BATTERY_CATEGORIES,
  BATTERY_CHEMISTRIES,
  BATTERY_STATUSES,
  CADMIUM_LEAD_SYMBOLS,
  CARBON_FOOTPRINT_CLASSES,
  DATA_CARRIER_TYPES,
  DUE_DILIGENCE_STATUSES,
  getFieldsByCategory,
  type HazardousSubstanceDeclaration,
  type PassportCategoryId,
  type PassportFieldMeta,
} from '@/core/types.ts';
import type { ValidationIssue, ValidationReport } from '@/core/validator.ts';
import {
  formatMessage,
  getLocalizedFieldLabel,
  getLocalizedUnit,
  type TranslationBundle,
} from '@/i18n/index.ts';
import {
  getDraftFieldValue,
  parseHazardousList,
  parseTemperatureRange,
  type PassportDraft,
} from './passport-state.ts';
import { TierTag } from './TierTag.tsx';

type EditorFilter = 'all' | 'mandatory' | 'issues';

interface SpecEditorProps {
  readonly t: TranslationBundle;
  readonly draft: PassportDraft | null;
  readonly activeCategory: PassportCategoryId;
  readonly report: ValidationReport | null;
  readonly focusTarget?: { fieldId: string; nonce: number } | null;
  readonly onUpdateField: (path: string, value: unknown) => void;
  readonly onSelectSample: (sample: SamplePassportEntry) => void;
  readonly onInitializeBlank: () => void;
  readonly onSwitchToCsvTab: () => void;
  readonly onJumpToIssue?: (category: PassportCategoryId, fieldId: string) => void;
}

const NUMBER_PATHS = new Set<string>([
  'generalProductInfo.batteryWeightKg',
  'carbonFootprint.carbonFootprintPerKwhKgCo2e',
  'carbonFootprint.absoluteCarbonFootprintKgCo2e',
  'carbonFootprint.rawMaterialStageSharePct',
  'carbonFootprint.manufacturingStageSharePct',
  'carbonFootprint.distributionStageSharePct',
  'carbonFootprint.endOfLifeStageSharePct',
  'materialComposition.cobaltMassKg',
  'materialComposition.lithiumMassKg',
  'materialComposition.nickelMassKg',
  'materialComposition.leadMassKg',
  'materialComposition.naturalGraphiteMassKg',
  'materialComposition.electrolyteMassKg',
  'circularityRecycledContent.recycledCobaltSharePct',
  'circularityRecycledContent.recycledLithiumSharePct',
  'circularityRecycledContent.recycledNickelSharePct',
  'circularityRecycledContent.recycledLeadSharePct',
  'circularityRecycledContent.renewableContentSharePct',
  'circularityRecycledContent.recyclingEfficiencyTargetPct',
  'performanceDurability.ratedCapacityAh',
  'performanceDurability.ratedEnergyKwh',
  'performanceDurability.nominalVoltageV',
  'performanceDurability.minimumVoltageV',
  'performanceDurability.maximumVoltageV',
  'performanceDurability.originalPowerCapabilityW',
  'performanceDurability.expectedLifetimeYears',
  'performanceDurability.capacityFadeThresholdPct',
  'performanceDurability.roundTripEnergyEfficiencyPct',
  'performanceDurability.stateOfHealthPct',
  'performanceDurability.remainingCapacityAh',
  'performanceDurability.internalResistanceMOhm',
]);

const INTEGER_PATHS = new Set<string>([
  'generalProductInfo.warrantyPeriodMonths',
  'performanceDurability.expectedLifetimeCycles',
  'performanceDurability.fullChargeCyclesCompleted',
  'performanceDurability.extremeTemperatureEventsCount',
]);

const BOOLEAN_PATHS = new Set<string>([
  'labelsCertifications.separateCollectionSymbol',
  'labelsCertifications.ceMarkingPresent',
  'supplyChainDueDiligence.dueDiligencePolicyAdopted',
]);

const DATE_PATHS = new Set<string>([
  'generalProductInfo.manufacturingDate',
  'generalProductInfo.puttingIntoServiceDate',
  'carbonFootprint.verificationDate',
]);

const STRING_ARRAY_PATHS = new Set<string>([
  'supplyChainDueDiligence.cobaltOriginCountries',
  'supplyChainDueDiligence.lithiumOriginCountries',
  'supplyChainDueDiligence.nickelOriginCountries',
  'supplyChainDueDiligence.naturalGraphiteOriginCountries',
  'materialComposition.criticalRawMaterialsPresent',
]);

function getLocalizedSampleLabel(t: TranslationBundle, sample: SamplePassportEntry): { label: string; meta: string } {
  if (sample.id === 'demo-ev-nmc811') {
    return { label: t.samples.demoEv, meta: t.samples.demoEvMeta };
  }
  if (sample.id === 'demo-lmt-lfp') {
    return { label: t.samples.demoLmt, meta: t.samples.demoLmtMeta };
  }
  return { label: t.samples.demoIndustrial, meta: t.samples.demoIndustrialMeta };
}

export function SpecEditor({
  t,
  draft,
  activeCategory,
  report,
  focusTarget,
  onUpdateField,
  onSelectSample,
  onInitializeBlank,
  onSwitchToCsvTab,
  onJumpToIssue,
}: SpecEditorProps) {
  const [filterMode, setFilterMode] = useState<EditorFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dismissedFocusNonce, setDismissedFocusNonce] = useState<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeFocusFieldId =
    focusTarget && focusTarget.nonce !== dismissedFocusNonce ? focusTarget.fieldId : null;

  useEffect(() => {
    if (typeof window === 'undefined' || !draft) {
      return;
    }
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [draft]);

  useEffect(() => {
    if (!focusTarget || typeof document === 'undefined') {
      return;
    }
    const el =
      document.getElementById(`field-${focusTarget.fieldId}`) ??
      document.getElementById(`field-${focusTarget.fieldId}-min`);
    if (el) {
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
    }
  }, [focusTarget]);

  const categoryFields = useMemo(() => getFieldsByCategory(activeCategory), [activeCategory]);

  const issuesByFieldId = useMemo(() => {
    const map = new Map<string, ValidationIssue[]>();
    if (!report) {
      return map;
    }
    for (const issue of report.issues) {
      const existing = map.get(issue.fieldId) ?? [];
      existing.push(issue);
      map.set(issue.fieldId, existing);
    }
    return map;
  }, [report]);

  const filteredFields = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return categoryFields.filter((field) => {
      if (activeFocusFieldId === field.id) {
        return true;
      }
      if (filterMode === 'mandatory' && !field.mandatory) {
        return false;
      }
      if (filterMode === 'issues' && !issuesByFieldId.has(field.id)) {
        return false;
      }
      if (query.length > 0) {
        const localized = getLocalizedFieldLabel(t, field.id, field.label).toLowerCase();
        return (
          field.id.toLowerCase().includes(query) ||
          field.path.toLowerCase().includes(query) ||
          localized.includes(query)
        );
      }
      return true;
    });
  }, [activeFocusFieldId, categoryFields, filterMode, issuesByFieldId, searchQuery, t]);

  // State 1: Empty State (explicit zero-data state with 1-click DEMO sample loaders)
  if (!draft) {
    return (
      <section className="rounded-md border border-[#E2E8F0] bg-white p-4">
        <div className="border-b border-[#E2E8F0] pb-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">{t.emptyState.title}</h2>
          <p className="mt-1 text-xs text-[#475569]">{t.emptyState.description}</p>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-[#0F172A]">{t.emptyState.loadHint}</p>
          <div className="mt-2 space-y-2">
            {DEMO_SAMPLE_PASSPORTS.map((sample) => {
              const info = getLocalizedSampleLabel(t, sample);
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onSelectSample(sample)}
                  className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left hover:border-[#0F766E] hover:bg-[#F0FDFA]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Database className="size-4 shrink-0 text-[#0F766E]" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#0F172A] break-words">
                        {info.label}
                      </div>
                      <div className="mono-code text-[11px] text-[#475569]">{info.meta}</div>
                    </div>
                  </div>
                  <span className="mono-code shrink-0 rounded-sm border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                    {sample.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
          <button
            type="button"
            onClick={onInitializeBlank}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <FilePlus2 className="size-3.5" strokeWidth={1.75} />
            <span>{t.emptyState.startBlank}</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToCsvTab}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#0F766E] bg-white px-3 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
          >
            <span>{t.modeTabs.csvBatch}</span>
          </button>
        </div>
      </section>
    );
  }

  const catBreakdown = report?.categoryBreakdown[activeCategory];
  const errorCount = report?.issues.filter((i) => i.severity === 'error').length ?? 0;
  const warningCount = report?.issues.filter((i) => i.severity === 'warning').length ?? 0;
  const firstBlockingIssue =
    report?.issues.find((i) => i.severity === 'error') ?? report?.issues[0] ?? null;

  return (
    <section className="space-y-3">
      {/* Global Validation Banner (State 3 Error vs State 4 Success) */}
      {report &&
        (report.isValid && report.mandatoryCompleted === report.mandatoryTotal ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-sm border border-[#A7F3D0] border-l-2 border-l-[#059669] bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            <CheckCircle2 className="size-4 shrink-0 text-[#059669] mt-0.5" strokeWidth={1.75} />
            <span className="font-medium leading-snug">{t.editor.fullPassportValidBanner}</span>
          </div>
        ) : (
          <button
            type="button"
            disabled={!firstBlockingIssue}
            onClick={() => {
              if (!firstBlockingIssue) {
                return;
              }
              setFilterMode('all');
              setSearchQuery('');
              setDismissedFocusNonce(null);
              onJumpToIssue?.(firstBlockingIssue.category, firstBlockingIssue.fieldId);
            }}
            className="flex w-full items-center justify-between gap-2.5 rounded-sm border border-[#FECACA] border-l-2 border-l-[#DC2626] bg-white px-3 py-2 text-left text-xs text-[#0F172A] hover:bg-[#FEF2F2]/40 disabled:cursor-default"
          >
            <span className="flex min-w-0 items-start gap-2.5">
              <AlertCircle className="size-4 shrink-0 text-[#DC2626] mt-0.5" strokeWidth={1.75} />
              <span className="font-medium leading-snug tabular-nums">
                {formatMessage(t.editor.validationBlockedBanner, {
                  errors: errorCount,
                  warnings: warningCount,
                  mandatoryDone: report.mandatoryCompleted,
                  mandatoryTotal: report.mandatoryTotal,
                })}
              </span>
            </span>
            {firstBlockingIssue && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#0F766E]">
                <span className="mono-code">{firstBlockingIssue.fieldId}</span>
                <ArrowUpRight className="size-3" strokeWidth={1.75} />
              </span>
            )}
          </button>
        ))}

      {/* Category Header + Filters */}
      <div className="rounded-md border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {t.categories[activeCategory].title}
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                {t.categories[activeCategory].description}
              </p>
            </div>
            {catBreakdown && (
              <span className="mono-code rounded-sm border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] tabular-nums">
                {formatMessage(t.editor.categoryCompleteBanner, {
                  done: catBreakdown.mandatoryCompleted,
                  total: catBreakdown.mandatoryTotal,
                })}
              </span>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-sm border border-[#E2E8F0] bg-white p-0.5">
              {(
                [
                  ['all', t.editor.filterAll],
                  ['mandatory', t.editor.filterMandatory],
                  ['issues', t.editor.filterIssues],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setFilterMode(mode);
                    setDismissedFocusNonce(focusTarget?.nonce ?? null);
                  }}
                  className={`h-6 rounded-[3px] px-2 text-[11px] font-medium ${
                    filterMode === mode
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#475569]"
                strokeWidth={1.75}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDismissedFocusNonce(focusTarget?.nonce ?? null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery.length > 0) {
                    e.preventDefault();
                    setSearchQuery('');
                    setDismissedFocusNonce(focusTarget?.nonce ?? null);
                  }
                }}
                placeholder={t.editor.searchPlaceholder}
                aria-label={t.editor.searchPlaceholder}
                className="h-7 w-full rounded-sm border border-[#E2E8F0] bg-white pl-8 pr-2.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40"
              />
            </div>
          </div>
        </div>

        {/* Dense Spec Rows */}
        <div className="divide-y divide-[#E2E8F0]">
          {filteredFields.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[#475569]">
              {t.editor.emptySearch}
            </div>
          ) : (
            filteredFields.map((field) => (
              <SpecFieldRow
                key={field.id}
                t={t}
                field={field}
                value={getDraftFieldValue(draft, field.path)}
                issues={issuesByFieldId.get(field.id) ?? []}
                onChange={(val) => onUpdateField(field.path, val)}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}

interface SpecFieldRowProps {
  readonly t: TranslationBundle;
  readonly field: PassportFieldMeta;
  readonly value: unknown;
  readonly issues: readonly ValidationIssue[];
  readonly onChange: (value: unknown) => void;
}

function SpecFieldRow({ t, field, value, issues, onChange }: SpecFieldRowProps) {
  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = !hasError && issues.some((i) => i.severity === 'warning');
  const localizedLabel = getLocalizedFieldLabel(t, field.id, field.label);
  const localizedUnit = getLocalizedUnit(t, field.unit);
  const inputId = `field-${field.id}`;

  const rowBorder = hasError
    ? 'border-l-2 border-l-[#DC2626] bg-[#FEF2F2]/30'
    : hasWarning
      ? 'border-l-2 border-l-[#D97706] bg-[#FFFBEB]/40'
      : '';

  return (
    <div className={`px-3 py-2 ${rowBorder}`}>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-12 lg:items-center">
        {/* Field Metadata Column */}
        <div className="min-w-0 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mono-code rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F172A]">
              {field.id}
            </span>
            <TierTag tier={field.accessTier} t={t} />
            <span
              className={`rounded-sm border px-1.5 py-[3px] text-[10px] font-medium leading-[1.25] ${
                field.mandatory
                  ? 'border-[#CBD5E1] text-[#0F172A]'
                  : 'border-[#E2E8F0] text-[#64748B]'
              }`}
            >
              {field.mandatory ? t.editor.mandatoryTag : t.editor.optionalTag}
            </span>
            {localizedUnit && (
              <span className="mono-code text-[10px] text-[#475569]">[{localizedUnit}]</span>
            )}
          </div>

          <label
            htmlFor={inputId}
            className="mt-1 block text-xs font-medium text-[#0F172A] break-words"
          >
            {localizedLabel}
          </label>
          <div className="mono-code text-[10px] text-[#64748B] truncate" title={field.legalBasis}>
            {t.editor.legalBasisLabel}: {field.legalBasis}
          </div>
        </div>

        {/* Field Input Column */}
        <div className="min-w-0 lg:col-span-6">
          <FieldControl
            id={inputId}
            t={t}
            field={field}
            value={value}
            hasError={hasError}
            onChange={onChange}
          />
        </div>
      </div>

      {/* Inline Structured Diagnostics ([Field/Rule ID] — What failed. Expected: X. Fix: Y.) */}
      {issues.length > 0 && (
        <div className="mt-1.5 space-y-1">
          {issues.map((issue, idx) => (
            <div
              key={`${issue.fieldId}-${idx}`}
              className={`mono-code rounded-sm border px-2.5 py-1.5 text-[11px] leading-snug break-words ${
                issue.severity === 'error'
                  ? 'border-[#FECACA] bg-white text-[#DC2626]'
                  : 'border-[#FDE68A] bg-white text-[#B45309]'
              }`}
            >
              {issue.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface FieldControlProps {
  readonly id: string;
  readonly t: TranslationBundle;
  readonly field: PassportFieldMeta;
  readonly value: unknown;
  readonly hasError: boolean;
  readonly onChange: (value: unknown) => void;
}

function FieldControl({ id, t, field, value, hasError, onChange }: FieldControlProps) {
  const baseClass = `h-8 w-full rounded-sm border bg-white px-2.5 text-xs text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 ${
    hasError
      ? 'border-[#DC2626] focus:border-[#DC2626]'
      : 'border-[#CBD5E1] focus:border-[#0F766E]'
  }`;

  // Enum Select controls
  if (field.path === 'generalProductInfo.batteryCategory') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={baseClass}
      >
        <option value="">—</option>
        {BATTERY_CATEGORIES.map((opt) => (
          <option key={opt} value={opt}>
            {t.enums.batteryCategories[opt]}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'generalProductInfo.batteryStatus') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={baseClass}
      >
        <option value="">—</option>
        {BATTERY_STATUSES.map((opt) => (
          <option key={opt} value={opt}>
            {t.enums.batteryStatuses[opt]}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'labelsCertifications.cadmiumLeadSymbol') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={baseClass}
      >
        <option value="">—</option>
        {CADMIUM_LEAD_SYMBOLS.map((opt) => (
          <option key={opt} value={opt}>
            {t.enums.cadmiumLeadSymbols[opt]}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'carbonFootprint.carbonFootprintPerformanceClass') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={`${baseClass} mono-code`}
      >
        <option value="">—</option>
        {CARBON_FOOTPRINT_CLASSES.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'supplyChainDueDiligence.thirdPartyVerificationStatus') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={baseClass}
      >
        {DUE_DILIGENCE_STATUSES.map((opt) => (
          <option key={opt} value={opt}>
            {t.enums.dueDiligenceStatuses[opt]}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'materialComposition.batteryChemistry') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={`${baseClass} mono-code`}
      >
        <option value="">—</option>
        {BATTERY_CHEMISTRIES.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'passportGovernance.dataCarrierType') {
    return (
      <select
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className={baseClass}
      >
        {DATA_CARRIER_TYPES.map((opt) => (
          <option key={opt} value={opt}>
            {t.enums.dataCarrierTypes[opt]}
          </option>
        ))}
      </select>
    );
  }

  if (field.path === 'passportGovernance.passportSchemaVersion') {
    return (
      <input
        id={id}
        type="text"
        value={typeof value === 'string' ? value : '2.0.0'}
        onChange={(e) => onChange(e.target.value)}
        className={`${baseClass} mono-code`}
      />
    );
  }

  // Boolean controls
  if (BOOLEAN_PATHS.has(field.path)) {
    const current = value === true;
    return (
      <div className="inline-flex h-8 w-full rounded-sm border border-[#CBD5E1] bg-[#F8FAFC] p-0.5">
        <button
          id={id}
          type="button"
          onClick={() => onChange(true)}
          aria-pressed={current}
          className={`flex-1 rounded-[3px] px-2 text-xs font-medium ${
            current ? 'bg-[#0F766E] text-white' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          {t.editor.booleanTrue}
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          aria-pressed={!current}
          className={`flex-1 rounded-[3px] px-2 text-xs font-medium ${
            !current ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          {t.editor.booleanFalse}
        </button>
      </div>
    );
  }

  // Numeric & integer controls
  if (NUMBER_PATHS.has(field.path) || INTEGER_PATHS.has(field.path)) {
    const isInt = INTEGER_PATHS.has(field.path);
    const localizedUnit = getLocalizedUnit(t, field.unit);
    return (
      <div className="flex items-center gap-1.5">
        <NumericInput
          id={id}
          value={typeof value === 'number' && Number.isFinite(value) ? value : undefined}
          isInt={isInt}
          className={`${baseClass} mono-code text-right tabular-nums`}
          onChange={onChange}
        />
        {localizedUnit && (
          <span className="mono-code w-16 shrink-0 text-[11px] text-[#475569]">
            {localizedUnit}
          </span>
        )}
      </div>
    );
  }

  // Temperature Range structured input (BP-PRF-14)
  if (field.path === 'performanceDurability.temperatureRangeOperatingC') {
    const range = parseTemperatureRange(value);
    return (
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${id}-min`} className="block text-[10px] text-[#475569]">
            {t.editor.minTempLabel}
          </label>
          <NumericInput
            id={`${id}-min`}
            value={range.minC}
            isInt={false}
            className={`${baseClass} mono-code text-right tabular-nums`}
            onChange={(nextMin) => {
              if (nextMin === undefined && range.maxC === undefined) {
                onChange(undefined);
              } else {
                onChange({ minC: nextMin ?? 0, maxC: range.maxC ?? 0 });
              }
            }}
          />
        </div>
        <div>
          <label htmlFor={`${id}-max`} className="block text-[10px] text-[#475569]">
            {t.editor.maxTempLabel}
          </label>
          <NumericInput
            id={`${id}-max`}
            value={range.maxC}
            isInt={false}
            className={`${baseClass} mono-code text-right tabular-nums`}
            onChange={(nextMax) => {
              if (range.minC === undefined && nextMax === undefined) {
                onChange(undefined);
              } else {
                onChange({ minC: range.minC ?? 0, maxC: nextMax ?? 0 });
              }
            }}
          />
        </div>
      </div>
    );
  }

  // Hazardous Substances Array structured table (BP-MAT-06)
  if (field.path === 'materialComposition.hazardousSubstancesDeclared') {
    const items = parseHazardousList(value);
    const updateAt = (index: number, patch: Partial<HazardousSubstanceDeclaration>) => {
      const next = items.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
      onChange(next);
    };
    const removeAt = (index: number) => {
      onChange(items.filter((_, idx) => idx !== index));
    };
    const addEntry = () => {
      onChange([
        ...items,
        { substanceName: '', casNumber: '', concentrationPct: 0.1, hazardClass: '' },
      ]);
    };

    return (
      <div className="space-y-1.5">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="grid grid-cols-1 gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2 sm:grid-cols-12"
          >
            <input
              type="text"
              value={item.substanceName}
              placeholder={t.editor.substanceName}
              aria-label={t.editor.substanceName}
              onChange={(e) => updateAt(idx, { substanceName: e.target.value })}
              className="h-7 rounded-sm border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 sm:col-span-4"
            />
            <input
              type="text"
              value={item.casNumber}
              placeholder={t.editor.casNumber}
              aria-label={t.editor.casNumber}
              onChange={(e) => updateAt(idx, { casNumber: e.target.value })}
              className="mono-code h-7 rounded-sm border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 sm:col-span-3"
            />
            <NumericInput
              id={`${id}-conc-${idx}`}
              value={item.concentrationPct}
              isInt={false}
              ariaLabel={t.editor.concentrationPct}
              placeholder={t.editor.concentrationPct}
              onChange={(n) => updateAt(idx, { concentrationPct: n ?? 0 })}
              className="mono-code h-7 rounded-sm border border-[#CBD5E1] bg-white px-2 text-right text-xs text-[#0F172A] tabular-nums focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 sm:col-span-2"
            />
            <div className="flex items-center gap-1 sm:col-span-3">
              <input
                type="text"
                value={item.hazardClass}
                placeholder={t.editor.hazardClass}
                aria-label={t.editor.hazardClass}
                onChange={(e) => updateAt(idx, { hazardClass: e.target.value })}
                className="h-7 min-w-0 flex-1 rounded-sm border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40"
              />
              <button
                type="button"
                onClick={() => removeAt(idx)}
                aria-label={t.editor.removeSubstance}
                title={t.editor.removeSubstance}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-sm border border-[#E2E8F0] bg-white text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <Trash2 className="size-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ))}
        <button
          id={id}
          type="button"
          onClick={addEntry}
          className="inline-flex h-7 items-center gap-1 rounded-sm border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
        >
          <Plus className="size-3.5" strokeWidth={1.75} />
          <span>{t.editor.addSubstance}</span>
        </button>
      </div>
    );
  }

  // String array inputs (comma/semicolon separated)
  if (STRING_ARRAY_PATHS.has(field.path)) {
    const arr = Array.isArray(value) ? value.map(String) : [];
    return (
      <TokenListInput
        id={id}
        values={arr}
        placeholder={t.editor.listHint}
        className={`${baseClass} mono-code`}
        onChange={onChange}
      />
    );
  }

  // Date inputs
  if (DATE_PATHS.has(field.path)) {
    return (
      <input
        id={id}
        type="date"
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        className={`${baseClass} mono-code`}
      />
    );
  }

  // Default text / URI input
  const isMono =
    field.id.startsWith('BP-GEN-01') ||
    field.id.startsWith('BP-GEN-02') ||
    field.id.startsWith('BP-GEN-05') ||
    field.id.startsWith('BP-GEN-09') ||
    field.id.startsWith('BP-GEN-11') ||
    field.id.startsWith('BP-GOV-') ||
    field.path.toLowerCase().includes('url');

  return (
    <input
      id={id}
      type="text"
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => {
        const val = e.target.value;
        if (!field.mandatory && val.trim() === '') {
          onChange(undefined);
        } else {
          onChange(val);
        }
      }}
      className={`${baseClass} ${isMono ? 'mono-code' : ''}`}
    />
  );
}

function NumericInput({
  id,
  value,
  isInt,
  className,
  placeholder,
  ariaLabel,
  onChange,
}: {
  readonly id: string;
  readonly value: number | undefined;
  readonly isInt: boolean;
  readonly className: string;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly onChange: (next: number | undefined) => void;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const canonical = value !== undefined && Number.isFinite(value) ? String(value) : '';

  return (
    <div className="w-full space-y-1">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={editingText ?? canonical}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={formatError ? true : undefined}
        onFocus={() => {
          if (editingText === null) {
            setEditingText(canonical);
          }
        }}
        onBlur={() => {
          if (!formatError) {
            setEditingText(null);
          }
        }}
        onChange={(e) => {
          const nextRaw = e.target.value;
          setEditingText(nextRaw);
          const trimmed = nextRaw.trim();
          if (trimmed === '') {
            setFormatError(null);
            onChange(undefined);
            return;
          }
          // Allow in-progress decimal typing like "12." or "12," or "-"
          if (/^[+-]?\d*[.,]$/.test(trimmed) || trimmed === '-') {
            setFormatError(null);
            return;
          }
          const parsed = parseLocalizedNumber(trimmed, 'auto');
          if (parsed === null) {
            setFormatError(
              `[BP-NUM-01] — Ambiguous or invalid number "${trimmed}". Expected: Plain digits (1000) or unambiguous decimal (58.4 / 58,4). Fix: Remove thousands commas or use a dot decimal.`,
            );
            onChange(Number.NaN);
            return;
          }
          setFormatError(null);
          onChange(isInt ? Math.trunc(parsed) : parsed);
        }}
        className={className}
      />
      {formatError && (
        <div className="mono-code text-[10px] leading-snug text-[#DC2626] break-words">
          {formatError}
        </div>
      )}
    </div>
  );
}

function TokenListInput({
  id,
  values,
  placeholder,
  className,
  onChange,
}: {
  readonly id: string;
  readonly values: readonly string[];
  readonly placeholder: string;
  readonly className: string;
  readonly onChange: (next: string[]) => void;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const canonical = values.join(', ');

  return (
    <input
      id={id}
      type="text"
      value={editingText ?? canonical}
      placeholder={placeholder}
      onFocus={() => setEditingText(canonical)}
      onBlur={() => setEditingText(null)}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setEditingText(nextRaw);
        const tokens = nextRaw
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        onChange(tokens);
      }}
      className={className}
    />
  );
}
