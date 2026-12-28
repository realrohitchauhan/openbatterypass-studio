// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportPassportsToCsv, generateCsvTemplate, parseCsvText } from '@/core/csv-importer.ts';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
} from '@/core/samples.ts';
import { generateLabelPdf, readZipEntries } from '@/core/static-exporter.ts';
import { App } from '@/App.tsx';
import { LOCALE_STORAGE_KEY, TRANSLATIONS } from '@/i18n/index.ts';
import { WorkbenchErrorBoundary } from '@/ui/ErrorBoundary.tsx';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const match = buttons.find((btn) => btn.textContent?.includes(text));
  if (!match) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return match;
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function createCsvFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'text/csv;charset=utf-8' });
  Object.defineProperty(file, 'text', {
    value: async () => content,
  });
  return file;
}

async function uploadCsvToBatchTab(container: HTMLElement, file: File): Promise<void> {
  const input = container.querySelector('input[type="file"][accept=".csv,text/csv"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('CSV file input not found');
  }
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flushMicrotasks();
}

describe('OpenBatteryPass Studio — Interactive E2E Flows & Privacy Audit', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let capturedBlobs: Array<{ blob: Blob; fileName: string }> = [];
  let clipboardCalls: string[] = [];
  let fetchSpy: ReturnType<typeof vi.fn>;
  let xhrSpy: ReturnType<typeof vi.fn>;
  let beaconSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    document.documentElement.lang = 'en';

    container = document.createElement('div');
    document.body.appendChild(container);
    capturedBlobs = [];
    clipboardCalls = [];

    let pendingBlob: Blob | null = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        pendingBlob = obj;
      }
      return `blob:mock-${capturedBlobs.length + 1}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (pendingBlob) {
        capturedBlobs.push({ blob: pendingBlob, fileName: this.download });
        pendingBlob = null;
      }
    });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async (text: string) => {
          clipboardCalls.push(text);
        }),
      },
    });

    fetchSpy = vi.fn();
    xhrSpy = vi.fn();
    beaconSpy = vi.fn(() => true);
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', xhrSpy);
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: beaconSpy,
    });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads all 3 DEMO packs cleanly and achieves 71/71 mandatory with zero network calls', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    const sampleTitles = [
      'DEMO — EV Battery Pack',
      'DEMO — E-Bike LMT Pack',
      'DEMO — Industrial >2 kWh BESS Rack',
    ];

    // Load first sample directly from Empty state
    await act(async () => {
      findButtonByText(container, sampleTitles[0]!).click();
    });
    expect(container.textContent).toContain('71 / 71 mandatory');
    expect(container.textContent).toContain('92 / 92 attributes populated');
    expect(container.textContent).toContain(TRANSLATIONS.en.editor.fullPassportValidBanner);

    // Clear back to empty state and load remaining 2 DEMO packs
    for (const title of sampleTitles.slice(1)) {
      await act(async () => {
        findButtonByText(container, 'Clear').click();
      });
      expect(container.textContent).toContain('0 / 71 mandatory');

      await act(async () => {
        findButtonByText(container, title).click();
      });
      expect(container.textContent).toContain('71 / 71 mandatory');
      expect(container.textContent).toContain(TRANSLATIONS.en.editor.fullPassportValidBanner);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it('updates progress, shows structured diagnostics, and jumps/focuses the exact category and field on summary click', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'DEMO — EV Battery Pack').click();
    });

    // Edit BP-GEN-01 to empty string
    const idInput = container.querySelector('#field-BP-GEN-01') as HTMLInputElement;
    expect(idInput).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      setNativeInputValue(idInput, '');
    });

    expect(container.textContent).toContain('70 / 71 mandatory');
    expect(container.textContent).toMatch(/\[BP-GEN-01\] — .+\. Expected: .+\. Fix: .+\./);

    // Navigate to Category 7 and edit BP-PRF-01 to negative capacity
    await act(async () => {
      findButtonByText(container, 'Performance, Durability & Dynamic State').click();
    });
    const capInput = container.querySelector('#field-BP-PRF-01') as HTMLInputElement;
    expect(capInput).toBeInstanceOf(HTMLInputElement);

    await act(async () => {
      capInput.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      setNativeInputValue(capInput, '-10');
      capInput.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    });

    expect(container.textContent).toContain('69 / 71 mandatory');
    expect(container.textContent).toMatch(/\[BP-PRF-01\] — .+\. Expected: .+\. Fix: .+\./);

    // Navigate away to Category 3 and click the validation summary banner -> should jump back to Category 1 and focus #field-BP-GEN-01
    await act(async () => {
      findButtonByText(container, 'Carbon Footprint & Performance Class').click();
    });
    const summaryBanner = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('blocking error(s)'),
    );
    expect(summaryBanner).toBeDefined();

    await act(async () => {
      summaryBanner?.click();
    });
    expect(document.activeElement?.id).toBe('field-BP-GEN-01');

    // Open Validation Log and click "Go to field" on BP-PRF-01 -> should jump to Category 7 and focus #field-BP-PRF-01
    await act(async () => {
      findButtonByText(container, 'Validation Log').click();
    });
    const prfRowJump = Array.from(container.querySelectorAll('button')).find((b) => {
      const card = b.closest('div');
      return b.textContent?.includes('Go to field') && card?.textContent?.includes('BP-PRF-01');
    });
    expect(prfRowJump).toBeDefined();

    await act(async () => {
      prfRowJump?.click();
    });
    expect(document.activeElement?.id).toBe('field-BP-PRF-01');
  });

  it('toggles GS1 QR vs Data Matrix, copies Digital Link URI, and generates all 3 non-empty client-side exports', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'DEMO — EV Battery Pack').click();
    });

    expect(container.querySelector('[data-carrier="qr_code"]')).not.toBeNull();

    await act(async () => {
      findButtonByText(container, 'Data Matrix (ISO 16022)').click();
    });
    const dmSvg = container.querySelector('[data-carrier="data_matrix"]');
    expect(dmSvg).not.toBeNull();
    expect(dmSvg?.getAttribute('data-version')).toContain('DM-');

    await act(async () => {
      findButtonByText(container, 'Copy URI').click();
    });
    await flushMicrotasks();
    expect(clipboardCalls).toContain(DEMO_EV_NMC_PASSPORT.passportGovernance.gs1DigitalLinkUri);
    expect(container.textContent).toContain('Copied');

    // Trigger Label PDF, Static ZIP, and JSON-LD exports
    await act(async () => {
      findButtonByText(container, 'Label PDF').click();
    });
    await flushMicrotasks();

    await act(async () => {
      findButtonByText(container, 'Static ZIP').click();
    });
    await flushMicrotasks();

    await act(async () => {
      findButtonByText(container, 'JSON-LD').click();
    });
    await flushMicrotasks();

    expect(capturedBlobs).toHaveLength(3);

    const pdfEntry = capturedBlobs[0]!;
    expect(pdfEntry.fileName).toMatch(/\.pdf$/);
    expect(pdfEntry.blob.size).toBeGreaterThan(500);
    const pdfHead = new TextDecoder().decode(await pdfEntry.blob.slice(0, 8).arrayBuffer());
    expect(pdfHead).toBe('%PDF-1.4');

    const zipEntry = capturedBlobs[1]!;
    expect(zipEntry.fileName).toMatch(/\.zip$/);
    const zipEntries = readZipEntries(new Uint8Array(await zipEntry.blob.arrayBuffer()));
    expect(zipEntries.map((e) => e.name)).toEqual([
      'index.html',
      'passport.jsonld',
      'carrier.svg',
      'carrier.png',
      'label.pdf',
      'manifest.json',
    ]);

    const jsonLdEntry = capturedBlobs[2]!;
    expect(jsonLdEntry.fileName).toMatch(/\.jsonld$/);
    const jsonDoc = JSON.parse(await jsonLdEntry.blob.text()) as { accessTier: string; '@type': string[] };
    expect(jsonDoc.accessTier).toBe('public');
    expect(jsonDoc['@type']).toContain('bp:BatteryPassV2');

    // Switching locale dynamically updates export status message without English leftover
    await act(async () => {
      findButtonByText(container, 'DE').click();
    });
    expect(container.textContent).toContain('lokal erstellt.');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('de');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it('handles all 4 CSV batch scenarios: dot-comma, EU semicolon+UTF-8, 7-row 5-SKU cap + waitlist modal, and malformed rows', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'CSV Batch Import').click();
    });

    // Dropzone button must clearly say Load (not duplicate Download)
    expect(container.textContent).toContain(TRANSLATIONS.en.batch.loadDemoCsvBtn);

    // (a) Valid dot-decimal comma-delimited CSV
    const validDotCsv = generateCsvTemplate({ includeDemoRows: true, delimiter: ',', decimalSeparator: '.' });
    await uploadCsvToBatchTab(container, createCsvFile('valid-dot-comma.csv', validDotCsv));
    expect(container.textContent).toContain('valid-dot-comma.csv');
    expect(container.textContent).toContain('Export Valid Batch ZIP (3/5)');

    await act(async () => {
      findButtonByText(container, 'Export Valid Batch ZIP (3/5)').click();
    });
    await flushMicrotasks();
    const batchZip = capturedBlobs[0]!;
    expect(batchZip.fileName).toBe('openbatterypass-batch-3sku.zip');
    const batchZipFiles = readZipEntries(new Uint8Array(await batchZip.blob.arrayBuffer())).map((e) => e.name);
    expect(batchZipFiles).toContain('batch-manifest.json');
    expect(batchZipFiles).toContain('demo-rv-ev-nmc811-2026-000142/carrier.svg');
    expect(batchZipFiles).toContain('demo-rv-ev-nmc811-2026-000142/index.html');

    // (b) Valid European comma-decimal semicolon-delimited CSV with UTF-8 umlauts & CJK
    const utf8Ev = structuredClone(DEMO_EV_NMC_PASSPORT);
    utf8Ev.generalProductInfo.manufacturerName = 'Müller Speichertechnik GmbH (DEMO)';
    utf8Ev.generalProductInfo.manufacturingPlantName = '宁德新能源电池工厂 — 产线 (DEMO)';
    const utf8Lmt = structuredClone(DEMO_LMT_LFP_PASSPORT);
    utf8Lmt.generalProductInfo.manufacturerName = 'Énergie Mobilité SAS (DEMO)';
    const euCsv = `\uFEFF${exportPassportsToCsv([utf8Ev, utf8Lmt], {
      delimiter: ';',
      decimalSeparator: ',',
      headerFormat: 'path',
    })}`;
    await uploadCsvToBatchTab(container, createCsvFile('valid-eu-semicolon.csv', euCsv));
    expect(container.textContent).toContain('";"');
    expect(container.textContent).toContain('Export Valid Batch ZIP (2/5)');

    // Also verify Label PDF transliterates French diacritics cleanly without '?'
    const frPdfText = new TextDecoder().decode(generateLabelPdf(utf8Lmt));
    expect(frPdfText).toContain('Energie Mobilite SAS \\(DEMO\\)');

    // (c) 7-row CSV triggers 5-SKU free cap truncation notice and Pro CLI $79 waitlist dialog
    const sevenSkus = Array.from({ length: 7 }, (_, i) => {
      const p = structuredClone(DEMO_INDUSTRIAL_BESS_PASSPORT);
      p.generalProductInfo.batteryUniqueIdentifier = `DEMO-CAP-SKU-${String(i + 1).padStart(3, '0')}`;
      return p;
    });
    const sevenRowCsv = exportPassportsToCsv(sevenSkus, { delimiter: ',', decimalSeparator: '.' });
    await uploadCsvToBatchTab(container, createCsvFile('seven-rows.csv', sevenRowCsv));
    expect(container.textContent).toContain(
      'Input contains 7 rows. Browser preview processed the first 5 SKUs per the free browser cap.',
    );
    expect(container.textContent).toContain('Export Valid Batch ZIP (5/5)');

    await act(async () => {
      findButtonByText(container, '$79 Pro Local CLI Waitlist').click();
    });
    expect(document.body.textContent).toContain(TRANSLATIONS.en.modals.waitlistTitle);
    expect(document.body.textContent).toContain('Join $79 Pro Local CLI Waitlist');

    const waitlistLink = Array.from(document.body.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Join $79 Pro Local CLI Waitlist'),
    );
    expect(waitlistLink?.getAttribute('href')).toBe('https://tally.so/r/Nq0k90');

    const bulkSetupLink = Array.from(container.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Need bulk setup?'),
    );
    expect(bulkSetupLink?.getAttribute('href')).toBe('https://tally.so/r/Nq0k90');

    const reportBugLink = Array.from(container.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Report Bug / GitHub Issues'),
    );
    expect(reportBugLink?.getAttribute('href')).toBe(
      'https://github.com/realrohitchauhan/openbatterypass-studio/issues',
    );

    await act(async () => {
      findButtonByText(document.body, 'Close').click();
    });

    // (d) Malformed CSV displays header & row-level error details cleanly
    const parsed = parseCsvText(validDotCsv);
    const headers = [...parsed.headers];
    const rows = parsed.rows.map((r) => [...r]);
    rows[1]![headers.indexOf('generalProductInfo.batteryWeightKg')] = 'not-a-number';
    rows[2]![headers.indexOf('circularityRecycledContent.dismantlingManualUrl')] = '';
    const malformedCsv = [
      headers.join(','),
      ...rows.map((row) =>
        row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(','),
      ),
    ].join('\n');

    await uploadCsvToBatchTab(container, createCsvFile('malformed.csv', malformedCsv));
    expect(container.textContent).toContain('[BP-GEN-13] — Row 3:');
    expect(container.textContent).toContain('[Row 4] [BP-CIR-06]');

    // Also verify switching to DE/FR/ZH translates UI & units natively
    await act(async () => {
      findButtonByText(container, 'Spec Editor (92)').click();
    });
    await act(async () => {
      findButtonByText(container, 'DEMO — EV Battery Pack').click();
    });
    await act(async () => {
      findButtonByText(container, 'Performance, Durability & Dynamic State').click();
      findButtonByText(container, 'ZH').click();
    });
    expect(document.documentElement.lang).toBe('zh');
    expect(container.textContent).toContain('次循环');
    expect(container.textContent).not.toContain('已全部通过校验');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it('catches runtime errors in WorkbenchErrorBoundary and copies diagnostics locally without sending externally', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Bomb = () => {
      throw new Error('Simulated runtime crash');
    };

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WorkbenchErrorBoundary t={TRANSLATIONS.en}>
          <Bomb />
        </WorkbenchErrorBoundary>,
      );
    });

    expect(container.textContent).toContain('[BP-UI-ERR] — Simulated runtime crash');
    expect(container.textContent).toContain('Report Bug / GitHub Issues');

    await act(async () => {
      findButtonByText(container, 'Copy Error Details').click();
    });
    await flushMicrotasks();

    expect(clipboardCalls[0]).toContain('Simulated runtime crash');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
  });

  it('rejects ambiguous single 3-digit comma numbers like 1,000 in SpecEditor with BP-NUM-01 instead of mutating to 1', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'DEMO — EV Battery Pack').click();
    });
    await act(async () => {
      findButtonByText(container, 'Performance, Durability & Dynamic State').click();
    });

    const capInput = container.querySelector('#field-BP-PRF-01') as HTMLInputElement;
    expect(capInput).toBeInstanceOf(HTMLInputElement);

    await act(async () => {
      capInput.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      setNativeInputValue(capInput, '1,000');
      capInput.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    });

    expect(container.textContent).toContain('[BP-NUM-01]');
    expect(capInput.value).toBe('1,000');
  });

  it('displays BP-EXP-02 error when batch ZIP export fails instead of failing silently', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'CSV Batch Import').click();
    });

    const csv = exportPassportsToCsv([DEMO_EV_NMC_PASSPORT]);
    await uploadCsvToBatchTab(container, createCsvFile('batch.csv', csv));

    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => {
      throw new Error('Simulated ZIP failure');
    });

    await act(async () => {
      findButtonByText(container, 'Export Valid Batch ZIP (1/5)').click();
    });
    await flushMicrotasks();

    expect(container.textContent).toContain('[BP-EXP-02]');
    expect(container.textContent).toContain('Simulated ZIP failure');
  });

  it('persists SpecEditor draft to localStorage across remounts and clears it on Clear', async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'DEMO — EV Battery Pack').click();
    });

    const modelInput = container.querySelector('#field-BP-GEN-02') as HTMLInputElement;
    expect(modelInput).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      setNativeInputValue(modelInput, 'Persisted-Model-2026');
    });
    await flushMicrotasks();

    await act(async () => {
      root?.unmount();
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushMicrotasks();

    const restoredInput = container.querySelector('#field-BP-GEN-02') as HTMLInputElement;
    expect(restoredInput.value).toBe('Persisted-Model-2026');

    await act(async () => {
      findButtonByText(container, 'Clear').click();
    });
    await flushMicrotasks();

    expect(container.textContent).toContain('0 / 71 mandatory');
    expect(window.localStorage.getItem('obp_studio_draft_v1')).toBeNull();
  });
});
