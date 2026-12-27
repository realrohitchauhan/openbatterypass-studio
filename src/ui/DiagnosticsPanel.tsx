import { AlertCircle, AlertTriangle, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import type { PassportCategoryId } from '@/core/types.ts';
import type { ValidationReport } from '@/core/validator.ts';
import { formatMessage, type TranslationBundle } from '@/i18n/index.ts';
import { TierTag } from './TierTag.tsx';

interface DiagnosticsPanelProps {
  readonly t: TranslationBundle;
  readonly hasDraft: boolean;
  readonly report: ValidationReport | null;
  readonly onJumpToCategory: (category: PassportCategoryId, fieldId?: string) => void;
}

export function DiagnosticsPanel({
  t,
  hasDraft,
  report,
  onJumpToCategory,
}: DiagnosticsPanelProps) {
  if (!hasDraft || !report) {
    return (
      <section className="rounded-md border border-[#E2E8F0] bg-white p-4 text-xs text-[#475569]">
        {t.sidebar.emptyPrompt}
      </section>
    );
  }

  const errors = report.issues.filter((i) => i.severity === 'error');
  const warnings = report.issues.filter((i) => i.severity === 'warning');

  return (
    <section className="space-y-3 rounded-md border border-[#E2E8F0] bg-white p-3">
      <div
        className={`flex items-start gap-2 rounded-sm border px-3 py-2 text-xs ${
          report.isValid && report.mandatoryCompleted === report.mandatoryTotal
            ? 'border-[#A7F3D0] border-l-2 border-l-[#059669] bg-[#F8FAFC]'
            : 'border-[#FECACA] border-l-2 border-l-[#DC2626] bg-[#F8FAFC]'
        }`}
      >
        {report.isValid && report.mandatoryCompleted === report.mandatoryTotal ? (
          <CheckCircle2 className="size-4 shrink-0 text-[#059669] mt-0.5" strokeWidth={1.75} />
        ) : (
          <AlertCircle className="size-4 shrink-0 text-[#DC2626] mt-0.5" strokeWidth={1.75} />
        )}
        <div className="font-medium text-[#0F172A] tabular-nums">
          {report.isValid && report.mandatoryCompleted === report.mandatoryTotal
            ? t.editor.fullPassportValidBanner
            : formatMessage(t.editor.validationBlockedBanner, {
                errors: errors.length,
                warnings: warnings.length,
                mandatoryDone: report.mandatoryCompleted,
                mandatoryTotal: report.mandatoryTotal,
              })}
        </div>
      </div>

      {report.issues.length > 0 && (
        <div className="divide-y divide-[#E2E8F0] rounded-sm border border-[#E2E8F0]">
          {report.issues.map((issue, idx) => (
            <div
              key={`${issue.fieldId}-${idx}`}
              className={`flex flex-wrap items-start justify-between gap-2 px-3 py-2 ${
                issue.severity === 'error'
                  ? 'border-l-2 border-l-[#DC2626]'
                  : 'border-l-2 border-l-[#D97706]'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {issue.severity === 'error' ? (
                    <AlertCircle className="size-3.5 text-[#DC2626]" strokeWidth={1.75} />
                  ) : (
                    <AlertTriangle className="size-3.5 text-[#D97706]" strokeWidth={1.75} />
                  )}
                  <span className="mono-code text-[11px] font-semibold text-[#0F172A]">
                    {issue.fieldId}
                  </span>
                  <TierTag tier={issue.accessTier} t={t} />
                  <span className="text-[11px] text-[#475569]">
                    {t.categories[issue.category].title}
                  </span>
                </div>
                <p className="mono-code text-[11px] text-[#0F172A] break-words">
                  {issue.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onJumpToCategory(issue.category, issue.fieldId)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 text-[11px] font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
              >
                <span>{t.editor.jumpToField}</span>
                <ArrowUpRight className="size-3" strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
