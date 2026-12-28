import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, ListChecks, SlidersHorizontal } from 'lucide-react';
import type { SamplePassportEntry } from '@/core/samples.ts';
import {
  PASSPORT_CATEGORIES,
  type DataCarrierType,
  type PassportCategoryId,
} from '@/core/types.ts';
import { validateBatteryPassport } from '@/core/validator.ts';
import {
  getInitialLocale,
  getTranslations,
  persistLocale,
  type LocaleCode,
} from '@/i18n/index.ts';
import { CategorySidebar } from '@/ui/CategorySidebar.tsx';
import { CsvBatchTab } from '@/ui/CsvBatchTab.tsx';
import { DiagnosticsPanel } from '@/ui/DiagnosticsPanel.tsx';
import { WorkbenchErrorBoundary } from '@/ui/ErrorBoundary.tsx';
import { Footer } from '@/ui/Footer.tsx';
import { PassportPreviewPanel } from '@/ui/PassportPreviewPanel.tsx';
import { SpecEditor } from '@/ui/SpecEditor.tsx';
import { TopToolbar } from '@/ui/TopToolbar.tsx';
import { WaitlistModal } from '@/ui/WaitlistModal.tsx';
import {
  clearPersistedDraft,
  clonePassportAsDraft,
  createBlankPassportDraft,
  loadPersistedDraft,
  loadPersistedSampleId,
  persistDraft,
  persistSampleId,
  setDraftFieldValue,
  type PassportDraft,
} from '@/ui/passport-state.ts';

type CenterMode = 'editor' | 'csv' | 'diagnostics';
type MobileTab = 'edit' | 'validate' | 'preview';

export function App() {
  const [locale, setLocale] = useState<LocaleCode>(() => getInitialLocale());
  const [draft, setDraft] = useState<PassportDraft | null>(() => loadPersistedDraft());
  const [activeSampleId, setActiveSampleId] = useState<string | null>(() =>
    loadPersistedDraft() ? loadPersistedSampleId() : null,
  );
  const [activeCategory, setActiveCategory] = useState<PassportCategoryId>('generalProductInfo');
  const [centerMode, setCenterMode] = useState<CenterMode>('editor');
  const [mobileTab, setMobileTab] = useState<MobileTab>('edit');
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistRowCount, setWaitlistRowCount] = useState<number | undefined>(undefined);
  const [focusTarget, setFocusTarget] = useState<{ fieldId: string; nonce: number } | null>(null);

  const t = useMemo(() => getTranslations(locale), [locale]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  useEffect(() => {
    persistDraft(draft);
  }, [draft]);

  useEffect(() => {
    persistSampleId(activeSampleId);
  }, [activeSampleId]);

  const validationReport = useMemo(() => {
    if (!draft) {
      return null;
    }
    return validateBatteryPassport(draft);
  }, [draft]);

  const handleChangeLocale = (nextLocale: LocaleCode) => {
    setLocale(nextLocale);
    persistLocale(nextLocale);
  };

  const handleSelectSample = (sample: SamplePassportEntry) => {
    setDraft(clonePassportAsDraft(sample.passport));
    setActiveSampleId(sample.id);
    setCenterMode('editor');
    setFocusTarget(null);
  };

  const handleInitializeBlank = () => {
    setDraft(createBlankPassportDraft());
    setActiveSampleId(null);
    setCenterMode('editor');
    setFocusTarget(null);
  };

  const handleClear = () => {
    setDraft(null);
    setActiveSampleId(null);
    setFocusTarget(null);
    clearPersistedDraft();
  };

  const handleUpdateField = (path: string, value: unknown) => {
    setActiveSampleId(null);
    setDraft((prev) => setDraftFieldValue(prev ?? createBlankPassportDraft(), path, value));
  };

  const handleChangeCarrierType = (carrierType: DataCarrierType) => {
    if (!draft) {
      return;
    }
    setActiveSampleId(null);
    setDraft((prev) =>
      setDraftFieldValue(
        prev ?? createBlankPassportDraft(),
        'passportGovernance.dataCarrierType',
        carrierType,
      ),
    );
  };

  const handleLoadCsvRowIntoEditor = (rowDraft: PassportDraft) => {
    setDraft(rowDraft);
    setActiveSampleId(null);
    setCenterMode('editor');
    setMobileTab('edit');
    setFocusTarget(null);
  };

  const waitlistTriggerRef = useRef<HTMLElement | null>(null);

  const handleOpenWaitlistModal = (detectedRows?: number) => {
    waitlistTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setWaitlistRowCount(detectedRows);
    setWaitlistOpen(true);
  };

  const handleJumpToIssue = (category: PassportCategoryId, fieldId?: string) => {
    setActiveCategory(category);
    setCenterMode('editor');
    setMobileTab('edit');
    if (fieldId) {
      setFocusTarget((prev) => ({ fieldId, nonce: (prev?.nonce ?? 0) + 1 }));
    }
  };

  const errorCount = validationReport?.issues.filter((i) => i.severity === 'error').length ?? 0;

  return (
    <WorkbenchErrorBoundary t={t} onReset={handleClear}>
      <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
        <TopToolbar
          t={t}
          locale={locale}
          activeSampleId={activeSampleId}
          hasPassport={draft !== null}
          onChangeLocale={handleChangeLocale}
          onSelectSample={handleSelectSample}
          onClear={handleClear}
        />

        {/* Mobile (<768px) 3-Tab Collapse: Edit | Validate | Preview */}
        <div className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-[#F8FAFC] md:hidden">
          <div role="tablist" aria-label={t.mobileTabs.tablistLabel} className="grid grid-cols-3">
            {(
              [
                ['edit', t.mobileTabs.edit],
                ['validate', t.mobileTabs.validate],
                ['preview', t.mobileTabs.preview],
              ] as const
            ).map(([tabId, label]) => {
              const isActive = mobileTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setMobileTab(tabId)}
                  className={`flex h-9 items-center justify-center gap-1.5 border-b-2 px-2 text-xs font-medium ${
                    isActive
                      ? 'border-[#0F766E] bg-white text-[#0F766E]'
                      : 'border-transparent text-[#475569]'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {tabId === 'validate' && draft && (
                    <span
                      className={`mono-code text-[10px] tabular-nums ${
                        errorCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                      }`}
                    >
                      {validationReport?.mandatoryCompleted ?? 0}/71
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 3-Pane Industrial Workbench */}
        <main className="mx-auto w-full max-w-[1680px] flex-1 px-3 py-3 sm:px-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[248px_minmax(0,1fr)] lg:grid-cols-[264px_minmax(0,1fr)_348px] xl:grid-cols-[276px_minmax(0,1fr)_372px] items-start">
            {/* Left Column: 8-Category Checklist + Progress + Tiers (Desktop always visible; Mobile on Validate tab) */}
            <div
              className={`${
                mobileTab === 'validate' ? 'block' : 'hidden'
              } md:block md:sticky md:top-3`}
            >
              <CategorySidebar
                t={t}
                activeCategory={activeCategory}
                hasDraft={draft !== null}
                report={validationReport}
                onSelectCategory={(cat) => {
                  setActiveCategory(cat);
                  setCenterMode('editor');
                  setMobileTab('edit');
                }}
              />

              {/* Mobile Validate tab also includes the full Validation Log */}
              <div className="mt-3 md:hidden">
                <DiagnosticsPanel
                  t={t}
                  hasDraft={draft !== null}
                  report={validationReport}
                  onJumpToCategory={handleJumpToIssue}
                />
              </div>
            </div>

            {/* Center Column: Mode Switcher + Spec Editor / CSV Batch / Validation Log */}
            <div
              className={`min-w-0 space-y-3 ${
                mobileTab === 'edit' ? 'block' : 'hidden'
              } md:block`}
            >
              {/* Mobile Quick Category Selector inside Edit Tab */}
              {centerMode === 'editor' && (
                <div className="md:hidden">
                  <select
                    aria-label={t.sidebar.categoriesHeading}
                    value={activeCategory}
                    onChange={(e) => setActiveCategory(e.target.value as PassportCategoryId)}
                    className="h-8 w-full rounded-sm border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40"
                  >
                    {PASSPORT_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.order}. {t.categories[cat.id].title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Center Workbench Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                <div
                  role="tablist"
                  aria-label={t.modeTabs.specEditor}
                  className="flex flex-wrap items-center gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={centerMode === 'editor'}
                    onClick={() => setCenterMode('editor')}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium ${
                      centerMode === 'editor'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#475569] hover:bg-white hover:text-[#0F172A]'
                    }`}
                  >
                    <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />
                    <span>{t.modeTabs.specEditor}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={centerMode === 'csv'}
                    onClick={() => setCenterMode('csv')}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium ${
                      centerMode === 'csv'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#475569] hover:bg-white hover:text-[#0F172A]'
                    }`}
                  >
                    <FileSpreadsheet className="size-3.5" strokeWidth={1.75} />
                    <span>{t.modeTabs.csvBatch}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={centerMode === 'diagnostics'}
                    onClick={() => setCenterMode('diagnostics')}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium ${
                      centerMode === 'diagnostics'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#475569] hover:bg-white hover:text-[#0F172A]'
                    }`}
                  >
                    <ListChecks className="size-3.5" strokeWidth={1.75} />
                    <span>{t.modeTabs.diagnostics}</span>
                    {validationReport && (
                      <span
                        className={`mono-code rounded-sm px-1 text-[10px] tabular-nums ${
                          centerMode === 'diagnostics'
                            ? 'bg-white/20 text-white'
                            : errorCount > 0
                              ? 'text-[#DC2626]'
                              : 'text-[#059669]'
                        }`}
                      >
                        {validationReport.issues.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {centerMode === 'editor' && (
                <SpecEditor
                  t={t}
                  draft={draft}
                  activeCategory={activeCategory}
                  report={validationReport}
                  focusTarget={focusTarget}
                  onUpdateField={handleUpdateField}
                  onSelectSample={handleSelectSample}
                  onInitializeBlank={handleInitializeBlank}
                  onSwitchToCsvTab={() => setCenterMode('csv')}
                  onJumpToIssue={handleJumpToIssue}
                />
              )}

              {centerMode === 'csv' && (
                <CsvBatchTab
                  t={t}
                  onLoadRowIntoEditor={handleLoadCsvRowIntoEditor}
                  onOpenWaitlistModal={handleOpenWaitlistModal}
                />
              )}

              {centerMode === 'diagnostics' && (
                <DiagnosticsPanel
                  t={t}
                  hasDraft={draft !== null}
                  report={validationReport}
                  onJumpToCategory={handleJumpToIssue}
                />
              )}
            </div>

            {/* Right Column: Live Mobile Passport Card + GS1 Carrier + Exports */}
            <div
              className={`${
                mobileTab === 'preview' ? 'block' : 'hidden'
              } md:block md:col-span-2 lg:col-span-1 lg:sticky lg:top-3`}
            >
              <PassportPreviewPanel
                t={t}
                draft={draft}
                report={validationReport}
                onChangeCarrierType={handleChangeCarrierType}
              />
            </div>
          </div>
        </main>

        <Footer t={t} />

        <WaitlistModal
          open={waitlistOpen}
          onOpenChange={setWaitlistOpen}
          t={t}
          detectedRowCount={waitlistRowCount}
          returnFocusTo={waitlistTriggerRef}
        />
      </div>
    </WorkbenchErrorBoundary>
  );
}

export default App;
