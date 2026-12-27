# BOARD.md — OpenBatteryPass Studio Execution Queue

## Ownership & Branch Rules
- Account 1 (`Rohit`) owns `src/core/**` and `tests/core/**` (Core logic track).
- Account 2 (`DR`) owns `src/ui/**`, `src/i18n/**`, `public/**`, and `tests/e2e/**` (UI & QA track).
- One GitHub Issue = One PR = One fresh Remote Agent run.

## Foundation (Sequential First — Unblocks Both Tracks)
- [x] **#1 T0 [Acc 1]** `src/core/types.ts` & `src/core/samples.ts`: Zod schema (92 attributes, 8 categories, 3 access tiers) + 3 `DEMO` sample packs + `tests/core/schema.test.ts`. Merge FIRST.

## Parallel Build Track
### Account 1 (`src/core/**`)
- [x] **#2 C1** `src/core/validator.ts`: EU Guidance v2.0 (71 mandatory fields) validator, tier check, completeness score + unit tests.
- [x] **#3 C2** `src/core/gs1.ts`: GS1 Digital Link URI, GTIN check-digit math, SVG/PNG QR + ISO/IEC 16022 Data Matrix generators + unit tests.
- [x] **#4 C3** `src/core/csv-importer.ts`: Client-side CSV parser (`.` / `,` decimals, `;` / `,` delimiters, UTF-8) with row-level errors + unit tests.
- [x] **#5 C4** `src/core/jsonld.ts` & `src/core/static-exporter.ts`: JSON-LD serializer, self-contained HTML+JSON-LD ZIP bundle, print-ready Label PDF + unit tests.

### Account 2 (`src/ui/**`, `src/i18n/**`)
- [x] **#6 U1** Tool-first workbench shell (`#0F766E` accent, `IBM Plex`, zero hero), `Runs locally in browser` status, 1-click sample loader, footer `Report Bug` + `Copy Error Details` error boundary.
- [x] **#7 U2** 8-category left checklist, compact center spec editor (3-tier outline tags, `tabular-nums`), live completeness bar, 5-state validation feedback.
- [x] **#8 U3** Right live mobile passport card, GS1 QR/Data Matrix label preview, and 3 export buttons (`Label PDF`, `Static ZIP`, `JSON-LD`) + mobile tab collapse.
- [x] **#9 U4** Native `en`/`de`/`fr`/`zh` locales, CSV drag-drop batch screen (5-SKU free cap warning), and unobtrusive Consulting / Pro CLI ($79 waitlist) hooks.

## Final QA & Release
- [x] **#10 Q1+Q2** (`/swarm` optional) Full E2E verification, DE/ZH overflow check, Network tab zero-upload audit, offline ZIP test checklist, and production `README.md` with live `pages.dev` URL.
