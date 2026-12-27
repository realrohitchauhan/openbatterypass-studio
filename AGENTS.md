# AGENTS.md — Engineering, Anti-Slop & UI Craft Contract

## 1. Execution, Ownership & Handoff Protocol

Strict file ownership prevents merge conflicts across parallel agents:

| Account | Role | Owned Paths | Restricted Paths |
| :--- | :--- | :--- | :--- |
| **Rohit** | Core Engine & Bootstrap Agent | `src/core/**`, `tests/core/**` | Must NOT create or modify `src/ui/**`, `src/i18n/**`, `public/**`, `tests/e2e/**` |
| **DR** | UI, i18n & E2E QA Agent | `src/ui/**`, `src/i18n/**`, `public/**`, `tests/e2e/**` | Must NOT modify `src/core/**` or `tests/core/**` |

- **BEFORE writing code:** Read `SPEC.md`, `BOARD.md`, and `HANDOFF.md`. Inspect the assigned GitHub Issue.
- Stay strictly inside files owned by the assigned ticket. Do NOT refactor unrelated modules.
- Shared root configuration (`package.json`, `tsconfig*.json`, `eslint.config.js`, `BOARD.md`, `HANDOFF.md`) requires explicit coordination logged in `HANDOFF.md`.
- Every PR must target `main` using a descriptive branch (e.g., `rohit/t0-bootstrap`, `rohit/c1-validator`, `core`, `dr/u1-workbench`).
- **BEFORE opening a PR:** Update `BOARD.md` status and append a concise factual entry to `HANDOFF.md` (Ticket, Files Changed, Exact Verify Output, Known Edge Cases).

## 2. Privacy & Zero-Backend Invariant

- All parsing, validation, QR/Data Matrix rendering, PDF generation, and ZIP export MUST execute locally in the browser (or future local CLI).
- NO backend APIs, NO server file uploads, NO external analytics/telemetry SDKs, NO remote font CDNs that leak requests if self-hosted assets are available.
- Include a visible `Report Bug / GitHub Issues` link and a `Copy Error Details` button on error boundaries (without sending data automatically).

## 3. Anti-AI-Slop & Anti-Fake-Green Rules

- NO `// TODO`, NO `// FIXME`, NO mocked validators, NO stubbed pass responses, NO placeholder exports.
- **FORBIDDEN:** deleting, skipping (`test.skip`, `it.skip`, `describe.skip`), commenting out, or weakening existing test assertions to turn CI green.
- Every validation check must reference the exact EU Battery Reg 2023/1542 Annex XIII / Guidance v2.0 field ID and include both passing and failing unit tests.
- Run ONLY finite, non-interactive commands (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run verify`, `vitest run`). Do NOT leave hanging watch processes or dev servers running.
- Clean TypeScript: strict mode, zero `any` escapes, zero unused locals/parameters, zero ESLint suppressions without technical justification.

## 4. UI Craft Rules (Anti-AI-Template Contract)

- **Tool-First Entry:** The `/` route MUST open directly into the working workbench (top toolbar + dropzone/editor + 1-click realistic sample loader). NO marketing hero banners, NO 3-column feature-icon cards, NO fake testimonials, NO pricing cards above the workbench.
- **Flat, Dense, Industrial Surfaces:** Light mode default (`#FFFFFF` / `#F8FAFC`). Use crisp `1px` neutral borders (`#E2E8F0`) for hierarchy instead of drop shadows. NO gradients, NO glow blobs, NO glassmorphism, NO purple/pink accents. Border radius strictly `4px–6px` (`rounded-sm` / `rounded-md`). Compact row heights (`32px–36px`) and tight spacing (`4/8/12/16px` grid).
- **Typography & Numbers:** Use `IBM Plex Sans` (with native CJK fallback for `zh`) for UI and `IBM Plex Mono` / `JetBrains Mono` for GTINs, serials, field IDs, and JSON-LD. Apply `font-variant-numeric: tabular-nums` and right-align numeric columns.
- **Restrained Color:** At least 90% of viewport stays neutral white/slate. Use ONLY this repo's assigned accent (`#0F766E` Deep Industrial Teal) for primary actions and active tabs. Status uses small dots, thin left borders, or muted outline tags — never bright filled badge soup.
- **Zero Emojis & Motion Restraint:** NO emojis anywhere in UI text or headings. Use `16px` `lucide-react` icons (`strokeWidth={1.5–1.75}`) sparingly. NO spring/bounce animations, pulsing dots, or hover-scale cards (`<=120ms` opacity/border transitions only).
- **Dry Microcopy & Realistic Fixtures:** Terse factual labels. Ban fluff (`"Oops!"`, `"Awesome!"`, `"Seamlessly"`, `"Supercharge"`, `"Unlock"`). Clearly tag sample fixtures `DEMO` (realistic EU/Asian specs — never `Acme Corp` or `John Doe`). Errors must follow: `[Field/Rule ID] — What failed. Expected: X. Fix: Y.`

## 5. UI 5-State & Native Localization

- Every view handles 5 states:
  1. **Empty:** Explicit zero-data state with 1-click sample loader (`DEMO` EV NMC Pack, LMT LFP E-Bike Pack, Industrial >2 kWh Pack).
  2. **Loading:** Deterministic progress indicator for CSV parsing, ZIP packaging, or PDF label rendering.
  3. **Actionable Error:** Structured diagnostics following `[Field/Rule ID] — What failed. Expected: X. Fix: Y.` plus `Copy Error Details` / `Report Bug / GitHub Issues`.
  4. **Success:** Explicit pass count (e.g., `71/71 mandatory Guidance v2.0 points verified; 92/92 BatteryPass v2.0 schema valid`) and unlocked export artifacts.
  5. **Overflow:** Long German (`de`) strings, Chinese (`zh`) characters, and mobile preview viewport resilience without clipping or horizontal layout breakage.
- Zero untranslated English strings in `de`, `fr`, `zh` locales. Use official regulatory terms.

## 6. Quota & Scope Discipline

- Keep diffs minimal and scoped to the single assigned GitHub Issue. If `SPEC.md` is ambiguous, stop and document the ambiguity in the PR instead of guessing.
