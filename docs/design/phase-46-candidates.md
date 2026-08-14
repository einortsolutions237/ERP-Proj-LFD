# Phase 46 candidates — deferred page-level design work

This is a **running log**, opened by Phase 45 (front-end theming layer) and appended to
whenever a Phase 45 task hits something that requires an *opinion about what a specific
page should show* rather than a shared-component/token change. Phase 45 re-themes; Phase 46
redesigns page composition. Anything below is explicitly **out of scope for Phase 45**.

Phase 46 is planned against `docs/design/reference/` (the sample's visual language, captured
in `reference/README.md`) and `docs/design/current/` (screenshots of the re-themed ERP,
produced by Task 11) — not against the 3-page prototype.

## Known entries (opened at Phase 45 Task 1)

### 1. Dashboard widget grid vs the sample's fixed 4-section layout
The sample's dashboard is 4 fixed sections assuming every viewer sees the same thing. The ERP
has **8 capability-gated widgets** that appear/vanish per role, so a 6-KPI row can render as 2
for a `cashier`. Phase 46 must rule: either the grid reflows gracefully, or the KPI set becomes
role-aware. Phase 45 applies a token/spacing pass to these widgets only — it does **not** change
the grid or which widgets appear.

### 2. POS split-pane catalog/cart rebuild
The sample designs POS as a split-pane catalog + cart. The ERP's `CheckoutForm.tsx` is a single
736-line component (audit finding L-6). Phase 46 rebuilds POS as the split-pane and should split
`CheckoutForm.tsx` as part of that work. Phase 45 only re-themes the existing checkout markup.

### 3. Detail-page and wizard archetypes
`[id]` detail routes (e.g. `customers/[id]`, `pos/sales/[id]`) carry nested tables, and the
`new`/`edit` create/edit forms need a form-layout spec the 3-page sample never provides. Phase 46
defines the detail and wizard archetypes. Phase 45 leaves their composition unchanged.

## Sequencing note (from the plan)
Audit finding **M-2** (`GET /api/sales` returns every sale ever) is still open. Designing a table
footer before deciding rollups-vs-pagination means designing it twice — sequence M-2 before or
with Phase 46.

## Appended during Phase 45 execution
_(Tasks 2–11 append here when they encounter page-level work that must be deferred.)_

### Task 5 — EmptyState adoption across existing empty-state markup
Task 5 created the shared `EmptyState` primitive (`src/components/ui/EmptyState.tsx`:
optional lucide icon + title + description + optional action slot, rendered as a centered
dashed-border block). It was **not** retrofitted onto the ~20 existing hand-rolled empty
states because none is a *purely mechanical* swap — every one is either a plain left-aligned
`<p className="text-sm text-slate">No … yet.</p>` or a table-cell (`<td>`) message with
search-aware copy, and none currently carries an icon. Converting any of them to the centered
`EmptyState` block is a per-page **judgment call** (which icon? add a description? does a
centered block fit inside an existing table body?), which the Task 5 brief explicitly routes
here rather than deciding blind. Candidates to revisit in Phase 46 (non-exhaustive):
- Page/section-level `<p>` empty states: `customers/[id]` purchase history, `leave`,
  `expenses`, `payroll`, `seminars`, `reports/inventory`, and the clinical sections
  (`ClinicalSection`, `IntakeSection`, `LabSection`, `NursingVisitForm`), `audit`,
  `appointments`, `messaging/ThreadView`.
- In-table empty rows (need a table-aware variant or a colspan wrapper, not the plain block):
  `SupplierTable`, `StockTable`, `StaffTable`, `ServiceTable`, `ProductTable`, `SalesTable`,
  `CustomerTable`, `BranchTable`, `DepartmentTable`, `SettingsTable`.
Each needs an icon/copy decision and (for the tables) a layout decision before adoption.

### Task 10 — StatSummary KPI micro-label copy
Task 10 restyled `StatSummary` to the sample's KPI card (uppercase micro-label + value + optional
icon chip / delta line). The dashboard widgets that consume it pass **full descriptive sentences**
as the `label` (e.g. "products at or below reorder threshold", "deliveries owed to customers"),
which the uppercase micro-label treatment renders as a long all-caps string that can wrap to 2–3
lines. It reads fine and is not broken, but the KPI micro-label convention wants a **short** label
(e.g. "LOW STOCK", "OWED"). Shortening each widget's label copy — and optionally passing the new
`icon`/`delta` props to fill out the KPI card — is a per-widget copy/composition decision, so it is
deferred here rather than changed mechanically in Phase 45. The `icon`/`delta` props are optional
and unused by current consumers; wiring them in is Phase 46's call.

### Task 6 — `TwoLineCell` adoption (name + ID two-line cells)
Task 6 built and exported `TwoLineCell` in `src/components/ui/DataTable.tsx` (primary label + `font-mono`
sub-label at `text-xs`, the sample's name+ID treatment) but adopted it in **zero** tables — restructuring a
cell into two lines is a content/presentation change, which is out of Phase 45's "chrome only" scope. Phase 46
should decide which tables' identity columns (e.g. Customer name+phone, Product name+SKU, Staff name+role)
adopt the two-line treatment, then wire `TwoLineCell` into them.
