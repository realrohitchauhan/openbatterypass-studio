# AGENTS.md — OpenBatteryPass Studio Engineering & UI Contract

## 1. Repository Ownership Boundaries

Strict file ownership prevents merge conflicts across parallel agents:

| Account | Role | Owned Paths | Restricted Paths |
| :--- | :--- | :--- | :--- |
| **Rohit** | Core Engine & Bootstrap Agent | `src/core/**`, `tests/core/**` | Must NOT create or modify `src/ui/**`, `src/i18n/**`, `public/**`, `tests/e2e/**` |
| **DR** | UI, i18n & E2E QA Agent | `src/ui/**`, `src/i18n/**`, `public/**`, `tests/e2e/**` | Must NOT modify `src/core/**` or `tests/core/**` |

- Shared root configuration (`package.json`, `tsconfig*.json`, `eslint.config.js`, `BOARD.md`, `HANDOFF.md`) requires explicit coordination logged in `HANDOFF.md`.
- Every PR must target `main` using a descriptive personal branch (e.g., `rohit/t0-bootstrap`, `rohit/c1-validator`, `dr/u1-workbench`).

## 2. Privacy & Zero-Backend Invariant

- **100% Client-Side Execution:** All Zod validation, GS1 Digital Link encoding, CSV compilation, JSON-LD serialization, static ZIP assembly, and PDF label generation run strictly in the browser (or deterministic unit test runtime).
- **Zero Server Uploads:** Never send battery passport payloads, CSVs, BOM compositions, or company identifiers to any external API or backend endpoint.
- **Zero Telemetry / Analytics:** No cookies, no tracking pixels, no third-party analytics scripts, no phone-home calls.

## 3. Anti-Slop & Anti-Fake-Green Engineering Rules

- **No Stubs or Placeholders:** Zero `// TODO`, `// FIXME`, `throw new Error("not implemented")`, or mocked validators. Every schema rule, error path, and fixture must be genuine and deterministic.
- **Strict Test Integrity:** Never delete, skip (`it.skip`, `describe.skip`), or weaken assertions to force a green build. If a test fails, fix the implementation or the invalid fixture.
- **Finite Commands Only:** Only run finite, non-interactive commands (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run verify`). Never leave background dev servers or file watchers running after a task ends.
- **Clean TypeScript:** Strict mode, zero `any` escapes, zero unused locals/parameters, zero ESLint suppressions without technical justification.

## 4. UI Craft Contract (Mandatory for Account DR)

### Entry & Layout Philosophy
- **Tool-First `/` Entry:** Launch directly into the Battery Passport Compliance Workbench on `/`.
- **Prohibited Marketing Patterns:** No marketing hero banner, no 3-card feature grid, no decorative gradients, no floating blobs, no glassmorphism, and **zero emojis** anywhere in UI copy or labels.
- **Light Mode Default:** Crisp industrial daylight palette:
  - Canvas / Surfaces: `#FFFFFF` (primary panels) and `#F8FAFC` (app chrome / secondary backgrounds)
  - Borders: `1px solid` hairline dividers (`#E2E8F0`), zero heavy drop shadows
  - Radius: `4px–6px` crisp technical corners
  - Density: `32px–36px` compact table/form rows for high-throughput compliance authoring
- **Primary Accent:** `#0F766E` (Deep Industrial Teal) for primary actions, active tabs, and valid compliance badges.
- **Typography:**
  - UI & Labels: `IBM Plex Sans`
  - Identifiers, Field IDs, GS1 URIs, Metrics, Units: `IBM Plex Mono` with `font-variant-numeric: tabular-nums`
- **Voice & Tone:** Dry, factual, audit-grade microcopy aligned with Regulation (EU) 2023/1542 terminology.

### Required 5 UI States
Every interactive workflow (passport editor, CSV batch compiler, preview/export drawer) must handle all 5 states cleanly:
1. **Empty State:** Explicit zero-data prompt with 1-click sample loaders (`DEMO` EV NMC Pack, LMT LFP E-Bike Pack, Industrial >2 kWh Pack).
2. **Loading State:** Deterministic progress indicator for CSV parsing, ZIP packaging, or PDF label rendering.
3. **Actionable Error State:** Structured diagnostics using the exact contract:
   `[Field ID] - Failed: <what failed> / Expected: <constraint> / Fix: <concrete remediation>`
4. **Success State:** Explicit pass count (e.g., `71/71 mandatory Guidance v2.0 points verified; 92/92 BatteryPass v2.0 schema valid`) and unlocked export artifacts.
5. **Overflow & Responsive Resilience:** Layout must gracefully support long German (`de`) and Chinese (`zh`) technical strings without clipping, horizontal scroll leakage, or broken mobile preview frames.
