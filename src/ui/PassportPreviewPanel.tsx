import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  FileText,
  Loader2,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import {
  generateDataMatrix,
  generateQrMatrix,
  parseGs1DigitalLinkUri,
  type BitMatrix,
} from '@/core/gs1.ts';
import { serializePassportJsonLd } from '@/core/jsonld.ts';
import {
  checkPdfLabelTextSupport,
  exportStaticPassportZip,
  generateLabelPdf,
} from '@/core/static-exporter.ts';
import {
  ACCESS_TIERS,
  type AccessTier,
  type BatteryPassport,
  type DataCarrierType,
} from '@/core/types.ts';
import { projectPassportByAccessTier, type ValidationReport } from '@/core/validator.ts';
import { formatMessage, type TranslationBundle } from '@/i18n/index.ts';
import { copyToClipboard, formatByteSize, triggerBrowserDownload } from './download.ts';
import { getDraftFieldValue, sanitizeSlug, type PassportDraft } from './passport-state.ts';
import { TierTag } from './TierTag.tsx';

interface PassportPreviewPanelProps {
  readonly t: TranslationBundle;
  readonly draft: PassportDraft | null;
  readonly report: ValidationReport | null;
  readonly onChangeCarrierType: (carrierType: DataCarrierType) => void;
}

function BitMatrixSvg({
  matrix,
  title,
}: {
  readonly matrix: BitMatrix;
  readonly title: string;
}) {
  const quiet = matrix.kind === 'qr_code' ? 4 : 2;
  const modPx = 5;
  const totalCols = matrix.cols + quiet * 2;
  const totalRows = matrix.rows + quiet * 2;
  const width = totalCols * modPx;
  const height = totalRows * modPx;

  const pathCommands: string[] = [];
  for (let r = 0; r < matrix.rows; r += 1) {
    for (let c = 0; c < matrix.cols; c += 1) {
      if (matrix.modules[r * matrix.cols + c]) {
        const x = (c + quiet) * modPx;
        const y = (r + quiet) * modPx;
        pathCommands.push(`M${x} ${y}h${modPx}v${modPx}h-${modPx}z`);
      }
    }
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={title}
      data-carrier={matrix.kind}
      data-version={matrix.versionLabel}
      className="mx-auto block size-36 max-w-full"
    >
      <title>{title}</title>
      <rect width={width} height={height} fill="#FFFFFF" />
      <path d={pathCommands.join('')} fill="#0F172A" />
    </svg>
  );
}

function SeparateCollectionMark({ label }: { readonly label: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6 shrink-0 text-[#0F172A]"
      fill="none"
      aria-label={label}
    >
      <rect x="6" y="6" width="12" height="12" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 6H19" stroke="currentColor" strokeWidth="1.5" />
      <rect x="15" y="18" width="2.5" height="2" stroke="currentColor" strokeWidth="1.2" />
      <path d="M4 21H20" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 4L21 20M21 4L3 20" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function PassportPreviewPanel({
  t,
  draft,
  report,
  onChangeCarrierType,
}: PassportPreviewPanelProps) {
  const [viewerTier, setViewerTier] = useState<AccessTier>('public');
  const [copiedUri, setCopiedUri] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportInfo, setExportInfo] = useState<{ file: string; sizeBytes: number } | null>(null);
  const [exportError, setExportError] = useState<string>('');

  const isPassportValid = Boolean(draft && report?.isValid);
  const validPassport = isPassportValid ? (draft as unknown as BatteryPassport) : null;

  const rawCarrierType = getDraftFieldValue(draft, 'passportGovernance.dataCarrierType');
  const carrierType: DataCarrierType =
    rawCarrierType === 'data_matrix' ? 'data_matrix' : 'qr_code';

  const rawDigitalLink = getDraftFieldValue(draft, 'passportGovernance.gs1DigitalLinkUri');
  const digitalLinkUri = typeof rawDigitalLink === 'string' ? rawDigitalLink.trim() : '';

  const parsedLink = useMemo(() => {
    if (!digitalLinkUri) {
      return null;
    }
    try {
      return parseGs1DigitalLinkUri(digitalLinkUri);
    } catch {
      return null;
    }
  }, [digitalLinkUri]);

  const carrierResult = useMemo<{ matrix: BitMatrix | null; error: string | null }>(() => {
    if (!parsedLink || !parsedLink.isCheckDigitValid) {
      return { matrix: null, error: null };
    }
    try {
      const matrix =
        carrierType === 'data_matrix'
          ? generateDataMatrix(digitalLinkUri, false)
          : generateQrMatrix(digitalLinkUri, 'M');
      return { matrix, error: null };
    } catch (err) {
      return {
        matrix: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [carrierType, digitalLinkUri, parsedLink]);

  const projection = useMemo(() => {
    if (!validPassport) {
      return null;
    }
    return projectPassportByAccessTier(validPassport, viewerTier);
  }, [validPassport, viewerTier]);

  const handleCopyUri = async () => {
    if (!digitalLinkUri) {
      return;
    }
    const ok = await copyToClipboard(digitalLinkUri);
    if (ok) {
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    }
  };

  const runExport = (kind: 'pdf' | 'pdf_a4' | 'zip' | 'jsonld') => {
    if (!validPassport) {
      return;
    }
    setIsExporting(true);
    setExportError('');
    setExportInfo(null);

    window.setTimeout(() => {
      try {
        const slug = sanitizeSlug(validPassport.generalProductInfo.batteryUniqueIdentifier);
        if (kind === 'pdf' || kind === 'pdf_a4') {
          const pageSize = kind === 'pdf_a4' ? 'a4' : 'label_105x74';
          const pdfBytes = generateLabelPdf(validPassport, { pageSize, carrierType });
          const fileName = `${slug}-${pageSize}-label.pdf`;
          triggerBrowserDownload(pdfBytes, fileName, 'application/pdf');
          setExportInfo({ file: fileName, sizeBytes: pdfBytes.length });
        } else if (kind === 'zip') {
          const bundle = exportStaticPassportZip(validPassport, {
            accessTier: viewerTier,
            carrierType,
          });
          triggerBrowserDownload(bundle.zipBytes, bundle.fileName, 'application/zip');
          setExportInfo({ file: bundle.fileName, sizeBytes: bundle.zipBytes.length });
        } else {
          const jsonLd = serializePassportJsonLd(validPassport, {
            accessTier: viewerTier,
            pretty: true,
          });
          const fileName = `${slug}-${viewerTier}.jsonld`;
          triggerBrowserDownload(jsonLd, fileName, 'application/ld+json;charset=utf-8');
          setExportInfo({
            file: fileName,
            sizeBytes: new TextEncoder().encode(jsonLd).length,
          });
        }
      } catch (err) {
        setExportError(
          `[BP-EXP-01] — ${err instanceof Error ? err.message : String(err)}. Expected: Valid compliant BatteryPassport artifact. Fix: Verify all required fields and GS1 URI.`,
        );
      } finally {
        setIsExporting(false);
      }
    }, 0);
  };

  // Extract live card values (supporting partial drafts too)
  const modelName = String(getDraftFieldValue(draft, 'generalProductInfo.batteryModelName') ?? '—');
  const uid = String(getDraftFieldValue(draft, 'generalProductInfo.batteryUniqueIdentifier') ?? '—');
  const manufacturer = String(
    getDraftFieldValue(draft, 'generalProductInfo.manufacturerName') ?? '—',
  );
  const category = getDraftFieldValue(draft, 'generalProductInfo.batteryCategory');
  const eori = getDraftFieldValue(draft, 'generalProductInfo.economicOperatorId');
  const ratedEnergy = getDraftFieldValue(draft, 'performanceDurability.ratedEnergyKwh');
  const nominalV = getDraftFieldValue(draft, 'performanceDurability.nominalVoltageV');
  const weightKg = getDraftFieldValue(draft, 'generalProductInfo.batteryWeightKg');
  const chemistry = getDraftFieldValue(draft, 'materialComposition.batteryChemistry');
  const cfpPerKwh = getDraftFieldValue(draft, 'carbonFootprint.carbonFootprintPerKwhKgCo2e');
  const cfpClass = getDraftFieldValue(draft, 'carbonFootprint.carbonFootprintPerformanceClass');
  const soh = getDraftFieldValue(draft, 'performanceDurability.stateOfHealthPct');
  const separateCollection =
    getDraftFieldValue(draft, 'labelsCertifications.separateCollectionSymbol') === true;
  const cePresent = getDraftFieldValue(draft, 'labelsCertifications.ceMarkingPresent') === true;

  const canSeeLegit = viewerTier === 'legitimate_interest' || viewerTier === 'authorities';
  const canSeeAuthorities = viewerTier === 'authorities';

  return (
    <aside className="flex flex-col gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
          {t.preview.heading}
        </h2>
        <TierTag tier={viewerTier} t={t} />
      </div>

      {/* Viewer Access Tier Switcher */}
      <div className="rounded-sm border border-[#E2E8F0] bg-white p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
          <span>{t.preview.viewerTierLabel}</span>
          {projection && (
            <span className="mono-code whitespace-nowrap tabular-nums">
              {t.preview.visibleCountLabel}: {projection.visibleFieldCount} ·{' '}
              {t.preview.redactedCountLabel}: {projection.redactedFieldCount}
            </span>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
          {ACCESS_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setViewerTier(tier)}
              aria-pressed={viewerTier === tier}
              className={`min-h-[28px] flex-1 basis-auto rounded-[3px] px-2 py-1 text-center text-[11px] font-medium leading-tight whitespace-nowrap ${
                viewerTier === tier
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {t.enums.accessTiers[tier]}
            </button>
          ))}
        </div>
      </div>

      {/* Live Mobile Passport Preview Card */}
      <section className="rounded-md border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-2 bg-[#0F766E] px-3 py-2 text-white">
          <div className="min-w-0">
            <div className="mono-code text-[10px] opacity-90 truncate">
              {t.preview.mobileCardTitle}
            </div>
            <div className="text-xs font-semibold truncate">{modelName}</div>
          </div>
          <span className="mono-code shrink-0 rounded-sm border border-white/40 px-1.5 py-0.5 text-[10px] font-semibold">
            {category === 'INDUSTRIAL_GT_2KWH'
              ? 'IND >2KWH'
              : typeof category === 'string'
                ? category
                : '—'}
          </span>
        </div>

        {!draft ? (
          <div className="p-3 text-xs text-[#475569]">
            <div className="font-semibold text-[#0F172A]">{t.preview.noPassportTitle}</div>
            <p className="mt-1 leading-relaxed">{t.preview.noPassportBody}</p>
          </div>
        ) : (
          <div className="p-3 space-y-2.5">
            <div>
              <div className="mono-code text-[11px] text-[#475569] break-all">{uid}</div>
              <div className="text-xs font-medium text-[#0F172A] break-words">{manufacturer}</div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-PRF-02']}</div>
                <div className="mono-code font-semibold text-[#0F172A] tabular-nums">
                  {typeof ratedEnergy === 'number' ? `${ratedEnergy} kWh` : '—'}
                </div>
              </div>
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-PRF-03']}</div>
                <div className="mono-code font-semibold text-[#0F172A] tabular-nums">
                  {typeof nominalV === 'number' ? `${nominalV} V` : '—'}
                </div>
              </div>
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-GEN-13']}</div>
                <div className="mono-code font-semibold text-[#0F172A] tabular-nums">
                  {typeof weightKg === 'number' ? `${weightKg} kg` : '—'}
                </div>
              </div>
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-MAT-01']}</div>
                <div className="mono-code font-semibold text-[#0F172A]">
                  {typeof chemistry === 'string' ? chemistry : '—'}
                </div>
              </div>
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-CFP-01']}</div>
                <div className="mono-code font-semibold text-[#0F172A] tabular-nums">
                  {typeof cfpPerKwh === 'number'
                    ? `${cfpPerKwh} kgCO2e (${String(cfpClass ?? '—')})`
                    : '—'}
                </div>
              </div>
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5">
                <div className="text-[10px] text-[#475569]">{t.fields['BP-PRF-11']}</div>
                <div className="mono-code font-semibold text-[#0F172A] tabular-nums">
                  {canSeeLegit
                    ? typeof soh === 'number'
                      ? `${soh}%`
                      : '—'
                    : `[${t.preview.redactedCountLabel}]`}
                </div>
              </div>
            </div>

            {canSeeAuthorities && (
              <div className="rounded-sm border border-[#C7D2FE] bg-[#EEF2FF]/40 px-2.5 py-1.5 text-[11px]">
                <span className="text-[#4338CA] font-medium">{t.fields['BP-GEN-09']}: </span>
                <span className="mono-code text-[#0F172A]">
                  {typeof eori === 'string' ? eori : '—'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2">
              <div className="flex items-center gap-2">
                {separateCollection && <SeparateCollectionMark label={t.fields['BP-LBL-01']} />}
                {cePresent && (
                  <span className="mono-code rounded-sm border border-[#0F172A] px-1.5 py-0.5 text-xs font-bold text-[#0F172A]">
                    CE
                  </span>
                )}
              </div>
              <span className="mono-code text-[10px] text-[#475569]">v2.0.0</span>
            </div>
          </div>
        )}
      </section>

      {/* GS1 Digital Link URI & QR vs ISO/IEC 16022 Data Matrix */}
      <section className="rounded-md border border-[#E2E8F0] bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <QrCode className="size-3.5 text-[#0F766E]" strokeWidth={1.75} />
            <span>{t.preview.carrierHeading}</span>
          </div>
          {carrierResult.matrix && (
            <span className="mono-code text-[10px] text-[#475569]">
              {carrierResult.matrix.versionLabel}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
          <button
            type="button"
            onClick={() => onChangeCarrierType('qr_code')}
            aria-pressed={carrierType === 'qr_code'}
            className={`min-h-[28px] rounded-[3px] px-2 py-1 text-center text-[11px] font-medium leading-tight ${
              carrierType === 'qr_code'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {t.preview.carrierQr}
          </button>
          <button
            type="button"
            onClick={() => onChangeCarrierType('data_matrix')}
            aria-pressed={carrierType === 'data_matrix'}
            className={`min-h-[28px] rounded-[3px] px-2 py-1 text-center text-[11px] font-medium leading-tight ${
              carrierType === 'data_matrix'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {t.preview.carrierDataMatrix}
          </button>
        </div>

        <div className="rounded-sm border border-[#E2E8F0] bg-white p-3">
          {carrierResult.matrix ? (
            <BitMatrixSvg
              matrix={carrierResult.matrix}
              title={`GS1 ${carrierType} — ${digitalLinkUri}`}
            />
          ) : (
            <div className="py-4 text-center text-[11px] text-[#475569]">
              {carrierResult.error ?? t.preview.carrierUnavailable}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#475569]">
              {t.preview.digitalLinkLabel}
            </span>
            {parsedLink && (
              <span
                className={`mono-code inline-flex items-center gap-1 text-[10px] font-medium ${
                  parsedLink.isCheckDigitValid ? 'text-[#059669]' : 'text-[#DC2626]'
                }`}
              >
                {parsedLink.isCheckDigitValid ? (
                  <CheckCircle2 className="size-3" strokeWidth={1.75} />
                ) : (
                  <ShieldAlert className="size-3" strokeWidth={1.75} />
                )}
                <span>
                  {parsedLink.isCheckDigitValid ? t.preview.gtinValid : t.preview.gtinInvalid}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-stretch gap-1.5">
            <div className="mono-code min-w-0 flex-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[11px] text-[#0F172A] break-all">
              {digitalLinkUri || '—'}
            </div>
            <button
              type="button"
              disabled={!digitalLinkUri}
              onClick={() => {
                void handleCopyUri();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#CBD5E1] bg-white px-2.5 text-[11px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copiedUri ? (
                <Check className="size-3.5 text-[#059669]" strokeWidth={1.75} />
              ) : (
                <Copy className="size-3.5" strokeWidth={1.75} />
              )}
              <span>{copiedUri ? t.preview.copiedUri : t.preview.copyUri}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3 Export Buttons (Label PDF, Static ZIP, JSON-LD) */}
      <section className="rounded-md border border-[#E2E8F0] bg-white p-3 space-y-2.5">
        <div className="text-xs font-semibold text-[#0F172A]">{t.preview.exportsHeading}</div>

        {!isPassportValid && (
          <p className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-[11px] text-[#475569]">
            {t.preview.exportRequiresValid}
          </p>
        )}

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
          <button
            type="button"
            disabled={!isPassportValid || isExporting}
            onClick={() => runExport('pdf')}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-sm bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#0D635C] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <FileText className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.preview.exportPdf}</span>
            </span>
            <span className="mono-code text-[10px] opacity-90 shrink-0">105×74mm</span>
          </button>

          <button
            type="button"
            disabled={!isPassportValid || isExporting}
            onClick={() => runExport('zip')}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-sm border border-[#0F766E] bg-white px-3 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Archive className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.preview.exportZip}</span>
            </span>
            <span className="mono-code text-[10px] shrink-0">HTML+LD</span>
          </button>

          <button
            type="button"
            disabled={!isPassportValid || isExporting}
            onClick={() => runExport('jsonld')}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-sm border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <FileCode2 className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.preview.exportJsonLd}</span>
            </span>
            <span className="mono-code text-[10px] text-[#475569] shrink-0">v2.0.0</span>
          </button>
        </div>

        {isPassportValid && (
          <button
            type="button"
            disabled={isExporting}
            onClick={() => runExport('pdf_a4')}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F766E] hover:underline disabled:opacity-50"
          >
            <FileText className="size-3" strokeWidth={1.75} />
            <span>{t.preview.exportPdfA4}</span>
          </button>
        )}

        {isExporting && (
          <div className="flex items-center gap-1.5 text-[11px] text-[#475569]">
            <Loader2 className="size-3.5 animate-spin text-[#0F766E]" strokeWidth={1.75} />
            <span>{t.preview.generatingArtifact}</span>
          </div>
        )}

        {validPassport && checkPdfLabelTextSupport(validPassport).hasUnsupportedChars && (
          <div className="mono-code rounded-sm border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#B45309] break-words">
            [BP-PDF-01] — Non-Latin (CJK) characters detected in{' '}
            {checkPdfLabelTextSupport(validPassport).affectedFields.join(', ')}. Label PDF cannot be
            generated for this text; the ZIP is exported without it. HTML and JSON-LD keep the full text.
          </div>
        )}

        {exportInfo && (
          <div className="mono-code rounded-sm border border-[#A7F3D0] bg-white px-2.5 py-1.5 text-[11px] text-[#059669] break-all">
            {formatMessage(t.preview.lastExportStatus, {
              file: exportInfo.file,
              size: formatByteSize(exportInfo.sizeBytes),
            })}
          </div>
        )}

        {exportError && (
          <div className="mono-code rounded-sm border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] text-[#DC2626] break-words">
            {exportError}
          </div>
        )}
      </section>
    </aside>
  );
}
