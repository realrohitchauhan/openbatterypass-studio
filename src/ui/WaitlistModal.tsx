import { useState, type RefObject } from 'react';
import { Check, Copy, ExternalLink, Terminal, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import type { TranslationBundle } from '@/i18n/types.ts';
import { STUDIO_CONFIG } from './config.ts';
import { copyToClipboard } from './download.ts';

interface WaitlistModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly t: TranslationBundle;
  readonly detectedRowCount?: number;
  readonly returnFocusTo?: RefObject<HTMLElement | null>;
}

export function WaitlistModal({
  open,
  onOpenChange,
  t,
  detectedRowCount,
  returnFocusTo,
}: WaitlistModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyInquiry = async () => {
    const template = [
      'Request: OpenBatteryPass Pro Local CLI ($79 one-time) Waitlist',
      `Estimated catalog size: ${detectedRowCount ?? '500+'} SKUs`,
      'Target static domain: id.company.com',
      'Requirements: Offline CLI CSV-to-Static HTML/JSON-LD/Label PDF batch compilation',
    ].join('\n');
    const ok = await copyToClipboard(template);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0F172A]/35" />
        <Dialog.Content
          onCloseAutoFocus={(e) => {
            if (returnFocusTo?.current) {
              e.preventDefault();
              returnFocusTo.current.focus();
            }
          }}
          className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#E2E8F0] bg-white p-5 focus:outline-none"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <div className="flex items-start gap-2.5">
              <Terminal className="size-4 text-[#0F766E] mt-0.5 shrink-0" strokeWidth={1.75} />
              <div>
                <Dialog.Title className="text-sm font-semibold text-[#0F172A]">
                  {t.modals.waitlistTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-[#475569]">
                  {t.modals.waitlistSubtitle}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.modals.closeBtn}
                className="inline-flex size-7 items-center justify-center rounded-sm border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="size-3.5" strokeWidth={1.75} />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="rounded-sm border border-[#E2E8F0] border-l-2 border-l-[#D97706] bg-[#F8FAFC] p-3">
              <div className="font-semibold text-[#0F172A]">
                {t.modals.waitlistBrowserLimitLabel}
              </div>
              <p className="mt-1 text-[#475569]">{t.modals.waitlistBrowserLimitBody}</p>
            </div>

            <div className="rounded-sm border border-[#E2E8F0] bg-white p-3">
              <div className="font-semibold text-[#0F172A]">{t.modals.waitlistProTitle}</div>
              <ul className="mt-2 space-y-1.5 text-[#475569]">
                {t.modals.waitlistProFeatures.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#0F766E]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
            <button
              type="button"
              onClick={() => {
                void handleCopyInquiry();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              {copied ? (
                <Check className="size-3.5 text-[#059669]" strokeWidth={1.75} />
              ) : (
                <Copy className="size-3.5" strokeWidth={1.75} />
              )}
              <span>{copied ? t.modals.copiedInquiryBtn : t.modals.copyInquiryBtn}</span>
            </button>

            <div className="flex items-center gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
                >
                  {t.modals.closeBtn}
                </button>
              </Dialog.Close>

              <a
                href={STUDIO_CONFIG.proWaitlistUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#0D635C]"
              >
                <span>{t.modals.openWaitlistLink}</span>
                <ExternalLink className="size-3.5" strokeWidth={1.75} />
              </a>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
