# Responsive Rollout — Remaining Tables & Views Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every remaining list/table screen a genuine mobile layout (desktop/tablet/mobile), extending the proven Phase 38.4 pattern so the whole app is responsive for user testing.

**Architecture:** Each target renders BOTH a `md:hidden` stacked card-per-row list (mobile/tablet-portrait) and the existing table wrapped `hidden … md:block` (desktop) — a CSS-only split, no data/logic change. `ProductTable.tsx` is the canonical reference (already shipped in Phase 38.4). Presentation only.

**Tech Stack:** Next.js App Router client components, Tailwind (design tokens already in place), Vitest for the (unchanged) API suite.

## Global Constraints

- **Canonical reference:** `src/components/products/ProductTable.tsx` — replicate its exact structure: a search input (where the table has one), then `<div className="space-y-3 md:hidden">` card list, then `<div className="hidden … md:block">` table wrapper. Copy its card idiom verbatim: `rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]`, a `flex items-start justify-between` header with a truncating primary field + a status badge, muted secondary lines, an actions row separated by `border-t border-mist pt-2` with `inline-flex min-h-11 items-center` touch targets.
- **Breakpoint:** `md:` (768px) — the same split point Phase 38.4 used. Do not introduce a different breakpoint.
- **Card content = the table's own columns.** Mirror each table's columns into the card: the primary identifier prominent, the rest as muted lines or small label/value pairs; preserve every badge, link, and action the desktop row has, with the same hrefs/handlers.
- **No business-logic, data-fetch, query, or capability change.** Pure presentation — identical to Phase 38.4's discipline. Any state/handlers stay exactly as-is; the card list and table share the same filtered data and the same handlers.
- **Dual-mount form-id hazard (Phase 38.4 lesson):** if a table embeds a stateful form that now mounts in both the card and the table view simultaneously (one CSS-hidden), derive its field ids with `useId()` per instance so `<label htmlFor>` stays unique. (Relevant only where a row expands into a form — e.g. stock; most target tables just have links/buttons.)
- **Empty state in BOTH views** — mirror the table's empty-state text in the card list (see ProductTable lines 66-69).
- **Verify:** `npx tsc --noEmit` clean; `npx eslint .` no new errors vs. the current baseline; `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test` green (no test count change expected — presentation only). **Do NOT** run `npm run build` (L-3 Google-Fonts-at-build-time). `resize_window` is known-broken in this environment (Phases 24/36/38) — do not rely on it; correctness is verified by the class structure matching the reference, with a manual mobile check deferred to Task 8.

---

## Task 1: Catalog & CRM tables

**Files (Modify):** `src/components/customers/CustomerTable.tsx`, `src/components/suppliers/SupplierTable.tsx`, `src/components/services/ServiceTable.tsx`

- [ ] **Step 1:** For each file, read its current desktop table and add a `md:hidden` card list above it (mirroring its columns per the Global Constraints), and wrap the existing table `hidden … md:block`. Follow `ProductTable.tsx` exactly. Keep the search input (if present) above both views. Preserve all links/handlers (e.g. CustomerTable row link to `/customers/[id]`, Supplier/Service edit/delete).
- [ ] **Step 2:** `npx tsc --noEmit` clean.
- [ ] **Step 3:** Confirm no logic changed: `git diff` shows only JSX/className additions (a new card block + `hidden md:block` wrapper), no changes to state, filters, fetches, or handlers.
- [ ] **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for Customer/Supplier/Service tables"`

## Task 2: Organisation tables

**Files (Modify):** `src/components/staff/StaffTable.tsx`, `src/components/departments/DepartmentTable.tsx`, `src/components/branches/BranchTable.tsx`

- [ ] **Step 1:** Apply the ProductTable card/table split to each, mirroring each table's columns. Preserve role/status badges and edit links.
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** logic-unchanged `git diff` check; **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for Staff/Department/Branch tables"`

## Task 3: Clinical & POS tables

**Files (Modify):** `src/components/appointments/AppointmentsTable.tsx`, `src/components/seminars/AttendanceTable.tsx`, `src/components/pos/PendingDeliveriesSection.tsx`

- [ ] **Step 1:** Apply the split. AppointmentsTable: preserve the status dot-badges (WCAG dot pattern — keep text `text-ink`, do not tone-colour). PendingDeliveriesSection: it already has `overflow-x-auto`; add a `md:hidden` card list mirroring its columns and wrap the table `hidden md:block`, preserving the Fulfil button/handler.
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** logic-unchanged check; **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for Appointments/Seminar-attendance/PendingDeliveries"`

## Task 4: Admin tables

**Files (Modify):** `src/components/audit/AuditLogTable.tsx`, `src/components/settings/SettingsTable.tsx`, `src/components/roles/RoleReassignmentTable.tsx`

- [ ] **Step 1:** Apply the split. RoleReassignmentTable: preserve the exact `canEditRow()` gating and the pre-selected `super_admin` option logic (do not touch that logic — presentation only). AuditLogTable: mirror action/actor/target/time columns into the card.
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** logic-unchanged check; **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for AuditLog/Settings/RoleReassignment tables"`

## Task 5: Financial & HR page-level tables

**Files (Modify):** `src/app/(dashboard)/expenses/page.tsx`, `src/app/(dashboard)/payroll/page.tsx`, `src/app/(dashboard)/leave/page.tsx`, `src/app/(dashboard)/leave/review/page.tsx`, `src/app/(dashboard)/attendance/page.tsx`

- [ ] **Step 1:** These render tables inline in the page (Server Components). For each, read the inline `<table>`, add a `md:hidden` card list rendering the same rows and wrap the existing table `hidden … md:block`. Keep it presentation-only — do not change the page's data queries, `isBranchLocked` scoping, or capability guards. If a page's table has interactive controls (e.g. leave/review approve buttons via a client component), keep them wired identically in the card view.
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** confirm `git diff` shows no query/guard changes; **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for Expenses/Payroll/Leave/Attendance pages"`

## Task 6: Reports page tables

**Files (Modify):** `src/app/(dashboard)/reports/sales/page.tsx`, `src/app/(dashboard)/reports/inventory/page.tsx`, `src/app/(dashboard)/reports/pnl/page.tsx`

- [ ] **Step 1:** Each report's most-granular table (Sales' by-item / by-cashier, Inventory's stock rows, P&L's expenses-by-category) gets a `md:hidden` card list; wrap the existing table `hidden … md:block`. Leave the `StatSummary`/`Card` stat tiles, the `PageHeader` filters, the charts (`CategoryBarChart`/`RankedBarChart`), and `DownloadCsvButton` untouched — they are already responsive. Do NOT touch `buildSalesReport`/`buildInventoryReport`/`buildPnLReport` or any `requireCapability` call.
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** confirm report-builder + capability lines byte-unchanged via `git diff`; **Step 4: Commit** — `git commit -m "feat(responsive): mobile cards for Sales/Inventory/P&L report tables"`

## Task 7: RoleMatrix (capability grid)

**Files (Modify):** `src/components/roles/RoleMatrix.tsx`

- [ ] **Step 1:** RoleMatrix is a wide capability×role grid, not a row-list, so the card pattern doesn't map directly. Keep the desktop grid as-is under `hidden md:block`, and add a `md:hidden` stacked view: one collapsible/scannable block per role listing its capabilities (reuse the existing tinted-badge checkmark idiom for held/withheld). Preserve the exact override-editing logic and `admin.roleOverrides.manage` gating — presentation only. If a genuinely faithful stacked view proves larger than a presentation change, STOP and report BLOCKED with a recommendation (a documented horizontal-scroll fallback is an acceptable alternative to escalate).
- [ ] **Step 2:** `npx tsc --noEmit` clean; **Step 3:** logic-unchanged check; **Step 4: Commit** — `git commit -m "feat(responsive): mobile-friendly RoleMatrix"`

## Task 8: Final whole-branch review & manual mobile checklist

**Files:** none (verification only).

- [ ] **Step 1:** `grep -rL "md:hidden" src/components/**/*Table.tsx` — every `*Table.tsx` except intentional non-row components should now match `md:hidden`. Confirm the 11 targeted tables (+ Product/Stock/Sales already done) all have it.
- [ ] **Step 2:** Full gates — `npx tsc --noEmit` clean; `npx eslint .` no new errors vs. baseline; `npm test` green (unchanged count — presentation-only).
- [ ] **Step 3: Whole-branch review** — diff every task together: (a) no business-logic/query/capability/report-builder line changed anywhere; (b) card views mirror their table's columns, badges, links, and empty states; (c) consistent use of the ProductTable idiom (radius, tokens, `min-h-11` touch targets) across all new card blocks — flag any drift; (d) no dual-mounted form-id collisions (`useId()` where a row expands to a form).
- [ ] **Step 4: Manual mobile checklist (human-in-the-loop, since `resize_window` is broken):** produce a checklist naming each new mobile view and the URL/role to reach it, for a real narrow-viewport walkthrough (the same acceptance method Phase 38.4 used to close its responsive claim). No commit.

---

## Self-Review (author)

- **Coverage:** the 11 `*Table.tsx` lacking `md:hidden` are in Tasks 1-4; page-level tables (Expenses/Payroll/Leave/Attendance) in Task 5; Reports in Task 6; RoleMatrix in Task 7; verification in Task 8. Product/Stock/Sales already done (Phase 38.4), excluded.
- **Placeholder scan:** each task names exact files + the canonical reference + the mirror rule; no "TBD"/"make responsive" without the concrete pattern.
- **Consistency:** every task points at the same `ProductTable.tsx` idiom and the same `md:` breakpoint, so the mobile views are uniform.
- **Risk:** presentation-only; the main risk is accidentally altering logic in the page-level Server Components (Tasks 5/6) — each task has an explicit `git diff` guard that no query/guard/builder line changed.
