export interface StudioExternalConfig {
  readonly githubIssuesUrl: string;
  readonly consultingUrl: string;
  readonly proWaitlistUrl: string;
}

function readEnvUrl(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('mailto:')
    ) {
      return trimmed;
    }
  }
  return fallback;
}

export const STUDIO_CONFIG: StudioExternalConfig = {
  githubIssuesUrl: readEnvUrl(
    import.meta.env.VITE_ISSUES_URL,
    'https://github.com/realrohitchauhan/openbatterypass-studio/issues',
  ),
  consultingUrl: readEnvUrl(
    import.meta.env.VITE_CONSULTING_URL,
    'https://tally.so/r/Nq0k90',
  ),
  proWaitlistUrl: readEnvUrl(
    import.meta.env.VITE_PRO_CLI_WAITLIST_URL,
    'https://tally.so/r/Nq0k90',
  ),
};
