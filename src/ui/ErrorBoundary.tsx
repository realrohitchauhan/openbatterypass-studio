import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, RotateCcw } from 'lucide-react';
import type { TranslationBundle } from '@/i18n/types.ts';
import { STUDIO_CONFIG } from './config.ts';
import { copyToClipboard } from './download.ts';

interface ErrorBoundaryProps {
  readonly t: TranslationBundle;
  readonly onReset?: () => void;
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
  readonly errorStack: string;
  readonly componentStack: string;
  readonly copied: boolean;
}

export class WorkbenchErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorStack: '',
    componentStack: '',
    copied: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || String(error),
      errorStack: error.stack ?? '',
      copied: false,
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({
      errorMessage: error.message || String(error),
      errorStack: error.stack ?? '',
      componentStack: info.componentStack ?? '',
    });
  }

  private handleCopyDetails = async (): Promise<void> => {
    const payload = [
      `OpenBatteryPass Studio — Local Diagnostic Snapshot`,
      `Timestamp: ${new Date().toISOString()}`,
      `Error: ${this.state.errorMessage}`,
      this.state.errorStack ? `\nStack:\n${this.state.errorStack}` : '',
      this.state.componentStack ? `\nComponent Stack:\n${this.state.componentStack}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const ok = await copyToClipboard(payload);
    if (ok) {
      this.setState({ copied: true });
      window.setTimeout(() => {
        this.setState({ copied: false });
      }, 2000);
    }
  };

  private handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      errorStack: '',
      componentStack: '',
      copied: false,
    });
    this.props.onReset?.();
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { t } = this.props;

    return (
      <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-8 flex items-center justify-center">
        <div
          role="alert"
          className="w-full max-w-2xl rounded-md border border-[#E2E8F0] border-l-4 border-l-[#DC2626] bg-white p-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="size-4 text-[#DC2626] mt-0.5 shrink-0" strokeWidth={1.75} />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h1 className="text-sm font-semibold text-[#0F172A]">
                  {t.errorBoundary.title}
                </h1>
                <p className="mt-1 text-xs text-[#475569]">{t.errorBoundary.description}</p>
              </div>

              <pre className="mono-code max-h-48 overflow-auto rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#0F172A] whitespace-pre-wrap break-words">
                {`[BP-UI-ERR] — ${this.state.errorMessage || 'Runtime exception'}`}
                {this.state.errorStack ? `\n${this.state.errorStack}` : ''}
              </pre>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void this.handleCopyDetails();
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#0D635C]"
                >
                  {this.state.copied ? (
                    <Check className="size-3.5" strokeWidth={1.75} />
                  ) : (
                    <Copy className="size-3.5" strokeWidth={1.75} />
                  )}
                  <span>
                    {this.state.copied ? t.errorBoundary.copiedDetails : t.errorBoundary.copyDetails}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <RotateCcw className="size-3.5" strokeWidth={1.75} />
                  <span>{t.errorBoundary.resetWorkbench}</span>
                </button>

                <a
                  href={STUDIO_CONFIG.githubIssuesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                >
                  <span>{t.errorBoundary.reportBug}</span>
                  <ExternalLink className="size-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
