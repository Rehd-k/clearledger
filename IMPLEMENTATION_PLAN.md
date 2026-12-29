# ClearLedger — Implementation Plan (Agent Source of Truth)

> Derived from **Accounting Canvas** product document.  
> This file is the **implementation** source of truth for agents/models.  
> The product document defines *what* to build; this plan defines *how to build it without breaking or rebuilding completed work*.

---

## 0. Agent Handoff Protocol (READ FIRST — EVERY SESSION)

Any agent picking up this project **must** follow this order before writing code:

1. Open [`PROGRESS.md`](./PROGRESS.md) — find `CURRENT_STAGE`, stage statuses, and the last completed acceptance check.
2. Open this file — jump to that stage’s section only. Do **not** re-scaffold earlier stages.
3. Verify the previous stage’s **Done When** criteria still hold (smoke-check only; do not rewrite).
4. Implement **only** the active stage’s Build list.
5. When the stage’s acceptance checks pass, update `PROGRESS.md` (status → `DONE`, advance `CURRENT_STAGE`, append Progress Log).
6. **Never advance to Stage N+1 until all Stage N acceptance checks pass.**
7. **Never rebuild** a `DONE` stage from scratch. Extend it; do not replace its data model, service contracts, or folder layout unless fixing a blocking bug — and document that fix in the Progress Log.

### Continuity Rules

| Rule | Meaning |
| --- | --- |
| Vertical slices only | Each stage ends deployable and testable. Next stage builds *on top*, not beside. |
| No premature UI | Do not build Canvas/Table/PDF UI before that stage’s data model, permissions, and double-entry invariants exist. |
| Shared services | Business math lives in `lib/services/*`. Canvas and Tables consume identical DTOs. |
| Tenant from session | Every service requires `ctx: { userId, organizationId, permissions }` — never trust client-passed tenant IDs. |
| Exact money | `Decimal(19,4)` / Prisma `Decimal` / Decimal.js — never JS `number` for money. |
| Immutability | Posted journals / issued invoices / finalised receipts are never deleted or silently edited — Void/Reversal or Credit/Debit Notes only. |
| Spatial ≠ financial | Canvas move/expand/connect mutates layout metadata only, unless drag-into-card reparent (audited `Account.parentId` change). |

### Resume Checklist (copy into Progress Log when starting work)

```text
[ ] Read PROGRESS.md CURRENT_STAGE
[ ] Confirmed previous stage DONE + acceptance still green
[ ] Scoped work to active stage Build items only
[ ] Will update PROGRESS.md before ending session
```

---

## 1. Product Vision & Core Principles

### Goal

A multi-tenant, multi-role, double-entry accounting platform rivalling Peachtree / Sage 50 for SMEs, with a dual interface:

- **Precision Tables:** High-density, keyboard-driven grids (TanStack Table) for rapid entry, bulk reconciliation, structured auditing.
- **Spatial Node Canvas:** Infinite React Flow workspace — accounts/invoices/cash flows as cards connected by typed “strings” (edges); click-to-expand rightward branching; drag-into-card hierarchical nesting.

### Non-Negotiable Accounting & Engineering Invariants

1. **Strict Double-Entry:** Every financial event → `JournalEntry` whose `JournalLine` rows satisfy `Σ baseDebit = Σ baseCredit`. Unbalanced writes rejected at service layer **and** DB transaction level.
2. **Exact Fixed-Point Math:** PostgreSQL `NUMERIC(19,4)` + Decimal.js / Prisma `Decimal` — never native JS floats for money.
3. **Immutability & Reversals:** Posted/issued/finalised documents never deleted or silently edited. Corrections via Void/Reversal or Credit/Debit Notes.
4. **Append-Only Audit Trail:** Every state-changing mutation → immutable `AuditLog` (actor, role, timestamp, entity, before/after JSON).
5. **Separation of Financial Truth vs Spatial Layout:** Layout mutations touch `CanvasNodeState` / `CanvasEdge` only; nesting via drag-into-card updates `Account.parentId` (audited).

---

## 2. Technology Stack & Architectural Decisions

| Layer | Selection | Architectural Rationale |
| --- | --- | --- |
| **Framework** | Next.js (App Router, TypeScript) | RSC for financial reports; Server Actions + Zod for type-safe mutations. **Read `node_modules/next/dist/docs/` before coding against Next APIs** (this project’s Next version may differ from training data). |
| **Database & ORM** | PostgreSQL + Prisma | ACID `$transaction`, row locks for sequences, `NUMERIC(19,4)`, Recursive CTEs for CoA roll-ups. |
| **Authentication** | Auth.js (NextAuth v5) | Credentials + OAuth; encrypted HTTP-only sessions carrying `organizationId` + `membershipId`. |
| **Spatial Canvas** | React Flow (`@xyflow/react`) + ELK.js | Pan/zoom, nested group nodes, Bezier edges, auto rightward layout for Table-created accounts. |
| **Data Tables** | TanStack Table v8 | Virtualized 10k+ rows, tree-grids, sort, CSV/XLSX export. |
| **Client State** | Zustand + TanStack Query | Zustand = ephemeral UI (`viewMode: 'CANVAS' \| 'TABLE'`); Query = shared server cache keys across views. |
| **Charts & PDFs** | Recharts + `@react-pdf/renderer` | Drill-down charts; print-ready Invoices, Receipts, Payslips, Statutory statements. |
| **UI primitives** | Tailwind CSS + shadcn/ui | Consistent density for tables + workspace chrome. |
| **Validation / Money** | Zod + Decimal.js | Boundary validation + exact arithmetic. |
| **Package manager** | pnpm | Already set in repo (`packageManager`). |

---

## 3. High-Level Multi-Tenant Architecture

### Tenant Isolation

Every business entity (`Account`, `JournalEntry`, `Invoice`, `Contact`, `BankAccount`, `Employee`, `AuditLog`, …) carries mandatory `organizationId`.  
Every service function requires `ctx: { userId, organizationId, permissions }` — never trust client-passed tenant IDs.

### Service-Layer Architecture

```text
app/ (Routing, layouts, RSC data loading)
  → Server Actions (Auth + Permission check + Zod)
    → lib/services/* (Pure business logic + prisma.$transaction + auditService.log())
```

Neither Canvas nor Table components contain business math; both consume identical DTOs from `lib/services/`.

---

## 4. Complete Core Domain Model (Prisma Blueprint)

Implement models **by stage** as listed below. Do not add later-stage models early except when a stage explicitly depends on them.

### Group A: Tenancy, Identity, RBAC & Audit — Stages 1–2

- `Organization`: `id`, `name`, `legalName`, `taxRegistrationNo`, `baseCurrency`, `fiscalYearStartMonth`, `address`, `logoUrl`
- `User`: `id`, `email`, `name`, `passwordHash`, `defaultViewMode` (`CANVAS` | `TABLE`)
- `Role`: `id`, `organizationId`, `name` (system + custom), `isSystemRole`, `permissions` (`String[]`)
- `Membership`: `id`, `userId`, `organizationId`, `roleId`, `status` (`ACTIVE` | `SUSPENDED`)
- `AuditLog`: `id`, `organizationId`, `actorUserId`, `action`, `entityType`, `entityId`, `beforeState`, `afterState`, `ipAddress`, `createdAt`

### Group B: Chart of Accounts & Spatial Canvas Metadata — Stages 3 & 8

- `Account`: `code` (unique per org), `name`, `description`, `category`, `subCategory`, `normalBalance`, `parentId`, `depth`, `isSystemAccount`, `allowDirectPosting`
- `SavedCanvasView`, `CanvasNodeState`, `CanvasEdge` — **Stage 8 only** (do not build Canvas UI/models in Stage 3)

### Group C: Fiscal Periods, Sequences & Double-Entry Core — Stage 4

- `FiscalYear`, `AccountingPeriod`, `DocumentSequence`, `JournalEntry`, `JournalLine` (multi-currency + `baseDebit`/`baseCredit` Decimal 19,4)

### Group D: Master Data, Taxes, AR & AP — Stages 5–6

- `TaxRate`, `Contact`, `CatalogItem`
- `Invoice` / `InvoiceLine`, `CreditNote`
- `VendorBill` / `VendorBillLine`
- `PaymentTransaction` / `PaymentAllocation`

### Group E: Banking & Payroll — Stages 7 & 9

- `BankAccount`, `BankStatementLine`, `BankReconciliation`
- `Employee`, `PayComponent`, `PayRun`, `Payslip`, `PayslipLine`

### Balance Rule (All Stages)

**Zero Direct Balance Mutation:** `Account` has no mutable `balance` column that is manually incremented. Balances = aggregates of posted `JournalLine` (optional cache per closed period later).

---

## 5. Granular Role-Based Access Control (RBAC)

**Chief Accountant** holds `["*"]`. Manages invitations, roles, period locks.

| Permission Domain | Chief Accountant | Accountant | Assistant Accountant | Payroll Officer | AR / AP Clerk | Auditor |
| --- | --- | --- | --- | --- | --- | --- |
| `org:manage_users_roles` | Yes | — | — | — | — | — |
| `period:open_close_lock` | Yes | — | — | — | — | — |
| `coa:create_edit_nest` | Yes | Yes | View | View | View | View |
| `journal:create_draft` | Yes | Yes | Yes | — | — | — |
| `journal:post_and_void` | Yes | Post Only | — | — | — | — |
| `sales:invoice_and_receipt` | Yes | Yes | Yes | — | AR Only | View |
| `purchases:bills_and_pay` | Yes | Yes | Yes | — | AP Only | View |
| `banking:reconcile` | Yes | Yes | Draft | — | — | View |
| `payroll:view_and_process` | Yes | Totals Only | — | Full | — | Read-Only |
| `reports:financial_statements` | Yes | Yes | Limited | Payroll | Aging | Full + Export |
| `audit:view_logs` | Yes | — | — | — | — | Full + Export |

**Enforcement:** Every Server Action starts with `requirePermission(ctx, 'permission:key')` + Zod parse. Restricted attempts return structured `FORBIDDEN` and are audit-logged.

---

## 6. Dual Interface Architecture (Canvas ↔ Tables)

> **Build timing:** Table foundations appear in Stages 3–7; full Canvas + toggle is **Stage 8**. Do not implement React Flow before Stage 8.

### Global Toggle & State Synchronization (Stage 8)

- Top-bar `[ Canvas | Table ]` preserves filters (period, date range, search, account focus).
- Shared TanStack Query keys (e.g. `['accounts', orgId, periodId]`). Mutation in one view invalidates the other.

### Spatial Node Canvas Mechanics (Stage 8)

1. **Progressive Rightward Expansion:** 5 root pillars left; click expands children `+340px` right with Bezier strings; viewport pans to active branch.
2. **Drag-Into-Card Nesting:** Calls `accountService.reparentAccount` with circular-loop + category-mismatch guards; audit + roll-up refresh.
3. **Typed Strings:** Hierarchy % share; animated cash-flow volume-weighted; custom allocation labels.
4. **Auto-Layout & Inspector:** ELK.js for nodes without coords; drawer with ledger + Quick Journal Entry.

---

## 7. Stage-by-Stage Implementation Plan

Every stage ends with a working, verifiable system. **Do not advance to Stage N+1 until all Stage N acceptance checks pass.**

Status lives in [`PROGRESS.md`](./PROGRESS.md). Mirror status here only when summarizing; **PROGRESS.md is authoritative for CURRENT_STAGE**.

---

### Stage 0 — Project Foundation & Tooling

**Depends on:** nothing (bootstrap)  
**Unlocks:** Stage 1

#### Build

- Initialize / complete Next.js App Router + TypeScript **strict**
- Tailwind CSS, shadcn/ui
- Prisma + PostgreSQL (Docker Compose for local)
- Decimal.js, Zod, ESLint/Prettier
- Target folder structure (see §9) — create empty dirs / barrels as needed; do not invent parallel layouts
- Health-check Server Action verifying DB connectivity

#### Acceptance Checks (Done When)

- [ ] `pnpm dev` runs cleanly
- [ ] Prisma connects to PostgreSQL
- [ ] Health-check Server Action verifies DB connectivity
- [ ] Folder skeleton matches §9 (`src/` or project-aligned equivalent documented in Progress Log if App Router root differs)

#### Do Not Build Yet

Auth UI, CoA, journals, Canvas, invoices, payroll, reports.

#### Handoff Notes for Next Agent

Leave `.env.example` with `DATABASE_URL`, Docker Compose up instructions, and confirmed health-check path.

---

### Stage 1 — Authentication, Multi-Tenancy & Audit Infrastructure

**Depends on:** Stage 0 DONE  
**Unlocks:** Stage 2

#### Build

- Auth.js (NextAuth v5) login/registration
- Models: `Organization`, `User`, `Membership`, `AuditLog`
- Onboarding: create first Organization; assign `CHIEF_ACCOUNTANT`
- Reusable `auditService.log()` helper
- Protected tenant-scoped dashboard shell

#### Acceptance Checks (Done When)

- [ ] User registers
- [ ] Creates an organization
- [ ] Sees protected tenant-scoped dashboard
- [ ] `AuditLog` records organization creation

#### Do Not Build Yet

Full Role CRUD UI (beyond Chief assignment), CoA, journals, Canvas.

#### Handoff Notes

Document session shape (`organizationId`, `membershipId`), Auth.js config location, and how `ctx` is derived for services.

---

### Stage 2 — Roles & Granular Permission Engine

**Depends on:** Stage 1 DONE  
**Unlocks:** Stage 3

#### Build

- `Role` model + default system roles (permission matrix §5)
- `requirePermission(ctx, 'permission:key')` on **every** Server Action
- Chief Accountant **Team & Roles** settings: invite by email, assign/change roles, suspend users
- Nav gated by permissions

#### Acceptance Checks (Done When)

- [ ] Invited `AUDITOR` or `ASSISTANT_ACCOUNTANT` sees only permitted nav
- [ ] Restricted Server Action returns structured `FORBIDDEN`
- [ ] Forbidden attempt logged in `AuditLog`

#### Do Not Build Yet

CoA CRUD beyond stubs, financial posting, Canvas.

#### Handoff Notes

List exact permission key strings in `lib/permissions/`; keep matrix synchronized with §5.

---

### Stage 3 — Hierarchical Chart of Accounts (Table Foundation)

**Depends on:** Stage 2 DONE  
**Unlocks:** Stage 4

#### Build

- `Account` model: self-ref `parentId`, `category`, `subCategory`, `normalBalance`, `depth`, `isSystemAccount`, `allowDirectPosting`
- Recursive CTE helpers for trees + rolled-up balances (balances from journals may be zero until Stage 4 — still compute structure correctly)
- Seed templates: Standard SME, Service Business, Retail/Trading
- **Tree-Grid Table View:** expand/collapse, search, reparent modal
- `accountService.reparentAccount` guards: no self/descendant cycles; same `category` only

#### Acceptance Checks (Done When)

- [ ] Unlimited nesting (Head → Sub-head → Sub-sub-head)
- [ ] Circular reparenting blocked
- [ ] Tree-Grid shows accurate hierarchy indentation

#### Do Not Build Yet

`SavedCanvasView` / React Flow (Stage 8), journal posting UI (Stage 4).

#### Handoff Notes

System accounts (Retained Earnings, AR/AP Control, Tax Payable, Undeposited Funds) flagged `isSystemAccount`. Document CTE helper paths under `lib/db/`.

---

### Stage 4 — Fiscal Periods & Double-Entry General Ledger Core

**Depends on:** Stage 3 DONE  
**Unlocks:** Stages 5–7, 10–11 (financial truth)

#### Build

- `FiscalYear`, `AccountingPeriod`, `DocumentSequence`, `JournalEntry`, `JournalLine`
- `journalService.createAndPost()` inside `prisma.$transaction`:
  - Balanced debits/credits
  - Open period only
  - Sequential `JE-YYYY-NNNN` via `SELECT … FOR UPDATE` on `DocumentSequence`
  - Idempotency keys
- **Journal Entry Grid** (keyboard multi-line), **General Ledger View**, **Void/Reversal** workflow
- Enforce: every money movement later must call this service (no bypass)

#### Acceptance Checks (Done When)

- [ ] Balanced posts update rolled-up parent/leaf balances in real time
- [ ] Unbalanced entries rejected
- [ ] Entries in `LOCKED` period rejected
- [ ] Void creates linked reversing entry

#### Do Not Build Yet

Invoice auto-posting (Stage 6), Canvas, payroll, full financial statements (Stage 10).

#### Handoff Notes

Document journal DTO contracts and void linkage (`reversedEntryId`). Confirm Decimal fields never coerce to `number`.

---

### Stage 5 — Master Data & Tax Engine

**Depends on:** Stage 4 DONE  
**Unlocks:** Stage 6

#### Build

- `TaxRate` linked to Tax Payable/Receivable GL accounts
- `Contact` (CUSTOMER | VENDOR | BOTH) with terms, credit limits, default AR/AP accounts
- `CatalogItem` mapped to Income/Expense accounts + default tax
- Searchable TanStack Tables + profile drawers (customer/vendor balances)

#### Acceptance Checks (Done When)

- [ ] Configure VAT/WHT rates
- [ ] Create customers/vendors
- [ ] Map items to GL sub-heads

#### Do Not Build Yet

Invoice issue/PDF (Stage 6), banking import (Stage 7).

---

### Stage 6 — Accounts Receivable & Accounts Payable (Invoicing, Bills, Receipts & PDFs)

**Depends on:** Stage 5 DONE  
**Unlocks:** Stages 7, 10 (aging)

#### Build

- Models: `Invoice`, `InvoiceLine`, `CreditNote`, `VendorBill`, `VendorBillLine`, `PaymentTransaction`, `PaymentAllocation`
- Automated double-entry via `journalService` only:
  - Issue Invoice → `Dr AR / Cr Revenue + Cr Tax Payable`
  - Receipt → allocate invoices → `PARTIAL`/`PAID` → `Dr Bank/Cash / Cr AR`
  - Credit Note → reverse revenue/tax; reduce customer balance
  - Vendor Bill + Disbursement → mirrored AP flow
- PDF templates (`@react-pdf/renderer`): Invoice, Official Receipt, Credit Note (logo, tax breakdown, sequential numbers)
- Route: `app/api/pdf/[type]/[id]/`

#### Acceptance Checks (Done When)

- [ ] Create invoice → download PDF
- [ ] Record partial/full payment → download receipt
- [ ] Cash, AR, Revenue, Tax balances update correctly in GL

#### Do Not Build Yet

Bank statement reconciliation workspace (Stage 7), Canvas, payroll.

---

### Stage 7 — Banking & Statement Reconciliation

**Depends on:** Stage 6 DONE (payments posting to bank GL)  
**Unlocks:** Stage 8 (cash-flow strings benefit from bank data), Stage 10 cash flow

#### Build

- `BankAccount` 1-to-1 with Cash/Bank Asset `Account`
- CSV/OFX uploader + column mapping
- Split-screen **Reconciliation Workspace**: match statement lines ↔ unreconciled `JournalLine`
- One-click create bank fee/interest journals for unmatched items
- Lock reconciled `JournalLine` against accidental modification

#### Acceptance Checks (Done When)

- [ ] Statement ending balance matches reconciled GL with `$0.00` variance
- [ ] Reconciled lines locked from casual edit

#### Do Not Build Yet

React Flow Canvas (Stage 8), payroll, year-end wizard.

---

### Stage 8 — The Spatial Node Canvas & Dual-View Toggle

**Depends on:** Stages 3–4 DONE (CoA + journals); ideally 5–7 for richer nodes  
**Unlocks:** Stage 10 Canvas drill-from-charts

#### Build

- Models: `SavedCanvasView`, `CanvasNodeState`, `CanvasEdge`
- Global `[ Canvas | Table ]` toggle (Zustand + shared Query keys)
- React Flow workspace:
  - Rightward click-to-expand + Bezier strings + ELK.js fallback
  - Drag-into-card → `accountService.reparentAccount` (existing guards)
  - Typed connectors: Hierarchy %, Cash Flow volume-weighted, Custom Allocation
  - Presets: Chart of Accounts Tree, Cash Flow Topology
  - Inspector drawer + quick actions (`+ Sub-Head`, `+ Journal Entry`, `View in Table`)

#### Acceptance Checks (Done When)

- [ ] Seamless Canvas ↔ Table toggle with preserved filters
- [ ] Nesting on Canvas updates hierarchy + roll-ups in **both** views immediately

#### Do Not Build Yet

Payroll (Stage 9), statutory pack PDF (Stage 10), year-end close (Stage 11).

#### Handoff Notes

Canvas must call existing services only — no duplicate reparent/post logic in components.

---

### Stage 9 — Payroll Module (Role-Isolated)

**Depends on:** Stage 4 DONE (GL); Stage 2 permissions  
**Unlocks:** Stage 10 payroll-limited reports

#### Build

- `Employee`, `PayComponent`, `PayRun`, `Payslip`, `PayslipLine`
- Restricted to `PAYROLL_OFFICER` + `CHIEF_ACCOUNTANT` (`payroll:*`)
- Batch calculation; printable Payslip PDFs
- Single summarised GL post: `Dr Salaries & Wages / Cr Tax & Pension Payables + Cr Net Salaries Payable` (individual salaries hidden from general GL viewers)

#### Acceptance Checks (Done When)

- [ ] Monthly payroll → individual payslips
- [ ] Single balanced summarised GL entry posted

---

### Stage 10 — Financial Statements, Executive Analytics & Exports

**Depends on:** Stages 4–7 (and 9 if payroll in statements)  
**Unlocks:** Stage 11 (closing uses statement balances)

#### Build

1. **Statutory Reporting Engine** (date range, period comparison, drill-down to ledger / Canvas):
   - Trial Balance (Unadjusted & Adjusted)
   - P&L (Revenue & Expense heads/sub-heads)
   - Balance Sheet (`Assets = Liabilities + Equity`)
   - Cash Flow (Indirect: Operating, Investing, Financing)
   - AR & AP Aging (Current, 1–30, 31–60, 61–90, 90+)
2. **Analytics Dashboard (Recharts):** Top expenses/revenue; Income vs Expense trend; Net Cash Flow waterfall; Expense breakdown; bar click → focus Canvas card
3. **Export Suite:** Multi-sheet `.xlsx`; Year-End Financial Report Pack PDF

#### Acceptance Checks (Done When)

- [ ] One-click statements + charts reconcile to the penny with Trial Balance

---

### Stage 11 — Period Management & Year-End Closing Wizard

**Depends on:** Stages 4 + 10  
**Unlocks:** Stage 12 hardening against locked periods

#### Build

- Period controls: `OPEN` → `SOFT_CLOSED` → `LOCKED`
- Year-End Closing Wizard:
  - Preview closing balances of all Revenue/Expense sub-heads
  - Closing `JournalEntry` → net P&L into **Retained Earnings**
  - Lock all 12 periods of closing FY
  - Initialise opening balances for new FY

#### Acceptance Checks (Done When)

- [ ] Closing FY N zeroes P&L for start of FY N+1
- [ ] Historical FY N reports remain intact
- [ ] New postings into closed FY blocked

---

### Stage 12 — Search, Performance & Production Hardening

**Depends on:** Stages 0–11 feature-complete for intended launch scope  
**Unlocks:** Production launch

#### Build

- Global Command Palette (`Cmd/Ctrl+K`) → accounts, invoices, contacts, Canvas jump
- Composite indexes e.g. `(organizationId, accountId, entryDate)`
- Rate limiting on auth/mutations
- Sentry (or equivalent) error monitoring
- Org full-data JSON/CSV backup export
- One-click **Seed Demo Company** generator

#### Acceptance Checks (Done When)

- [ ] Security/RBAC audit tests pass
- [ ] 50,000+ journal lines smooth on Canvas and Table
- [ ] Deployable with automated daily DB backups

---

## 8. Key Engineering Rules (Enforce Across All Stages)

1. **Zero Direct Balance Mutation** — balances from posted `JournalLine` aggregates only.
2. **Every Money Movement = Balanced `JournalEntry`** — invoices, bills, receipts, payments, bank fees, payroll never bypass `journalService`.
3. **Strict RBAC + Zod at the Boundary** — every Server Action: `requirePermission` + `Schema.parse`.
4. **Canvas ↔ Table Parity** — never ship a financial action that exists in only one UI; logic in `lib/services/`.

---

## 9. Project Directory Structure

Target layout (create progressively; do not invent a competing tree):

```text
src/
├── app/
│   ├── (auth)/                 # Login, Register, Invite Accept
│   ├── (workspace)/
│   │   ├── dashboard/
│   │   ├── canvas/
│   │   ├── accounts/
│   │   ├── journals/
│   │   ├── sales/
│   │   ├── purchases/
│   │   ├── banking/
│   │   ├── payroll/
│   │   ├── reports/
│   │   └── settings/
│   └── api/
│       └── pdf/[type]/[id]/
├── components/
│   ├── ui/
│   ├── layout/
│   ├── canvas/
│   ├── tables/
│   ├── charts/
│   └── pdf/
├── lib/
│   ├── auth/
│   ├── permissions/
│   ├── db/
│   ├── services/
│   ├── validators/
│   └── utils/
└── prisma/
    ├── schema.prisma
    └── seed.ts
```

**Repo note:** Scaffold currently uses root `app/` (no `src/`). Stage 0 must either (a) migrate to `src/` as above, or (b) keep root `app/` and record the deviation in `PROGRESS.md` with the same subdirectory contracts. Prefer aligning to `src/` during Stage 0 to match this blueprint.

---

## 10. Definition of Done (Per Stage Session)

An agent may mark a stage `DONE` in `PROGRESS.md` only when:

1. All **Acceptance Checks** for that stage are checked.
2. `pnpm lint` / typecheck relevant to touched code passes (or known failures documented).
3. No temporary bypass of double-entry, RBAC, or Decimal rules was left in place.
4. Progress Log entry added with date, agent/model id if known, and “next action” for Stage N+1.

---

## 11. Explicit Anti-Patterns (Reject These)

- Re-running `create-next-app` or replacing Prisma schema wholesale after Stage 0 is DONE
- Adding a mutable `Account.balance` column “for speed”
- Posting invoices by updating balances without `journalService`
- Building Canvas in Stages 0–7
- Trusting `organizationId` from the client body
- Using JS `number` for money math
- Deleting posted journals “to fix a mistake”
- Implementing Stage N+1 features “while we’re here” before Stage N acceptance

---

## Related Files

| File | Role |
| --- | --- |
| [`PROGRESS.md`](./PROGRESS.md) | **Authoritative** current stage, checklists, handoff log |
| Product PDF (Accounting Canvas) | Product vision & domain reference |
| `AGENTS.md` | Next.js version-specific agent rules for this repo |
