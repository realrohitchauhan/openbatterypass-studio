import type { AccessTier } from '@/core/types.ts';
import type { TranslationBundle } from '@/i18n/types.ts';

interface TierTagProps {
  readonly tier: AccessTier;
  readonly t: TranslationBundle;
}

const TIER_STYLES: Record<AccessTier, string> = {
  public: 'border-[#99F6E4] border-l-2 border-l-[#0F766E] bg-white text-[#0F766E]',
  legitimate_interest: 'border-[#FDE68A] border-l-2 border-l-[#D97706] bg-white text-[#B45309]',
  authorities: 'border-[#C7D2FE] border-l-2 border-l-[#4338CA] bg-white text-[#4338CA]',
};

export function TierTag({ tier, t }: TierTagProps) {
  return (
    <span
      className={`mono-code inline-flex items-center rounded-sm border px-1.5 py-[3px] text-[10px] font-medium leading-[1.25] whitespace-nowrap ${TIER_STYLES[tier]}`}
    >
      {t.enums.accessTiers[tier]}
    </span>
  );
}
