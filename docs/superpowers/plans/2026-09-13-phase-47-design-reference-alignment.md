# Phase 47 — Design-Reference Alignment (Safe Items)

## Source

A new 8-page AI-Studio-generated reference prototype (`lfd-erp-front-end-design (3).zip`,
supplied 2026-09-13) covering Dashboard, POS, Inventory, Sales, Customers, Appointments,
Clinical, and Settings. This is the same class of artifact as the `njeirheinard21-ai/LFD-ERP`
reference Phase 46.1 aligned against — a visual/layout mood board with fictional mock data,
not a functional spec.

## Headline finding

Most of the reference already matches what's shipped (Phases 45/46/46.1): the 5-group sidebar
nav (OVERVIEW/CARE/OPERATIONS/COMMERCE/ADMINISTRATION), collapsible sidebar, marine-accent
active state, `DataTable`-style tables (`bg-slate/5` header, `divide-y divide-mist`, hover
rows), and the dashboard KPI-row-plus-asymmetric-grid layout. This phase is a refinement pass,
not a redirection.

## Full per-page diff (all 8 reference pages, read in full against the real implementation)

1. **Dashboard** — reference's two-series revenue/expense area chart + 7D/30D/3M toggle is
   **D-14** (needs a `buildRevenueTrend` data-layer change — deferred, not in this phase). Its
   fixed 6-KPI row (adds "Receivables"/"Staff On Duty") and "Patient Flow Today" pipeline widget
   imply data/concepts the app doesn't track (a patient-visit-stage model) — **out of scope,
   rejected**, no schema work authorized here.
2. **POS** — reference's full-bleed split-pane (catalog grid + fixed cart rail + mobile FAB) is
   **D-13** (`CheckoutForm.tsx` rebuild, the most protected file in the app) — **deferred to its
   own phase**, not in this batch.
3. **Inventory/Stock** — reference adds Total-Items/Critical-Stock KPI cards above the table
   (computable from data the page already fetches) and a combined Product+SKU identity column
   (**TD-19**'s named candidate). **In scope.**
4. **Sales log** — reference adds Revenue(Today)/Transactions(Today) KPI cards above the table,
   computable from the already-fetched `sales` list with no new query. **In scope.**
5. **Customers list** — reference's combined Name+ID identity column; **TD-19** itself names
   the pairing for this table as **Name+phone**, not name+ID (avoids surfacing raw Firestore doc
   IDs to users) — adopting `TwoLineCell` for Name+phone is **in scope**. Reference's
   "Patient Status"/"Location"/"Account: Verified" columns imply data and a clinical-wall-crossing
   query the app doesn't have — **out of scope, rejected**.
6. **Appointments** — the page header is a raw `<h1>` + a separately-rendered GET filter form,
   the one remaining page in the app not using the `PageHeader` primitive's `actions`/`filters`
   props (every Reports page already uses this exact pattern, Phase 40.4). **In scope: mechanical
   PageHeader adoption.** The status pill (colored dot + `text-ink` label) was checked against
   the reference's plain `Badge`-style pill and found to be a **deliberate, already-correct WCAG
   AA pattern** (documented in-file, matching the customer-detail page's identical treatment) —
   **not changed**; converting it to `Badge` would be a style-preference swap, not a fix.
   Reference's "Mode: Telehealth/In-Person" column is **rejected outright** — this app has no
   telehealth feature (walk-in/staff-booked only, confirmed repeatedly in `CLAUDE.md`).
7. **Clinical** — the reference's standalone "Clinical Operations" page with a cross-patient
   "Active Cases" worklist has **no counterpart in the real app by design** (clinical data is
   deliberately embedded per-customer, not a separate entity — see `CLAUDE.md`'s clinical-module
   section). Building this would be a new feature (a new cross-customer query plus new
   access-control surface), not a reskin. **Out of scope, rejected.**
8. **Settings** — the real Settings page is a deliberate raw key-value config console (Phase 1
   design), not a categorized clinic-profile form. Reskinning it as the reference's tabbed
   "Clinic Profile/Staff Management/Security/Data & Backup" UI would misrepresent what the page
   actually does and requires inventing content that doesn't exist. **Out of scope, rejected.**

## Two things explicitly rejected regardless of page

- The reference's sidebar logo is a hardcoded external URL to an unrelated project's
  placeholder image ("Monkey Gaming Logo") — not real LFD branding. The app already ships the
  correct logo (`public/logo.png`). Not touched.
- The reference's raw `danger`/`warning`/`info` hex values (`#ef4444`/`#f59e0b`/`#3b82f6`) are
  the same WCAG-failing shades Phase 45's CECDE reconciliation already replaced with accessible
  ones. Current tokens (`#c62b2b`/`#a35207`/`#1d4ed8`) are kept as-is.

## Scope decision (user, 2026-09-13)

"Cosmetic-only for now": ship every item marked **in scope** above (all safe/mechanical, zero
new queries, zero access-control changes) plus the two bounded structural items (POS split-pane,
dashboard chart) **as their own separate, later phases** given their size and risk. This plan
(Phase 47) covers only the safe items — items 3, 4, 5, and the Appointments header from item 6.

## Task list for this phase (see the companion implementation plan)

1. Appointments — adopt `PageHeader` (`actions` for "Book appointment", `filters` for the
   doctor-select GET form), replacing the raw `<h1>` + standalone form.
2. Stock — add a 2-card KPI row (Total products tracked / Critical stock) above `StockTable`,
   computed from the `rows` array `stock/page.tsx` already builds.
3. Stock — combine the Product and SKU columns into one `TwoLineCell` cell in `StockTable`'s
   desktop table (mobile card view already shows both stacked; unchanged).
4. Sales log — add a 2-card KPI row (Revenue today / Transactions today) above `SalesTable`,
   computed from the `sales` array `pos/sales/page.tsx` already builds; revenue excludes voided
   sales per this project's standing reporting rule, with the voided count/value surfaced
   alongside rather than hidden.
5. Customers — combine the Name and Phone columns into one `TwoLineCell` cell in `CustomerTable`'s
   desktop table (mobile card view already shows both stacked; unchanged).

## Explicitly not in this phase

D-13 (POS split-pane), D-14 (dashboard revenue/expense chart + time-range toggle), and every
item marked "out of scope, rejected" above. These remain open backlog items, not silently
dropped.
