import { Bug, ExternalLink } from 'lucide-react';
import type { TranslationBundle } from '@/i18n/types.ts';
import { STUDIO_CONFIG } from './config.ts';

interface FooterProps {
  readonly t: TranslationBundle;
}

export function Footer({ t }: FooterProps) {
  return (
    <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs text-[#475569] sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="mono-code text-[11px] font-medium text-[#0F172A]">
            {t.footer.zeroBackendNotice}
          </span>
          <span className="mono-code text-[11px] text-[#475569]">
            {t.footer.deadlineNotice}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <a
            href={STUDIO_CONFIG.consultingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
          >
            <span>{t.footer.consultingCta}</span>
            <ExternalLink className="size-3" strokeWidth={1.75} />
          </a>

          <a
            href={STUDIO_CONFIG.githubIssuesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:underline"
          >
            <Bug className="size-3.5" strokeWidth={1.75} />
            <span>{t.footer.reportBug}</span>
          </a>
        </div>
      </div>
    </footer>
  );
}
