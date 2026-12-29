# OpenBatteryPass Studio

Client-side EU Battery Passport workbench, validator, and CSV-to-Static-Site compiler aligned with Regulation (EU) 2023/1542.

Live deployment: https://openbatterypass-studio.pages.dev  
Scannable Demo Passport (`BavariaDrive LMT`): https://openbatterypass-studio.pages.dev/demo/01/04260912340021/21/DEMO-BD-LMT-008914

![OpenBatteryPass Studio Workbench Preview](docs/preview.png)

## Why It Exists

Under **Regulation (EU) 2023/1542 (Article 77 & Annex XIII)**, electric vehicle (`EV`), light means of transport (`LMT`), and industrial (`> 2 kWh`) batteries placed on the EU market require a machine-readable digital battery passport linked via a physical 2D data carrier starting **18 February 2027**.

Many SMB battery manufacturers, pack assemblers, and EU importers store bill-of-material, carbon footprint, and supplier due-diligence data in ERP exports or spreadsheets—not SaaS clouds. OpenBatteryPass Studio provides an offline-capable, **zero-backend** compiler that validates specifications and builds self-hosted static passport bundles (`id.company.com`) entirely inside browser memory without transmitting proprietary product data to external servers.

## Capabilities

| Area | Scope & Implementation |
| :--- | :--- |
| **Regulatory Data Model** | **92 attributes** across **8 categories** aligned with BatteryPass-Ready Data Model v2.0 and EN 18216–18223 (`BP-GEN-01` through `BP-GOV-04`). |
| **Mandatory Audit** | Real-time validation of all **71 mandatory EU Commission Guidance v2.0** points, cross-field physical constraints (voltage envelope, carbon footprint stage sum, mass balance), and `[Field/Rule ID] — What failed. Expected: X. Fix: Y.` diagnostics. |
| **Annex XIII Access Tiers** | Explicit attribute-level separation and live projection across `public`, `legitimate_interest`, and `authorities` tiers. |
| **2D Data Carriers** | GS1 Digital Link URI parser/compiler (`/01/{GTIN}/21/{SERIAL}`), Modulo-10 check-digit validation (`GTIN-8`/`12`/`13`/`14`), and pure-TypeScript **QR Code (ISO/IEC 18004)** and **Data Matrix ECC 200 (ISO/IEC 16022, GS1 FNC1)** SVG/PNG renderers. |
| **European CSV Batch Importer** | Client-side RFC-4180 parser supporting comma (`,`) and European semicolon (`;`) delimiters, dot (`.`) and comma (`,`) decimals, UTF-8 BOM, umlauts, CJK characters, and row-level diagnostics (`maxRows = 5` free browser cap). |
| **Client-Side Exports** | **Label PDF** (`105×74 mm` thermal label and `A4` layout with vector crossed-out wheeled bin symbol, CE mark, and 2D carrier), **Static ZIP** (`index.html`, `passport.jsonld`, `carrier.svg`, `carrier.png`, `label.pdf`, `manifest.json`), and **JSON-LD** (W3C VC / BatteryPass v2.0). |
| **Built-In DEMO Fixtures** | One-click `DEMO` sample packs covering `EV` (`NMC811 · 77.4 kWh`), `LMT` (`LFP · 0.72 kWh`), and `Industrial >2 kWh` (`LFP · 15.36 kWh`). |
| **Native Localization** | Complete UI and 92-attribute labels in `en`, `de`, `fr`, and `zh` with self-hosted `IBM Plex Sans` / `IBM Plex Mono` fonts and CJK fallback. |

## Architecture & Privacy Guarantee

All parsing, Zod schema validation, Reed-Solomon 2D matrix generation, PDF 1.4 vector rendering, and PKZIP archiving run locally inside the browser tab (`src/core/**`):

- **Zero backend APIs & zero uploads:** Product specifications, supplier origin lists, and CSV files never leave the browser.
- **Zero telemetry & zero remote CDNs:** No analytics SDKs, error-reporting beacons, or remote font CDNs (`@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` are bundled locally).
- **Local error recovery:** Unexpected UI failures render a local error boundary with `Copy Error Details` (clipboard-only, never auto-sent) and a manual `Report Bug / GitHub Issues` link.

### Browser Memory Boundary (5-SKU Cap vs. Large Catalogs)

In-browser static ZIP compilation holds rendered HTML, JSON-LD, vector PDFs, SVG strings, and uncompressed PNG bitmaps simultaneously in tab RAM. To prevent browser tab out-of-memory crashes on large ERP exports:

- The browser batch exporter processes and packages up to **5 SKUs per ZIP batch** (`FREE_TIER_MAX_SKUS = 5`).
- Larger catalogs can be split into `<= 5`-SKU CSV files in the browser or compiled via the planned local CLI workflow.

## Local Development & Verification

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Run the full finite verification pipeline (`typecheck`, `lint`, `test`, `build`):

```bash
npm run verify
```

Individual scripts defined in `package.json`:

- `npm run typecheck` — `tsc --noEmit` across `src/`, `tests/`, and `vite.config.ts`
- `npm run lint` — `eslint .`
- `npm test` — `vitest run` (core schema, validator, GS1, CSV, export, i18n, and workbench E2E suites)
- `npm run build` — `tsc -b && vite build` outputting static assets to `dist/`

## Bug Reporting, Bulk Setup & Pro Local CLI

Because this application runs with **zero telemetry and zero error tracking**, user-reported issues are the primary signal for edge cases:

- **Report bugs or specification gaps:** [GitHub Issues](https://github.com/realrohitchauhan/openbatterypass-studio/issues)
- **Bulk 500+ SKU onboarding or 1,000+ SKU Pro Local CLI ($79 one-time waitlist):** [Submit Inquiry / Join Waitlist](https://tally.so/r/Nq0k90) (default endpoints in `src/ui/config.ts`, overridable via `VITE_ISSUES_URL`, `VITE_CONSULTING_URL`, and `VITE_PRO_CLI_WAITLIST_URL`).
