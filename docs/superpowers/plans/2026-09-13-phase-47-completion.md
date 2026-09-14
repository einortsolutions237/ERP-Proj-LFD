# Phase 47 (Design-Reference Alignment, Safe Items) — Completion Report

**Executed via Subagent-Driven Development on an isolated worktree
(`.claude/worktrees/phase-47-reference-alignment`, branch
`worktree-phase-47-reference-alignment`), 2026-09-13. 5 tasks, per-task Sonnet review
(implementers on Haiku, one Sonnet-tier fix loop), whole-branch Opus final review,
one Sonnet-dispatched fix wave, zero unresolved Critical/Important findings.**

## Source and scope

A new 8-page AI-Studio-generated reference prototype (`lfd-erp-front-end-design (3).zip`,
supplied 2026-09-13) was diffed page-by-page against the live app. Full findings are in
the companion spec, `docs/superpowers/plans/2026-09-13-phase-47-design-reference-alignment.md`.
Headline finding: most of the reference already matched what Phases 45/46/46.1 shipped
(5-group nav, marine-accent tokens, `DataTable` chrome, dashboard KPI-row-plus-grid) — this
was a refinement pass, not a redirection. Per explicit user decision, this phase shipped
only the mechanical, zero-new-query, zero-access-control-change deltas; two structural
items (POS split-pane, D-13; the dashboard revenue/expense chart + time-range toggle,
D-14) were deliberately deferred to their own future phases, and several reference
pages implying new features/data the app doesn't have (a standalone Clinical worklist
page, a Settings restructure, Customers' patient-status/location/verified columns,
Dashboard's receivables/staff-on-duty/patient-flow KPIs) were rejected outright as
out of scope, not silently dropped.

## What shipped

1. **Appointments page adopts `PageHeader`** (`src/app/(dashboard)/appointments/page.tsx`)
   — replaced a raw `<h1>` + standalone GET form with `PageHeader`'s `title`/`actions`/
   `filters` props, matching every Reports page's established pattern (Phase 40.4). A
   task-review fix round corrected the "Book appointment" action to `size="touch"`,
   matching the sibling Filter button's touch-target height under this project's
   density-split rule (Appointments is a clinical/touch-first screen, not a
   mouse-driven list page like Customers, whose exact pattern the task brief had
   mirrored too literally).
2. **Stock page gains a KPI row** (`src/app/(dashboard)/stock/page.tsx`) — "Total
   products tracked" / "Critical stock" cards above `StockTable`, computed from the
   page's existing `rows` array. The final whole-branch review caught a real bug the
   per-task review missed: `rows.length` counts `productStock` docs (one per
   branch+product), overcounting for org-wide roles whose query is unfiltered across
   branches — fixed to `new Set(rows.map(r => r.productId)).size` for a correct
   distinct-product count.
3. **`StockTable` merges Product+SKU into one `TwoLineCell` column** (desktop only;
   mobile card view untouched) — the first of two `TwoLineCell` adoptions this phase
   makes toward TD-19.
4. **Sales log page gains a KPI row** (`src/app/(dashboard)/pos/sales/page.tsx`) —
   "Revenue today" / "Transactions today" cards, with revenue excluding voided sales
   from the total and the voided count surfaced as a delta line rather than hidden, per
   this project's standing reporting rule. The pre-existing cashier-name-resolution and
   branch-locked-query logic were verified byte-identical across the rewrite.
5. **`CustomerTable` merges Name+Phone into one `TwoLineCell` column** (desktop only;
   mobile card view untouched) — the second `TwoLineCell` adoption, per TD-19's own
   naming of this exact pairing (not Name+ID, which would surface raw Firestore doc IDs).

**Cross-cutting fix, found by the final whole-branch review, not either per-task
review:** `TwoLineCell` (`src/components/ui/DataTable.tsx`) shipped with no `title`
prop, silently dropping the native hover-tooltip both `StockTable` and `CustomerTable`
previously had on their truncated identity cell — a real regression visible in both
tables at once, and inconsistent within a single `CustomerTable` row (its Email cell
on the very next line still had a tooltip). Fixed by adding an optional `title?:
string` prop to `TwoLineCell` itself, wired at both call sites; `LowStockWidget.tsx`
(the only other consumer) is unaffected by the additive, optional prop.

**Also fixed in the same final wave:** Appointments' Doctor `<select>` had no
accessible name (a pre-existing gap moved verbatim by Task 1's rewrite, surviving
Phase 38.5's WCAG AA pass) — associated via `htmlFor`/`id="appointments-doctor-filter"`,
matching `reports/sales/page.tsx`'s established `<page-context>-<field>` id convention.

## Explicitly not in this phase

D-13 (POS split-pane rebuild of `CheckoutForm.tsx`) and D-14 (dashboard revenue/expense
two-series chart + 7D/30D/3M toggle, needs a `buildRevenueTrend` data-layer change)
remain open backlog items for their own future phases. Every "needs a decision" item
from the spec (Clinical worklist page, Settings restructure, Dashboard
receivables/staff-on-duty/patient-flow KPIs, Customers' patient-status/location/verified
columns) was rejected, not deferred — none imply an approved product direction.

## Gates

`tsc --noEmit` clean, `eslint src tests` clean, `npm run build` succeeds (confirmed
independently by the final review, not just claimed by implementers), **605/605 unit
tests** (585 baseline + 20 new across 5 test files). The emulator-wrapped `npm test`
could not be run in this sandboxed environment (`firestore-debug.log`: a Java/Netty
`Unable to establish loopback connection` — a sandbox networking restriction, confirmed
pre-existing and unrelated to this phase's changes, since none of the 5 tasks touch a
Firestore-backed code path). This is the same class of environment limitation this
project has repeatedly and honestly documented for `resize_window` and screen-reader
testing — named here rather than glossed over.

## Scope confirmed exact

The final review verified via the full-branch diff that exactly 12 files changed:
the 5 named source files (`appointments/page.tsx`, `stock/page.tsx`, `StockTable.tsx`,
`pos/sales/page.tsx`, `CustomerTable.tsx`), one additional primitive file
(`src/components/ui/DataTable.tsx`, for the `title` prop fix), 5 new test files, and
2 planning docs (this report makes a third). Zero touches to `CheckoutForm.tsx`, any
Firestore query or transaction, any capability constant, or `permissions.ts`.

## Tech debt

`docs/tech-debt.md`'s TD-19 entry updated with a Phase 47 progress note: Stock and
Customers now use `TwoLineCell`; **TD-19 remains open** — Products (`ProductTable.tsx`)
and Staff (`StaffTable.tsx`) name+ID/name+role columns, and the ~20-spot `EmptyState`
adoption from Phase 45's own backlog, are still unaddressed. No new tech debt opened
by this phase.

## Rulings made during execution

1. **Task 1 fix-round ruling:** the plan's own prescribed code for the "Book
   appointment" link (`buttonVariants()`, no size argument) was wrong — Appointments
   is a touch-first clinical screen (its own Filter button already proves this via
   `size="touch"`), and the plan's instruction to mirror the Customers page (a
   non-touch, mouse-driven list page) too literally missed this project's documented
   density-split rule. Fixed to `buttonVariants({ size: 'touch' })`. Cost if wrong: a
   cosmetic 44px-vs-32px touch-target mismatch on one button, cheap to reverse.
2. **Task 3 report-correction ruling:** the implementer's own task report (a
   git-ignored SDD-workspace scratch artifact, never merged to main) claimed this
   task "closes TD-19." Corrected the report text directly rather than dispatching a
   full fix-round + re-review cycle for one sentence in a file that ships nowhere;
   the actual shipped code, comments, and commit message were independently confirmed
   accurate by the same review. Cost if wrong: none — the workspace is deleted before
   merge, and TD-19's real tech-debt entry was updated separately and correctly by
   this same phase's final documentation step.
3. **Final review, 3 Important findings → one fix wave:** the KPI double-count
   (Stock), the `TwoLineCell` title-tooltip regression (Stock + Customers), and the
   Appointments accessible-name gap were all judged real, small, isolated, and
   low-risk (no query/capability/transaction touched), so all three were folded into
   one fix wave per this workflow's own guidance rather than a follow-up phase. Cost
   if wrong: worst case is a cosmetic/labeling revert, nothing risking data integrity
   or access control.

## Outstanding, not code

None. This phase's live-verification posture matches Phase 46.1's own precedent: pure
presentation chrome (KPI cards computed from already-fetched data, a shared-primitive
tooltip prop, one column merge per table, one PageHeader adoption) with zero
data/query/capability-logic touched, the same class of change Phase 46.1 shipped
without a live `erp-lfd` check. A manual desktop spot-check (~1280px) of the two merged
`TwoLineCell` columns on Stock and Customers is worth two minutes whenever the app is
next opened, since source-text tests structurally cannot verify visual truncation
behavior — `resize_window` remains broken in this environment (6+ recorded failures
across Phases 24/36/38/45), so this was not attempted here either.

## Next

Phase 48 (or whichever number is next) candidates, in rough priority order: D-13 (POS
split-pane), D-14 (dashboard revenue/expense chart), or any of the tech-debt items
still open in `docs/tech-debt.md`. User's call.
