import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  FREE_TIER_MAX_SKUS,
  generateCsvTemplate,
  importPassportsFromCsv,
  type CsvImportResult,
  type DecimalSeparatorMode,
} from '@/core/csv-importer.ts';
import {
  createZipArchive,
  exportStaticPassportZip,
  readZipEntries,
  type ZipInputEntry,
} from '@/core/static-exporter.ts';
import { formatMessage, type TranslationBundle } from '@/i18n/index.ts';
import { formatByteSize, triggerBrowserDownload } from './download.ts';
import { coerceDraftRecordForInput, sanitizeSlug, type PassportDraft } from './passport-state.ts';

interface CsvBatchTabProps {
  readonly t: TranslationBundle;
  readonly onLoadRowIntoEditor: (draft: PassportDraft) => void;
  readonly onOpenWaitlistModal: (detectedRows?: number) => void;
}

export function CsvBatchTab({
  t,
  onLoadRowIntoEditor,
  onOpenWaitlistModal,
}: CsvBatchTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [decimalMode, setDecimalMode] = useState<DecimalSeparatorMode>('auto');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [batchResult, setBatchResult] = useState<CsvImportResult | null>(null);
  const [lastCsvText, setLastCsvText] = useState<string | null>(null);
  const [lastFileName, setLastFileName] = useState<string>('');
  const [exportInfo, setExportInfo] = useState<{ file: string; sizeBytes: number } | null>(null);
  const [fileError, setFileError] = useState<string>('');

  const runCsvImport = (csvText: string, fileName: string, mode: DecimalSeparatorMode) => {
    setIsProcessing(true);
    setExportInfo(null);
    setFileError('');
    setLastCsvText(csvText);
    window.setTimeout(() => {
      try {
        const result = importPassportsFromCsv(csvText, {
          decimalMode: mode,
          maxRows: FREE_TIER_MAX_SKUS,
        });
        setBatchResult(result);
        setLastFileName(fileName);
      } catch (err) {
        setFileError(
          `[BP-CSV-00] — ${err instanceof Error ? err.message : String(err)}. Expected: Valid UTF-8 CSV file. Fix: Export template CSV and re-import.`,
        );
      } finally {
        setIsProcessing(false);
      }
    }, 0);
  };

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      runCsvImport(text, file.name, decimalMode);
    } catch (err) {
      setFileError(
        `[BP-CSV-00] — ${err instanceof Error ? err.message : String(err)}. Expected: Readable local UTF-8 CSV file. Fix: Check file permissions and retry.`,
      );
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleDownloadTemplate = (includeDemoRows: boolean) => {
    const csv = generateCsvTemplate({
      includeDemoRows,
      headerFormat: 'path',
      delimiter: ',',
      decimalSeparator: '.',
    });
    triggerBrowserDownload(
      csv,
      includeDemoRows
        ? 'openbatterypass-demo-3sku.csv'
        : 'openbatterypass-v2-blank-template.csv',
      'text/csv;charset=utf-8',
    );
  };

  const handleLoadDemoDirectly = () => {
    const csv = generateCsvTemplate({
      includeDemoRows: true,
      headerFormat: 'path',
      delimiter: ',',
      decimalSeparator: '.',
    });
    runCsvImport(csv, 'openbatterypass-demo-3sku.csv', decimalMode);
  };

  const handleExportBatchZip = () => {
    if (!batchResult || batchResult.validPassports.length === 0) {
      return;
    }
    setIsProcessing(true);
    setFileError('');
    window.setTimeout(() => {
      try {
        const cappedPassports = batchResult.validPassports.slice(0, FREE_TIER_MAX_SKUS);
        const entries: ZipInputEntry[] = [];
        const encoder = new TextEncoder();
        const usedDirs = new Set<string>();

        const batchManifest: Array<{
          sku: string;
          directory: string;
          gs1DigitalLinkUri: string;
        }> = [];

        for (let idx = 0; idx < cappedPassports.length; idx += 1) {
          const passport = cappedPassports[idx]!;
          const single = exportStaticPassportZip(passport, { accessTier: 'public' });
          const baseDir = sanitizeSlug(passport.generalProductInfo.batteryUniqueIdentifier);
          let dir = baseDir;
          if (usedDirs.has(dir)) {
            dir = `${baseDir}-${idx + 1}`;
          }
          usedDirs.add(dir);

          batchManifest.push({
            sku: passport.generalProductInfo.batteryUniqueIdentifier,
            directory: dir,
            gs1DigitalLinkUri: passport.passportGovernance.gs1DigitalLinkUri,
          });

          for (const subEntry of readZipEntries(single.zipBytes)) {
            entries.push({ name: `${dir}/${subEntry.name}`, bytes: subEntry.bytes });
          }
        }

        const manifestBytes = encoder.encode(
          `${JSON.stringify(
            {
              generatedInBrowser: true,
              freeBrowserSkuCap: FREE_TIER_MAX_SKUS,
              exportedCount: cappedPassports.length,
              passports: batchManifest,
            },
            null,
            2,
          )}\n`,
        );
        entries.push({ name: 'batch-manifest.json', bytes: manifestBytes });

        const zipBytes = createZipArchive(entries);
        const fileName = `openbatterypass-batch-${cappedPassports.length}sku.zip`;
        triggerBrowserDownload(zipBytes, fileName, 'application/zip');
        setExportInfo({ file: fileName, sizeBytes: zipBytes.length });
      } catch (err) {
        setFileError(
          `[BP-EXP-02] — ${err instanceof Error ? err.message : String(err)}. Expected: Valid batch ZIP archive. Fix: Inspect failing SKU rows and retry.`,
        );
      } finally {
        setIsProcessing(false);
      }
    }, 0);
  };

  return (
    <section className="space-y-3">
      {/* Header & Template Controls */}
      <div className="rounded-md border border-[#E2E8F0] bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">{t.batch.title}</h2>
            <p className="mt-0.5 text-xs text-[#475569]">{t.batch.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={t.batch.decimalSelectLabel}
              value={decimalMode}
              onChange={(e) => {
                const nextMode = e.target.value as DecimalSeparatorMode;
                setDecimalMode(nextMode);
                if (lastCsvText !== null) {
                  runCsvImport(lastCsvText, lastFileName || 'batch.csv', nextMode);
                }
              }}
              className="h-7 rounded-sm border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40"
            >
              <option value="auto">{t.batch.decimalAuto}</option>
              <option value="dot">{t.batch.decimalDot}</option>
              <option value="comma">{t.batch.decimalComma}</option>
            </select>

            <button
              type="button"
              onClick={() => handleDownloadTemplate(false)}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Download className="size-3.5" strokeWidth={1.75} />
              <span>{t.batch.downloadTemplateCsv}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadTemplate(true)}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-[#0F766E] bg-white px-2.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
            >
              <FileSpreadsheet className="size-3.5" strokeWidth={1.75} />
              <span>{t.batch.downloadDemoCsv}</span>
            </button>
          </div>
        </div>

        {/* Drag & Drop CSV Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-3 flex flex-col items-center justify-center rounded-sm border border-dashed px-4 py-6 text-center ${
            isDragging
              ? 'border-[#0F766E] bg-[#F0FDFA]'
              : 'border-[#CBD5E1] bg-[#F8FAFC]'
          }`}
        >
          <Upload className="size-5 text-[#0F766E]" strokeWidth={1.75} />
          <p className="mt-2 text-xs font-semibold text-[#0F172A]">{t.batch.dropzoneTitle}</p>
          <p className="mt-0.5 text-[11px] text-[#475569]">{t.batch.dropzoneHint}</p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleFile(file);
              }
              e.target.value = '';
            }}
          />

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#0D635C]"
            >
              <Upload className="size-3.5" strokeWidth={1.75} />
              <span>{t.batch.selectFileBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleLoadDemoDirectly}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <FileSpreadsheet className="size-3.5 text-[#0F766E]" strokeWidth={1.75} />
              <span>{t.batch.loadDemoCsvBtn}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5-SKU Free Browser Export Cap Notice & $79 Pro Local CLI Hook */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#FDE68A] border-l-2 border-l-[#D97706] bg-white px-3 py-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <Terminal className="size-3.5 text-[#D97706]" strokeWidth={1.75} />
            <span>{t.batch.freeCapTitle}</span>
          </div>
          <p className="text-xs text-[#475569]">{t.batch.freeCapNotice}</p>
          {batchResult?.truncatedByLimit && (
            <p className="mono-code text-[11px] font-medium text-[#B45309]">
              {formatMessage(t.batch.freeCapTruncated, {
                total: batchResult.totalRows,
                max: FREE_TIER_MAX_SKUS,
              })}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onOpenWaitlistModal(batchResult?.totalRows)}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm border border-[#0F766E] bg-white px-3 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
        >
          <Terminal className="size-3.5" strokeWidth={1.75} />
          <span>{t.batch.openWaitlistBtn}</span>
        </button>
      </div>

      {/* State 2: Deterministic Loading Indicator */}
      {isProcessing && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A]"
        >
          <Loader2 className="size-4 animate-spin text-[#0F766E]" strokeWidth={1.75} />
          <span>{t.batch.processingCsv}</span>
        </div>
      )}

      {fileError && (
        <div className="mono-code rounded-sm border border-[#FECACA] bg-white px-3 py-2 text-[11px] text-[#DC2626] break-words">
          {fileError}
        </div>
      )}

      {/* Batch Validation Results */}
      {!batchResult && !isProcessing && (
        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-4 text-center text-xs text-[#475569]">
          {t.batch.noCsvLoaded}
        </div>
      )}

      {batchResult && (
        <div className="space-y-3 rounded-md border border-[#E2E8F0] bg-white p-3">
          {/* Metrics Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[#475569]">
                {t.batch.summaryRows}
              </div>
              <div className="mono-code text-sm font-semibold text-[#0F172A] tabular-nums">
                {batchResult.totalRows}
              </div>
            </div>
            <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[#475569]">
                {t.batch.summaryValid}
              </div>
              <div className="mono-code text-sm font-semibold text-[#059669] tabular-nums">
                {batchResult.validCount}
              </div>
            </div>
            <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[#475569]">
                {t.batch.summaryErrors}
              </div>
              <div className="mono-code text-sm font-semibold text-[#DC2626] tabular-nums">
                {batchResult.errorRowCount}
              </div>
            </div>
            <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[#475569]">
                {t.batch.summaryDelimiter}
              </div>
              <div className="mono-code text-sm font-semibold text-[#0F172A]">
                {batchResult.delimiter === ';' ? '";"' : '","'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="mono-code text-[11px] text-[#475569]">{lastFileName}</span>
            <div className="flex flex-wrap items-center gap-2">
              {exportInfo && (
                <span className="mono-code text-[11px] text-[#059669]">
                  {formatMessage(t.preview.lastExportStatus, {
                    file: exportInfo.file,
                    size: formatByteSize(exportInfo.sizeBytes),
                  })}
                </span>
              )}
              <button
                type="button"
                disabled={batchResult.validPassports.length === 0 || isProcessing}
                onClick={handleExportBatchZip}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#0D635C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Archive className="size-3.5" strokeWidth={1.75} />
                <span className="tabular-nums">
                  {formatMessage(t.batch.exportBatchZip, {
                    count: Math.min(batchResult.validPassports.length, FREE_TIER_MAX_SKUS),
                    max: FREE_TIER_MAX_SKUS,
                  })}
                </span>
              </button>
            </div>
          </div>

          {/* Header-level CSV diagnostics */}
          {batchResult.headerErrors.length > 0 && (
            <div className="rounded-sm border border-[#FECACA] bg-[#FEF2F2]/40 p-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                <AlertCircle className="size-3.5" strokeWidth={1.75} />
                <span>{t.batch.headerErrorsTitle}</span>
              </div>
              <ul className="mt-1.5 space-y-1">
                {batchResult.headerErrors.map((err, idx) => (
                  <li
                    key={`hdr-${idx}`}
                    className="mono-code text-[11px] text-[#DC2626] break-words"
                  >
                    {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Dense Row-level Table */}
          {batchResult.rows.length > 0 && (
            <div className="overflow-x-auto rounded-sm border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                    <th className="px-2.5 py-2 text-right">{t.batch.colRow}</th>
                    <th className="px-2.5 py-2">{t.batch.colUid}</th>
                    <th className="px-2.5 py-2 text-right">{t.batch.colCompleteness}</th>
                    <th className="px-2.5 py-2">{t.batch.colStatus}</th>
                    <th className="px-2.5 py-2">{t.batch.colDiagnostics}</th>
                    <th className="px-2.5 py-2 text-right">{t.batch.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {batchResult.rows.map((row) => {
                    const rowSpecificErrors = row.errors.filter(
                      (err) => err.rowNumber === row.rowNumber,
                    );
                    const displayedErrors =
                      rowSpecificErrors.length > 0 ? rowSpecificErrors : row.errors;
                    return (
                      <tr key={row.rowNumber} className="align-top hover:bg-[#F8FAFC]">
                        <td className="mono-code px-2.5 py-2 text-right text-[#475569] tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="mono-code px-2.5 py-2 font-medium text-[#0F172A] break-all">
                          {row.batteryUniqueIdentifier ?? '—'}
                        </td>
                        <td className="mono-code px-2.5 py-2 text-right text-[#0F172A] tabular-nums">
                          {row.mandatoryCompleted}/{row.mandatoryTotal}
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 rounded-sm border border-[#A7F3D0] px-1.5 py-0.5 text-[11px] font-medium text-[#059669]">
                              <CheckCircle2 className="size-3" strokeWidth={1.75} />
                              <span>{t.batch.statusValid}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-sm border border-[#FECACA] px-1.5 py-0.5 text-[11px] font-medium text-[#DC2626]">
                              <AlertCircle className="size-3" strokeWidth={1.75} />
                              <span>{t.batch.statusInvalid}</span>
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 min-w-[240px]">
                          {displayedErrors.length === 0 && row.warnings.length === 0 ? (
                            <span className="mono-code text-[11px] text-[#059669] tabular-nums">0</span>
                          ) : (
                            <div className="space-y-1">
                              {displayedErrors.slice(0, 3).map((err, idx) => (
                                <div
                                  key={`e-${idx}`}
                                  className="mono-code text-[11px] text-[#DC2626] break-words"
                                >
                                  {err.message}
                                </div>
                              ))}
                              {displayedErrors.length > 3 && (
                                <div className="mono-code text-[10px] text-[#475569]">
                                  +{displayedErrors.length - 3}
                                </div>
                              )}
                              {row.warnings.slice(0, 2).map((warn, idx) => (
                                <div
                                  key={`w-${idx}`}
                                  className="mono-code flex items-start gap-1 text-[11px] text-[#B45309] break-words"
                                >
                                  <AlertTriangle className="size-3 mt-0.5 shrink-0" strokeWidth={1.75} />
                                  <span>{warn.message}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onLoadRowIntoEditor(coerceDraftRecordForInput(row.rawRecord))}
                            className="inline-flex h-7 items-center rounded-sm border border-[#CBD5E1] bg-white px-2 text-[11px] font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                          >
                            {t.batch.loadIntoEditor}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
