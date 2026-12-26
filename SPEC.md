# SPEC.md — OpenBatteryPass Studio Technical Specification

## 1. Objective

**OpenBatteryPass Studio** is a 100% client-side EU Digital Battery Passport workbench and CSV-to-Passport compiler built for Regulation (EU) 2023/1542 (Annex XIII), targeting the **18 February 2027** mandatory compliance deadline for:
- Electric Vehicle (EV) batteries (`EV`)
- Light Means of Transport (LMT) batteries (`LMT`)
- Industrial batteries with a capacity greater than 2 kWh (`INDUSTRIAL_GT_2KWH`)

Users can inspect, author, validate, preview by Annex XIII access tier, and export compliant passport packages (JSON-LD, GS1 Digital Link QR/Data Matrix labels, static HTML passport bundle ZIP, and printable PDF carrier labels) without uploading proprietary BOM or supply-chain data to any server.

## 2. Regulatory & Standards Baseline

- **Legal Mandate:** Regulation (EU) 2023/1542, Articles 7, 8, 10, 13, 39, 48–52, 77–78, and **Annex XIII** (effective **18 February 2027**).
- **European Commission Guidance v2.0:** **71 mandatory data points** tracked explicitly via `mandatory: true` in the field registry and enforced as required fields in `BatteryPassportSchema`.
- **BatteryPass-Ready Data Model v2.0 (DIN DKE SPEC 99100 alignment):** **92 total attributes** (71 mandatory + 21 recommended/extended attributes) organized into **8 categories**:
  1. `generalProductInfo` — General Product & Manufacturer Information (16 attributes; 14 mandatory, 2 optional)
  2. `labelsCertifications` — Labels, Symbols & Conformity Documentation (9 attributes; 7 mandatory, 2 optional)
  3. `carbonFootprint` — Carbon Footprint & Performance Class (11 attributes; 9 mandatory, 2 optional)
  4. `supplyChainDueDiligence` — Supply Chain Due Diligence & Responsible Sourcing (9 attributes; 6 mandatory, 3 optional)
  5. `materialComposition` — Battery Materials, Chemistry & Hazardous Substances (12 attributes; 9 mandatory, 3 optional)
  6. `circularityRecycledContent` — Circularity, Recycled Content & End-of-Life (15 attributes; 12 mandatory, 3 optional)
  7. `performanceDurability` — Performance, Durability & Dynamic State (16 attributes; 11 mandatory, 5 optional)
  8. `passportGovernance` — Passport Interoperability & Governance Metadata (4 attributes; 3 mandatory, 1 optional)
- **Standardization Series:** **EN 18216–18223** (Digital Battery Passport data carriers, interoperability, carbon footprint declarations, due diligence, and circularity metrics).
- **Annex XIII Access Tiers:** Every single one of the 92 attributes carries an explicit access tier:
  - `public` — Accessible to any natural or legal person scanning the QR code (Annex XIII, Point 1)
  - `legitimate_interest` — Restricted to repairers, remanufacturers, second-life operators, and recyclers (Annex XIII, Points 2 & 4)
  - `authorities` — Restricted to market surveillance authorities, the European Commission, and notified bodies (Annex XIII, Points 2 & 3)

## 3. Core Engine Architecture (`src/core/`)

All core engine logic lives exclusively under `src/core/` with comprehensive unit tests under `tests/core/`:

| Module | Ticket | Responsibility |
| :--- | :--- | :--- |
| `src/core/types.ts` | `#1 T0` | Strict TypeScript interfaces, Zod schemas, 8 categories, 92 field descriptors (`id`, `path`, `accessTier`, `mandatory`, `legalBasis`, `unit`), and 71-mandatory registry contract. |
| `src/core/samples.ts` | `#1 T0` | Three complete, realistic `DEMO`-tagged sample passports: EV NMC Pack, LMT LFP E-Bike Pack, and Industrial >2 kWh LFP/Stationary Pack. |
| `src/core/validator.ts` | `#2 C1` | Actionable field-level validator emitting `[Field ID] - Failed / Expected / Fix` diagnostics, per-category readiness scores, and Annex XIII tier filtering/projection. |
| `src/core/gs1.ts` | `#3 C2` | GS1 Digital Link URI compiler & parser (ISO/IEC 15459 / AI `(01)`, `(21)`, `(10)`), plus deterministic SVG QR Code and GS1 Data Matrix matrix generation. |
| `src/core/csv-importer.ts` | `#4 C3` | Client-side RFC-4180 CSV parser & batch compiler mapping flat/multi-row CSV BOM templates into validated `BatteryPassport` records (free tier enforced at max 5 SKUs in browser UI). |
| `src/core/jsonld.ts` | `#5 C4` | BatteryPass / JSON-LD `@context` serializer producing standards-aligned semantic passport payloads with optional access-tier projection. |
| `src/core/static-exporter.ts` | `#5 C4` | Client-side static HTML passport micro-site ZIP packager and printable EU QR/Data Matrix label PDF generator. |

## 4. Internationalization (`src/i18n/`)

- Supported locales: **`en`** (English), **`de`** (German), **`fr`** (French), **`zh`** (Simplified Chinese).
- All category headers, regulatory field labels, validation error templates, and export instructions must be localizable without altering core `Field ID` codes (`BP-GEN-01` .. `BP-GOV-04`).

## 5. Monetization & Commercial Boundaries

- **Browser Free Tier:** Fully featured client-side studio and CSV batch compiler free for up to **5 SKUs** per batch.
- **Unobtrusive Hooks (UI Ticket U4):**
  1. **Bulk Setup Consulting CTA:** Subtle industrial footer/toolbar link for OEMs migrating >50 SKUs or ERP/PLM integrations.
  2. **Pro Batch CLI Waitlist ($79):** Waitlist capture / info modal for high-volume headless CI/CD batch compilation beyond the 5-SKU browser limit (implemented purely client-side / static waitlist link without violating zero-backend telemetry rules).
