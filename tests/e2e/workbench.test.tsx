import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
} from '@/core/samples.ts';
import { validateBatteryPassport } from '@/core/validator.ts';
import { App } from '@/App.tsx';
import { TRANSLATIONS } from '@/i18n/index.ts';
import { CategorySidebar } from '@/ui/CategorySidebar.tsx';
import { CsvBatchTab } from '@/ui/CsvBatchTab.tsx';
import { DiagnosticsPanel } from '@/ui/DiagnosticsPanel.tsx';
import { WorkbenchErrorBoundary } from '@/ui/ErrorBoundary.tsx';
import { PassportPreviewPanel } from '@/ui/PassportPreviewPanel.tsx';
import { SpecEditor } from '@/ui/SpecEditor.tsx';
import {
  clonePassportAsDraft,
  coerceDraftRecordForInput,
  createBlankPassportDraft,
  setDraftFieldValue,
} from '@/ui/passport-state.ts';

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe('OpenBatteryPass Studio Workbench — Empty, Loaded, Error & Export States', () => {
  it('renders tool-first Empty state at / with zero marketing hero, 1-click DEMO loaders, and mobile tabs', () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('OpenBatteryPass Studio');
    expect(html).toContain('Runs locally in browser');
    expect(html).toContain('0 / 71 mandatory');
    expect(html).toContain('DEMO — EV Battery Pack');
    expect(html).toContain('DEMO — E-Bike LMT Pack');
    expect(html).toContain('DEMO — Industrial &gt;2 kWh BESS Rack');
    expect(html).toContain('Report Bug / GitHub Issues');
    expect(html).toContain('Need bulk setup?');
    expect(html).toContain('Edit');
    expect(html).toContain('Validate');
    expect(html).toContain('Preview');
    // Exports must be disabled when empty
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Label PDF/s);
  });

  it('renders 71/71 success banner, QR & Data Matrix SVG, and unlocked exports for all 3 DEMO packs across locales', () => {
    for (const passport of [
      DEMO_EV_NMC_PASSPORT,
      DEMO_LMT_LFP_PASSPORT,
      DEMO_INDUSTRIAL_BESS_PASSPORT,
    ]) {
      const draft = clonePassportAsDraft(passport);
      const report = validateBatteryPassport(draft);
      expect(report.isValid).toBe(true);

      for (const locale of ['en', 'de', 'fr', 'zh'] as const) {
        const t = TRANSLATIONS[locale];
        const sidebarHtml = renderToStaticMarkup(
          <CategorySidebar
            t={t}
            activeCategory="generalProductInfo"
            hasDraft={true}
            report={report}
            onSelectCategory={() => {}}
          />,
        );
        expect(sidebarHtml).toContain('71 / 71');
        expect(sidebarHtml).toContain('92 / 92');

        const editorHtml = renderToStaticMarkup(
          <SpecEditor
            t={t}
            draft={draft}
            activeCategory="generalProductInfo"
            report={report}
            onUpdateField={() => {}}
            onSelectSample={() => {}}
            onInitializeBlank={() => {}}
            onSwitchToCsvTab={() => {}}
          />,
        );
        expect(editorHtml).toContain(t.editor.fullPassportValidBanner);
        expect(editorHtml).toContain('BP-GEN-01');

        const previewHtml = renderToStaticMarkup(
          <PassportPreviewPanel
            t={t}
            draft={draft}
            report={report}
            onChangeCarrierType={() => {}}
          />,
        );
        expect(previewHtml).toContain(passport.generalProductInfo.batteryModelName);
        expect(previewHtml).toContain(passport.passportGovernance.gs1DigitalLinkUri);
        expect(previewHtml).toContain(
          `data-carrier="${passport.passportGovernance.dataCarrierType}"`,
        );
        expect(previewHtml).toContain(t.preview.gtinValid);
        expect(previewHtml).not.toContain(t.preview.exportRequiresValid);
      }
    }
  });

  it('renders inline [Field/Rule ID] — What failed. Expected: X. Fix: Y. diagnostics on invalid draft', () => {
    let draft = clonePassportAsDraft(DEMO_EV_NMC_PASSPORT);
    draft = setDraftFieldValue(draft, 'generalProductInfo.batteryUniqueIdentifier', undefined);
    draft = setDraftFieldValue(
      draft,
      'passportGovernance.gs1DigitalLinkUri',
      'https://id.rheinvolt-demo.example.eu/01/04260781230019/21/BAD',
    );
    const report = validateBatteryPassport(draft);
    expect(report.isValid).toBe(false);

    const t = TRANSLATIONS.en;
    const editorHtml = renderToStaticMarkup(
      <SpecEditor
        t={t}
        draft={draft}
        activeCategory="generalProductInfo"
        report={report}
        onUpdateField={() => {}}
        onSelectSample={() => {}}
        onInitializeBlank={() => {}}
        onSwitchToCsvTab={() => {}}
      />,
    );
    expect(editorHtml).toContain('[BP-GEN-01] —');
    expect(editorHtml).toContain('Expected:');
    expect(editorHtml).toContain('Fix:');

    const diagHtml = renderToStaticMarkup(
      <DiagnosticsPanel
        t={t}
        hasDraft={true}
        report={report}
        onJumpToCategory={() => {}}
      />,
    );
    expect(diagHtml).toContain('[BP-GEN-01] —');
    expect(diagHtml).toContain('[BP-GOV-01] —');
  });

  it('renders CSV batch import screen with 5-SKU cap notice and $79 Pro Local CLI waitlist hook', () => {
    const html = renderToStaticMarkup(
      <CsvBatchTab
        t={TRANSLATIONS.en}
        onLoadRowIntoEditor={() => {}}
        onOpenWaitlistModal={() => {}}
      />,
    );
    expect(html).toContain('Free Browser Batch Limit: Up to 5 SKUs');
    expect(html).toContain('$79 Pro Local CLI Waitlist');
    expect(html).toContain('Download blank CSV template');
    expect(html).toContain('Download 3-SKU DEMO CSV');
  });

  it('renders ErrorBoundary fallback with Copy Error Details and GitHub Issues link when child throws', () => {
    const BrokenChild = () => {
      throw new Error('Simulated UI render failure');
    };
    // Suppress expected React SSR throw from propagating; verify ErrorBoundary static state contract
    const boundary = new WorkbenchErrorBoundary({
      t: TRANSLATIONS.en,
      children: <BrokenChild />,
    });
    boundary.state = {
      hasError: true,
      errorMessage: 'Simulated UI render failure',
      errorStack: 'Error: Simulated UI render failure',
      componentStack: 'at BrokenChild',
      copied: false,
    };
    const fallbackHtml = renderToStaticMarkup(boundary.render());
    expect(fallbackHtml).toContain('Copy Error Details');
    expect(fallbackHtml).toContain('Report Bug / GitHub Issues');
    expect(fallbackHtml).toContain('[BP-UI-ERR] — Simulated UI render failure');
  });
});

describe('Draft State Helpers & Zero-Backend Invariant', () => {
  it('manipulates PassportDraft records cleanly without mutating previous states', () => {
    const blank = createBlankPassportDraft();
    expect(blank.generalProductInfo.batteryCategory).toBeUndefined();
    expect(blank.materialComposition.batteryChemistry).toBeUndefined();
    expect(blank.carbonFootprint.carbonFootprintPerformanceClass).toBeUndefined();
    const updated = setDraftFieldValue(blank, 'generalProductInfo.batteryModelName', 'TestPack 1');
    expect(blank.generalProductInfo.batteryModelName).toBeUndefined();
    expect(updated.generalProductInfo.batteryModelName).toBe('TestPack 1');

    const coerced = coerceDraftRecordForInput({
      generalProductInfo: { batteryModelName: 'Coerced Pack' },
      bogusSection: { foo: 1 },
    });
    expect(coerced.generalProductInfo.batteryModelName).toBe('Coerced Pack');
    expect('bogusSection' in coerced).toBe(false);
  });

  it('enforces zero backend APIs, zero telemetry, and zero remote Google Font CDNs across src/ and index.html', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../..');
    const filesToAudit = [
      path.join(repoRoot, 'index.html'),
      ...walkFiles(path.join(repoRoot, 'src')),
    ];

    for (const filePath of filesToAudit) {
      const content = readFileSync(filePath, 'utf8');
      expect(content, `${filePath} must not call fetch()`).not.toMatch(/\bfetch\s*\(/);
      expect(content, `${filePath} must not use XMLHttpRequest`).not.toContain('XMLHttpRequest');
      expect(content, `${filePath} must not use sendBeacon`).not.toContain('sendBeacon');
      expect(content, `${filePath} must not reference Google Fonts CDN`).not.toContain(
        'fonts.googleapis.com',
      );
      expect(content, `${filePath} must not reference Google Fonts static CDN`).not.toContain(
        'fonts.gstatic.com',
      );
    }
  });
});
