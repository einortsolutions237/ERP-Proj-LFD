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
