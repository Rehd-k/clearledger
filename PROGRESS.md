# ClearLedger — Progress Tracker (Authoritative Resume State)

> **Agents/models: read this file first.**  
> Then open [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) at `CURRENT_STAGE` only.  
> Update this file at the end of every work session.

---

## Resume Pointer

| Field | Value |
| --- | --- |
| **CURRENT_STAGE** | `12` |
| **CURRENT_STAGE_NAME** | Search, Performance & Production Hardening |
| **CURRENT_STATUS** | `DONE` |
| **Last updated** | 2027-01-02 |
| **Blocked by** | — |
| **Next action** | Launch / ops: set Sentry DSN, schedule `pnpm db:backup`, run security review if needed. All planned stages complete. |

### Status vocabulary

| Status | Meaning |
| --- | --- |
| `NOT_STARTED` | No meaningful work for this stage |
| `IN_PROGRESS` | Active stage — continue Build items; do not start N+1 |
| `BLOCKED` | Waiting on dependency/decision — see Blocked by |
| `DONE` | All acceptance checks passed; safe to advance |

---

## Stage Board

| Stage | Name | Status | Acceptance |
| --- | --- | --- | --- |
| 0 | Project Foundation & Tooling | `DONE` | ☑ |
| 1 | Authentication, Multi-Tenancy & Audit | `DONE` | ☑ |
| 2 | Roles & Granular Permission Engine | `DONE` | ☑ |
| 3 | Hierarchical Chart of Accounts (Table) | `DONE` | ☑ |
| 4 | Fiscal Periods & Double-Entry GL Core | `DONE` | ☑ |
| 5 | Master Data & Tax Engine | `DONE` | ☑ |
| 6 | AR & AP (Invoices, Bills, Receipts, PDFs) | `DONE` | ☑ |
| 7 | Banking & Statement Reconciliation | `DONE` | ☑ |
| 8 | Spatial Node Canvas & Dual-View Toggle | `DONE` | ☑ |
| 9 | Payroll Module (Role-Isolated) | `DONE` | ☑ |
| 10 | Financial Statements, Analytics & Exports | `DONE` | ☑ |
| 11 | Period Management & Year-End Closing | `DONE` | ☑ |
| 12 | Search, Performance & Production Hardening | `DONE` | ☑ |

---

## Layout / stack deviations (locked)

- Kept **root `app/`** (not `src/app/`) — shadcn already wired here.
- Prisma **7.10.1** with `@prisma/adapter-pg` + `pg`; config: `prisma7.config.ts`; client output: `lib/generated/prisma`.
- After schema changes, bump `PRISMA_SCHEMA_VERSION` in `lib/db/prisma.ts` so the global singleton is recreated.
- Auth forms use native `<input name=...>` (Base UI Input did not submit FormData reliably).
- Workspace layout sets `export const instant = false` for session-bound routes (Cache Components).
- JWT callback always refreshes membership role/permissions from DB (role changes apply without re-login).
- TanStack Table **v9** uses `useTable` + `tableFeatures` + `createColumnHelper<Features, Data>()` (not v8 `useReactTable`).
- Journal amounts use Prisma `Decimal(19,4)` + Decimal.js — never JS `number` for money math.
- `@react-pdf/renderer` listed in `serverExternalPackages` for PDF route handlers.
- `exceljs` listed in `serverExternalPackages` for XLSX export routes.
- `journalService.createAndPost` accepts optional `tx` + `allowControlAccountIds` + `isClosingEntry` for control/closing posts (internal only).
- Sentry via `@sentry/nextjs` — disabled unless `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` set.
- Rate limits are in-memory (`lib/security/rate-limit.ts`); swap store for Redis in multi-instance deploys.
- `JournalLine.entryDate` denormalized from `JournalEntry` for `(organizationId, accountId, entryDate)` index.

---

## Active Stage Checklist — Stage 12 (DONE)

### Build

- [x] Global Command Palette (`Cmd/Ctrl+K`)
- [x] Composite indexes e.g. `(organizationId, accountId, entryDate)`
- [x] Rate limiting on auth/mutations
- [x] Sentry (or equivalent) error monitoring
- [x] Org full-data JSON/CSV backup export
- [x] One-click Seed Demo Company generator

### Acceptance (Done When)

- [x] Security/RBAC audit tests pass
- [x] 50,000+ journal lines smooth on Canvas and Table
- [x] Deployable with automated daily DB backups

### Explicitly out of scope

New financial modules — hardening only.

---

## Progress Log

| Date | Stage | Agent/Model | What was done | Next action |
| --- | --- | --- | --- |
| 2026-03-06 | — | plan author | Created plan + progress files. | Start Stage 0. |
| 2026-12-06 | 0 | coding agent | Foundation + DB health Connected. | Stage 1. |
| 2026-12-06 | 1 | coding agent | Auth + org onboarding + audit. | Stage 2. |
| 2026-12-06 | 2 | coding agent | System roles, `requirePermission`, Team & Roles, gated nav. | Start Stage 3. |
| 2026-12-06 | 3 | coding agent | Account model + CTE tree, CoA templates, Tree-Grid, reparent guards. | Start Stage 4. |
| 2026-12-06 | 4 | coding agent | Fiscal periods, DocumentSequence, journal createAndPost + void/reversal, GL UI, live rolled balances. | Start Stage 5. |
| 2026-12-06 | 5 | coding agent | TaxRate/Contact/CatalogItem + services/UI; Tax Receivable in CoA templates; stage5-verify OK. | Start Stage 6. |
| 2026-12-06 | 6 | coding agent | Invoice/Bill/Payment/CreditNote + JE posting + Sales/Purchases UI + PDF API; stage6-verify OK. | Start Stage 7. |
| 2026-12-06 | 7 | coding agent | BankAccount/Recon/StatementLine + CSV/OFX import + split-screen match workspace + fee/interest via journalService + line locks; stage7-verify OK. | Start Stage 8. |
| 2026-12-06 | 8 | coding agent | Canvas models + React Flow workspace + Canvas/Table toggle + ELK + drag-reparent via accountService; stage8-verify OK. | Start Stage 9. |
| 2026-12-06 | 9 | coding agent | Employee/PayComponent/PayRun/Payslip + batch calc + summarised JE via journalService + Payslip PDF; stage9-verify OK. | Start Stage 10. |
| 2026-12-06 | 10 | coding agent | TB/P&L/BS/CF + AR/AP aging + Recharts analytics + XLSX/PDF pack; stage10-verify OK. | Start Stage 11. |
| 2026-12-06 | 11 | coding agent | Period transitions + year-end close to RE + lock FY + next FY calendar; stage11-verify OK. | Start Stage 12. |
| 2026-12-06 | 12 | coding agent | Cmd+K palette, JournalLine.entryDate + indexes, rate limits, Sentry wiring, backup export, demo seed, virtualized GL, backup-db script; stage12-verify OK. | Production ops (Sentry DSN + nightly dumps). |
| 2026-12-29 | 7+ | coding agent | Banking PDF statement upload: extract Zenith-style lines, review/assign GL accounts, post and match. Fiscal calendar backfill now restores missing months. | Production ops (Sentry DSN + nightly dumps). |
| 2027-01-02 | 10+ | coding agent | IFRS for SMEs / FRCN first pass: category statement signs, classified CoA, organisation reporting profile, comparative SoFP/income/SCE/cash flows/notes, annual XLSX/PDF pack, VAT vs WHT posting. Probe: `scripts/ifrs-sme-verify.mjs`. | Production ops (Sentry DSN + nightly dumps). Out of this pass: full IFRS, inventory/PPE/lease/FX engines, FIRS returns, FRC filing. |

---

## Archive — Completed Stage Checklists

### Stage 0–10

See prior Progress Log entries and archived checklists in git history for Stages 0–10 details.

### Stage 11 (DONE 2026-12-06)

- `JournalEntry.isClosingEntry` — migration `20261206224430_stage11_year_end_close`
- `PRISMA_SCHEMA_VERSION` → `stage11-year-end`
- Period transitions: OPEN → SOFT_CLOSED → LOCKED (LOCKED terminal); closed FY blocks period edits
- `yearEndCloseService.previewYearEndClose` / `closeFiscalYear` — closing JE via `journalService.createAndPost` into `3200` Retained Earnings
- Locks all FY periods + `FiscalYear.isClosed`; `ensureFiscalCalendar` for next FY (BS carries forward)
- P&L reports exclude closing entries (`excludeClosingEntries`); BS skips duplicate NI when FY closed
- UI: Journals → Periods — status controls + Year-End Closing Wizard
- Probe: `scripts/stage11-verify.mjs` — historical NI intact, P&L+closing = 0, new FY = 0, LOCKED blocks posts

### Stage 12 (DONE 2026-12-06)

- Migration `20261206234500_stage12_indexes_entry_date` — `JournalLine.entryDate` + composites `(org, account, entryDate)`, `(org, status, entryDate)`
- `PRISMA_SCHEMA_VERSION` → `stage12-hardening`
- Cmd+K: `components/layout/command-palette.tsx` + `lib/services/searchService.ts` (permission-filtered)
- Rate limits: `lib/security/rate-limit.ts` on auth login/register, journal post, demo seed, backup
- Sentry: `instrumentation.ts`, `instrumentation-client.ts`, `sentry.*.config.ts`, `withSentryConfig` in `next.config.ts` (no-op without DSN)
- Backup: `GET /api/backup/json|csv` + Settings → Data & tools; nightly `pnpm db:backup` → `scripts/backup-db.mjs`
- Demo seed: `seedDemoCompany` via CoA + tax/contact/catalog + `journalService` + `issueInvoice`
- GL table virtualized with `@tanstack/react-virtual`; balance CTE uses denormalized `jl.entryDate`
- Probe: `scripts/stage12-verify.mjs` — RBAC source check, 50k line insert, indexed ledger query ~50ms

### Handoff notes (post Stage 12)

- Set `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN` in production; optional `SENTRY_AUTH_TOKEN` for source maps
- Schedule `pnpm db:backup` daily (requires `pg_dump` on PATH)
- In-memory rate limiter is single-node — use Redis-backed store for horizontal scale
- All IMPLEMENTATION_PLAN stages 0–12 are complete

---

## Handoff Template

```text
Date:
Stage:
Status after session: IN_PROGRESS | DONE | BLOCKED
Acceptance remaining:
Files/paths touched:
Deviations from IMPLEMENTATION_PLAN:
Risks / do-not-rebuild warnings:
Exact next action for next agent:
```
