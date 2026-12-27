# SPEC.md — OpenBatteryPass Studio (EU Battery Regulation 2023/1542)

## Objective
100% client-side browser web app and CSV-to-Passport compiler helping SMB battery manufacturers and EU importers create, validate, and export EU Battery Passports ahead of the 18 Feb 2027 deadline, with zero backend uploads and zero SaaS lock-in.

## Regulatory Baseline
- EU Regulation (EU) 2023/1542 (Annex XIII).
- EU Commission Guidance v2.0 (71 mandatory data points).
- BatteryPass-Ready Data Model v2.0 (92 attributes across 8 categories).
- Standards alignment: EN 18216–18223 (data exchange/interop structure).
- Explicit 3-tier access separation on every field: `public`, `legitimate_interest`, `authorities`.

## UI Design Tokens & Archetype
- Archetype: Industrial Hardware Spec / Datasheet Editor.
- Surface: `#FFFFFF` canvas, `#F8FAFC` sidebar/panels, `#E2E8F0` `1px` borders.
- Accent: Deep Industrial Teal `#0F766E` (primary buttons, active tab/step).
- Semantics (dots/outline tags only): Valid `#059669`, Warning `#D97706`, Error `#DC2626`, Authorities tier `#4338CA`.
- Desktop layout: Top toolbar (title, `Runs locally in browser` indicator, `EN/DE/FR/ZH` switcher, `Load Sample` menu, `Need bulk setup?` link) · Left 8-category checklist + `X / 71 mandatory` progress bar · Center compact spec form / CSV dropzone · Right live mobile passport preview + GS1 QR/Data Matrix preview + 3 export buttons (`Label PDF`, `Static ZIP`, `JSON-LD`).
- Mobile layout: Collapse into 3 tabs (`Edit` | `Validate` | `Preview`).

## Core Modules (Strict Ownership)
- `src/core/types.ts` & `src/core/samples.ts`: Strict TS/Zod schema (92 attributes, 8 categories, 3 access tiers) + 3 realistic `DEMO`-tagged sample packs (EV Pack, E-Bike LMT Pack, Industrial >2 kWh Pack).
- `src/core/validator.ts`: Deterministic validator for all 71 mandatory fields, access-tier audit, completeness score, and `[Field ID] — Failed / Expected / Fix` messages.
- `src/core/gs1.ts`: GS1 Digital Link URI (`/01/{GTIN}/21/{SERIAL}`), GTIN check-digit validation, print-ready SVG/PNG QR & ISO/IEC 16022 Data Matrix carrier generators.
- `src/core/csv-importer.ts`: Client-side CSV parser handling both dot (`.`) and European comma (`,`) decimals, semicolon/comma delimiters, UTF-8 umlauts/CJK, and row-level validation errors.
- `src/core/jsonld.ts` & `src/core/static-exporter.ts`: JSON-LD serializer, self-contained mobile HTML + JSON-LD ZIP exporter (10-year static self-hosting on `id.company.com`), and print-ready compliance label PDF (separate collection symbol + GS1 carrier).
- `src/ui/` & `src/i18n/`: `shadcn/ui` workbench, 5-state views, browser-free batch cap notice (up to 5 SKUs exported in-browser free; larger batches point to Pro CLI waitlist), native `en`/`de`/`fr`/`zh` locales, error boundary with `Copy Error Details` + GitHub Issues link.

## Day-1 Monetization Hooks (Unobtrusive, Tool-First)
1. Toolbar/Footer CTA: `Bulk 500+ SKU setup or custom domain deployment?` -> external inquiry form/email link.
2. Batch Export Modal: Up to 5 SKUs browser ZIP export free; `1,000+ SKU Local CLI & White-Label Export ($79 one-time)` -> waitlist link.

## Known Technical Boundaries
- Large multi-thousand SKU CSV/ZIP exports may exhaust browser tab memory; clearly warn users above the safe browser batch threshold and recommend splitting batches or joining the CLI waitlist.
