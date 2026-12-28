import { ChevronDown, Database, ExternalLink, RotateCcw } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { DEMO_SAMPLE_PASSPORTS, type SamplePassportEntry } from '@/core/samples.ts';
import { SUPPORTED_LOCALES, type LocaleCode, type TranslationBundle } from '@/i18n/types.ts';
import { STUDIO_CONFIG } from './config.ts';

interface TopToolbarProps {
  readonly t: TranslationBundle;
  readonly locale: LocaleCode;
  readonly activeSampleId: string | null;
  readonly hasPassport: boolean;
  readonly onChangeLocale: (locale: LocaleCode) => void;
  readonly onSelectSample: (sample: SamplePassportEntry) => void;
  readonly onClear: () => void;
}

function getLocalizedSampleInfo(
  t: TranslationBundle,
  sampleId: string,
  fallback: SamplePassportEntry,
): { label: string; meta: string } {
  if (sampleId === 'demo-ev-nmc811') {
    return { label: t.samples.demoEv, meta: t.samples.demoEvMeta };
  }
  if (sampleId === 'demo-lmt-lfp') {
    return { label: t.samples.demoLmt, meta: t.samples.demoLmtMeta };
  }
  if (sampleId === 'demo-industrial-bess') {
    return { label: t.samples.demoIndustrial, meta: t.samples.demoIndustrialMeta };
  }
  return { label: fallback.label, meta: fallback.chemistrySummary };
}

export function TopToolbar({
  t,
  locale,
  activeSampleId,
  hasPassport,
  onChangeLocale,
  onSelectSample,
  onClear,
}: TopToolbarProps) {
  return (
    <header className="border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5 shrink-0"
              fill="none"
            >
              <rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#0F766E" />
              <rect x="5.5" y="7.5" width="11" height="9" rx="1" stroke="#FFFFFF" strokeWidth="1.5" />
              <rect x="16.5" y="10.25" width="2" height="3.5" rx="0.5" fill="#FFFFFF" />
              <path
                d="M8.75 10.25V13.75M11 10.25V13.75M13.25 10.25V13.75"
                stroke="#FFFFFF"
                strokeWidth="1.3"
                strokeLinecap="square"
              />
            </svg>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[14px] font-semibold tracking-tight text-[#0F172A] leading-none">
                  {t.header.appTitle}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#0F172A]">
                  <span className="size-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                  <span>{t.header.localBadge}</span>
                </span>
              </div>
              <p className="mono-code mt-0.5 text-[11px] text-[#475569] hidden sm:block">
                {t.header.regulatorySubtitle}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t.header.languageLabel}
            className="inline-flex items-center rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
          >
            {SUPPORTED_LOCALES.map((code) => {
              const isActive = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLocale(code)}
                  aria-pressed={isActive}
                  className={`mono-code h-6 rounded-[3px] px-2 text-[11px] font-medium uppercase ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                data-testid="load-sample-menu"
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#0F766E] px-2.5 text-xs font-medium text-white hover:bg-[#0D635C]"
              >
                <Database className="size-3.5" strokeWidth={1.75} />
                <span>{t.header.loadSample}</span>
                <ChevronDown className="size-3.5 opacity-80" strokeWidth={1.75} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-md border border-[#E2E8F0] bg-white p-1"
              >
                {DEMO_SAMPLE_PASSPORTS.map((sample) => {
                  const info = getLocalizedSampleInfo(t, sample.id, sample);
                  const isCurrent = activeSampleId === sample.id;
                  return (
                    <DropdownMenu.Item
                      key={sample.id}
                      onSelect={() => onSelectSample(sample)}
                      className={`flex cursor-pointer flex-col gap-0.5 rounded-sm px-2.5 py-2 text-left outline-none select-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#0F766E]/40 ${
                        isCurrent
                          ? 'bg-[#F0FDFA] text-[#0F766E] focus:bg-[#CCFBF1]'
                          : 'text-[#0F172A] hover:bg-[#F8FAFC] focus:bg-[#F1F5F9]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium leading-snug">{info.label}</span>
                        <span className="mono-code shrink-0 rounded-sm border border-[#CBD5E1] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569]">
                          {sample.tag}
                        </span>
                      </div>
                      <span className="mono-code text-[11px] text-[#475569]">{info.meta}</span>
                    </DropdownMenu.Item>
                  );
                })}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          {hasPassport && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
            >
              <RotateCcw className="size-3.5" strokeWidth={1.75} />
              <span>{t.header.clearWorkspace}</span>
            </button>
          )}

          <a
            href={STUDIO_CONFIG.consultingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-sm border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
          >
            <span>{t.header.needBulkSetup}</span>
            <ExternalLink className="size-3" strokeWidth={1.75} />
          </a>
        </div>
      </div>
    </header>
  );
}
