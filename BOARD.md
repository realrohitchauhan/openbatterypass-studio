# BOARD.md — OpenBatteryPass Studio Delivery Board

| Ticket | ID | Scope | Owner | Status | Primary Deliverables |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **#1** | `T0` | Bootstrap, Control Docs, Foundation Schema & Samples | Rohit | `DONE` | Vite+React+TS+Tailwind+shadcn scaffold, CI, `AGENTS.md`, `SPEC.md`, `BOARD.md`, `HANDOFF.md`, `src/core/types.ts`, `src/core/samples.ts`, `tests/core/schema.test.ts` |
| **#2** | `C1` | Core Validator & Tier Projection Engine | Rohit | `TODO` | `src/core/validator.ts`, `tests/core/validator.test.ts` |
| **#3** | `C2` | GS1 Digital Link QR & Data Matrix Carrier Engine | Rohit | `TODO` | `src/core/gs1.ts`, `tests/core/gs1.test.ts` |
| **#4** | `C3` | Client-Side CSV Batch Importer & Compiler | Rohit | `TODO` | `src/core/csv-importer.ts`, `tests/core/csv-importer.test.ts` |
| **#5** | `C4` | JSON-LD Serializer, Static ZIP & PDF Label Exporter | Rohit | `TODO` | `src/core/jsonld.ts`, `src/core/static-exporter.ts`, `tests/core/export.test.ts` |
| **#6** | `U1` | Tool-First Workbench Shell & 5-State Chrome | DR | `TODO` | `src/ui/**` workbench layout, top bar, SKU selector, sample loader |
| **#7** | `U2` | 8-Category Dense Passport Editor & Tier Badges | DR | `TODO` | `src/ui/**` 92-attribute tabular editor, inline `[Field ID]` diagnostics |
| **#8** | `U3` | Mobile Public/Tiered Preview & Export Drawer | DR | `TODO` | `src/ui/**` mobile passport frame, JSON-LD/ZIP/PDF/QR downloads |
| **#9** | `U4` | i18n (`en`/`de`/`fr`/`zh`), CSV UI & Commercial CTAs | DR | `TODO` | `src/i18n/**`, CSV upload mapper UI, Consulting & Pro CLI ($79) CTAs |
| **#10** | `Q1+Q2` | End-to-End QA Suite & Public Documentation | DR / Shared | `TODO` | `tests/e2e/**`, production `README.md` |
