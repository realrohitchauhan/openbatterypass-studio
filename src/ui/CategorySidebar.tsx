import {
  ACCESS_TIERS,
  BATTERY_PASS_V2_ATTRIBUTE_COUNT,
  MANDATORY_GUIDANCE_V2_COUNT,
  PASSPORT_CATEGORIES,
  getFieldsByAccessTier,
  getFieldsByCategory,
  type AccessTier,
  type PassportCategoryId,
} from '@/core/types.ts';
import type { ValidationReport } from '@/core/validator.ts';
import { formatMessage, type TranslationBundle } from '@/i18n/index.ts';

interface CategorySidebarProps {
  readonly t: TranslationBundle;
  readonly activeCategory: PassportCategoryId;
  readonly hasDraft: boolean;
  readonly report: ValidationReport | null;
  readonly onSelectCategory: (category: PassportCategoryId) => void;
}

const TIER_DOT_COLORS: Record<AccessTier, string> = {
  public: 'bg-[#0F766E]',
  legitimate_interest: 'bg-[#D97706]',
  authorities: 'bg-[#4338CA]',
};

export function CategorySidebar({
  t,
  activeCategory,
  hasDraft,
  report,
  onSelectCategory,
}: CategorySidebarProps) {
  const mandatoryDone = report?.mandatoryCompleted ?? 0;
  const mandatoryTotal = report?.mandatoryTotal ?? MANDATORY_GUIDANCE_V2_COUNT;
  const completenessPct = report?.completenessPercent ?? 0;
  const totalDone = report?.totalCompleted ?? 0;
  const totalAttributes = report?.totalAttributes ?? BATTERY_PASS_V2_ATTRIBUTE_COUNT;

  return (
    <aside className="flex flex-col gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
      {/* Live Completeness Progress Bar */}
      <section className="rounded-sm border border-[#E2E8F0] bg-white p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-[#0F172A]">
            {formatMessage(t.sidebar.mandatoryProgress, {
              done: mandatoryDone,
              total: mandatoryTotal,
            })}
          </span>
          <span className="mono-code text-xs font-semibold text-[#0F766E] tabular-nums">
            {completenessPct.toFixed(completenessPct === 100 || completenessPct === 0 ? 0 : 1)}%
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={mandatoryDone}
          aria-valuemin={0}
          aria-valuemax={mandatoryTotal}
          aria-label={formatMessage(t.sidebar.mandatoryProgress, {
            done: mandatoryDone,
            total: mandatoryTotal,
          })}
          className="mt-2 h-2 w-full overflow-hidden rounded-[3px] bg-[#E2E8F0]"
        >
          <div
            className={`h-full transition-all duration-100 ${
              report?.isValid && mandatoryDone === mandatoryTotal ? 'bg-[#059669]' : 'bg-[#0F766E]'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, completenessPct))}%` }}
          />
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#475569]">
          <span className="tabular-nums">
            {formatMessage(t.sidebar.totalProgress, {
              done: totalDone,
              total: totalAttributes,
            })}
          </span>
        </div>
      </section>

      {/* 8 BatteryPass Categories Checklist */}
      <section>
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
          {t.sidebar.categoriesHeading}
        </h2>
        <nav aria-label={t.sidebar.categoriesHeading} className="mt-1.5 space-y-1">
          {PASSPORT_CATEGORIES.map((catMeta) => {
            const isSelected = activeCategory === catMeta.id;
            const summary = report?.categoryBreakdown[catMeta.id];
            const catFields = getFieldsByCategory(catMeta.id);
            const catMandatoryTotal =
              summary?.mandatoryTotal ?? catFields.filter((f) => f.mandatory).length;
            const catMandatoryDone = summary?.mandatoryCompleted ?? 0;
            const errCount = summary?.errorCount ?? 0;
            const warnCount = summary?.warningCount ?? 0;

            let dotColor = 'bg-[#CBD5E1]';
            if (hasDraft && summary) {
              if (errCount > 0) {
                dotColor = 'bg-[#DC2626]';
              } else if (warnCount > 0) {
                dotColor = 'bg-[#D97706]';
              } else if (catMandatoryDone === catMandatoryTotal) {
                dotColor = 'bg-[#059669]';
              }
            }

            return (
              <button
                key={catMeta.id}
                type="button"
                onClick={() => onSelectCategory(catMeta.id)}
                aria-current={isSelected ? 'step' : undefined}
                className={`flex min-h-[36px] w-full items-start justify-between gap-2 rounded-sm border px-2.5 py-1.5 text-left ${
                  isSelected
                    ? 'border-[#CBD5E1] border-l-2 border-l-[#0F766E] bg-white text-[#0F172A]'
                    : 'border-transparent bg-transparent text-[#475569] hover:border-[#E2E8F0] hover:bg-white hover:text-[#0F172A]'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${dotColor}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium leading-snug break-words">
                    <span className="mono-code mr-1 text-[11px] text-[#475569]">
                      {catMeta.order}.
                    </span>
                    {t.categories[catMeta.id].title}
                  </span>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="mono-code text-[11px] font-medium text-[#0F172A] tabular-nums">
                    {catMandatoryDone}/{catMandatoryTotal}
                  </span>
                  {hasDraft && (errCount > 0 || warnCount > 0) && (
                    <span
                      className={`mono-code text-[10px] tabular-nums ${
                        errCount > 0 ? 'text-[#DC2626]' : 'text-[#D97706]'
                      }`}
                    >
                      {errCount > 0
                        ? `${errCount} ${t.sidebar.errorsShort}`
                        : `${warnCount} ${t.sidebar.warningsShort}`}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </nav>
      </section>

      {/* Annex XIII Access-Tier Summary */}
      <section className="rounded-sm border border-[#E2E8F0] bg-white p-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
          {t.sidebar.accessTiersHeading}
        </h2>

        {!hasDraft && (
          <p className="mt-2 text-[11px] leading-relaxed text-[#475569]">
            {t.sidebar.emptyPrompt}
          </p>
        )}

        <div className="mt-2 space-y-1.5">
          {ACCESS_TIERS.map((tier) => {
            const summary = report?.tierSummary[tier];
            const tierFields = getFieldsByAccessTier(tier);
            const total = summary?.total ?? tierFields.length;
            const completed = summary?.completed ?? 0;
            const compliant = hasDraft && summary ? summary.compliant : false;
            const errCount = summary?.errorCount ?? 0;

            return (
              <div
                key={tier}
                className="flex min-h-[32px] items-center justify-between gap-2 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`size-2 shrink-0 rounded-full ${TIER_DOT_COLORS[tier]}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium leading-tight text-[#0F172A] break-words">
                    {t.enums.accessTiers[tier]}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="mono-code text-[11px] text-[#475569] tabular-nums">
                    {completed}/{total}
                  </span>
                  {hasDraft && (
                    <span
                      className={`mono-code rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${
                        compliant
                          ? 'border-[#A7F3D0] text-[#059669]'
                          : 'border-[#FECACA] text-[#DC2626]'
                      }`}
                    >
                      {compliant ? t.sidebar.tierCompliant : `${errCount} ${t.sidebar.errorsShort}`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
