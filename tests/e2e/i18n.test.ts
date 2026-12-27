import { describe, expect, it } from 'vitest';
import {
  ACCESS_TIERS,
  BATTERY_CATEGORIES,
  BATTERY_PASS_FIELDS,
  BATTERY_STATUSES,
  CADMIUM_LEAD_SYMBOLS,
  DATA_CARRIER_TYPES,
  DUE_DILIGENCE_STATUSES,
  PASSPORT_CATEGORY_IDS,
} from '@/core/types.ts';
import {
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  formatMessage,
  getTranslations,
  isSupportedLocale,
} from '@/i18n/index.ts';

function collectStringLeaves(obj: unknown, prefix = ''): Array<{ path: string; value: string }> {
  if (typeof obj === 'string') {
    return [{ path: prefix, value: obj }];
  }
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) => collectStringLeaves(item, `${prefix}[${idx}]`));
  }
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([key, val]) =>
      collectStringLeaves(val, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [];
}

describe('Native i18n Dictionaries (en / de / fr / zh)', () => {
  it('covers all 4 supported locales, 8 categories, enums, and all 92 BatteryPass field IDs with zero empty strings', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'de', 'fr', 'zh']);
    expect(isSupportedLocale('de')).toBe(true);
    expect(isSupportedLocale('jp')).toBe(false);

    const enPaths = collectStringLeaves(TRANSLATIONS.en).map((x) => x.path);

    for (const locale of SUPPORTED_LOCALES) {
      const bundle = getTranslations(locale);
      const leaves = collectStringLeaves(bundle);
      expect(leaves.map((x) => x.path)).toEqual(enPaths);

      for (const leaf of leaves) {
        expect(leaf.value.trim().length, `${locale}:${leaf.path} must not be empty`).toBeGreaterThan(0);
      }

      for (const catId of PASSPORT_CATEGORY_IDS) {
        expect(bundle.categories[catId].title.trim().length).toBeGreaterThan(0);
        expect(bundle.categories[catId].description.trim().length).toBeGreaterThan(0);
      }

      for (const field of BATTERY_PASS_FIELDS) {
        const label = bundle.fields[field.id as keyof typeof bundle.fields];
        expect(label, `${locale} missing field ${field.id}`).toBeTypeOf('string');
        expect(label.trim().length).toBeGreaterThan(0);
      }

      for (const tier of ACCESS_TIERS) {
        expect(bundle.enums.accessTiers[tier].trim().length).toBeGreaterThan(0);
      }
      for (const cat of BATTERY_CATEGORIES) {
        expect(bundle.enums.batteryCategories[cat].trim().length).toBeGreaterThan(0);
      }
      for (const status of BATTERY_STATUSES) {
        expect(bundle.enums.batteryStatuses[status].trim().length).toBeGreaterThan(0);
      }
      for (const sym of CADMIUM_LEAD_SYMBOLS) {
        expect(bundle.enums.cadmiumLeadSymbols[sym].trim().length).toBeGreaterThan(0);
      }
      for (const dd of DUE_DILIGENCE_STATUSES) {
        expect(bundle.enums.dueDiligenceStatuses[dd].trim().length).toBeGreaterThan(0);
      }
      for (const dc of DATA_CARRIER_TYPES) {
        expect(bundle.enums.dataCarrierTypes[dc].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('contains zero untranslated English fallbacks in de, fr, and zh field labels and core UI copy', () => {
    const en = TRANSLATIONS.en;

    for (const locale of ['de', 'fr', 'zh'] as const) {
      const target = TRANSLATIONS[locale];

      for (const catId of PASSPORT_CATEGORY_IDS) {
        expect(
          target.categories[catId].title,
          `${locale}.categories.${catId}.title matches English`,
        ).not.toBe(en.categories[catId].title);
        expect(
          target.categories[catId].description,
          `${locale}.categories.${catId}.description matches English`,
        ).not.toBe(en.categories[catId].description);
      }

      for (const field of BATTERY_PASS_FIELDS) {
        const key = field.id as keyof typeof en.fields;
        expect(target.fields[key], `${locale}.fields.${key} matches English`).not.toBe(
          en.fields[key],
        );
      }

      expect(target.header.localBadge).not.toBe(en.header.localBadge);
      expect(target.header.loadSample).not.toBe(en.header.loadSample);
      expect(target.emptyState.title).not.toBe(en.emptyState.title);
      expect(target.batch.freeCapTitle).not.toBe(en.batch.freeCapTitle);
      expect(target.errorBoundary.copyDetails).not.toBe(en.errorBoundary.copyDetails);
      expect(target.footer.zeroBackendNotice).not.toBe(en.footer.zeroBackendNotice);
    }
  });

  it('interpolates message placeholders deterministically', () => {
    expect(
      formatMessage(TRANSLATIONS.en.sidebar.mandatoryProgress, { done: 14, total: 71 }),
    ).toBe('14 / 71 mandatory');
    expect(
      formatMessage(TRANSLATIONS.de.sidebar.mandatoryProgress, { done: 71, total: 71 }),
    ).toBe('71 / 71 Pflichtfelder');
  });
});
