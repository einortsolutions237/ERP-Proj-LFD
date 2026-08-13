# Responsive Rollout — Completion Report

**Date:** 2026-08-13
**Result:** Complete, whole-branch review-clean (Opus: Ready to merge — Yes, zero Critical/Important). Committed on `main`, not pushed.

## What shipped

Extended the Phase 38.4 `md:hidden` mobile-card pattern (canonical: `ProductTable.tsx`) to every remaining list/table screen, so the whole app is responsive across desktop/tablet/mobile for user testing. Built via subagent-driven-development (7 implementation tasks + final review), presentation-only.

- **All 14 `*Table.tsx` now have mobile cards** (was 3): Customer, Supplier, Service, Staff, Department, Branch, Appointments, seminar Attendance, AuditLog, Settings, RoleReassignment — plus the pre-existing Product/Stock/Sales.
- **Page-level tables:** Expenses, Payroll, Leave, Leave-review, Attendance, and all six Reports tables (Sales ×3, Inventory ×2, P&L ×1) gained mobile cards.
- **RoleMatrix:** full stacked-per-role mobile view (not the horizontal-scroll fallback), reusing the same `RoleCapabilityEditor`.

## Verification

- `tsc --noEmit` clean; `eslint` 38 problems (baseline, **0 new** — after a config fix ignoring `scripts/**`, the demo Node scripts that had added 12 spurious `no-require-imports` errors); **641/641 tests** (unchanged — presentation-only).
- Opus whole-branch review confirmed mechanically: only 22 wrapper-className lines deleted branch-wide; zero added lines touch queries/guards/handlers; every dual-mount id collision closed via `-card-` infix or `useId()`; handlers/`LeaveReviewButtons`/`RoleCapabilityEditor` reused not forked.
- **Manual mobile walkthrough is the remaining acceptance step** (`resize_window` is broken in-environment) — see `docs/superpowers/plans/2026-08-13-responsive-rollout-mobile-checklist.md`. Seeded demo data makes each screen's reflow verifiable against real content.

## Commits (on `main`)

`db7a154` (T1 Customer/Supplier/Service) · `79754d3` (T2 Staff/Dept/Branch) · `3aec1f1` (T3 Appointments/Seminar-attendance/PendingDeliveries) · `f6b9690` (T4 AuditLog/Settings/RoleReassignment) · `e144391` (T5 Expenses/Payroll/Leave/Attendance pages) · `870282b` (T6 Reports) · `01b4cd6` (T7 RoleMatrix) · `118fccb` (eslint chore) · `66c9aa5` (checklist).

## Deferred minors (none block merge)

1. **RoleMatrix.tsx:106-107** — mobile re-derives `override`/`effective` byte-identically to desktop (`:53-54`); two sites to keep in sync if capability resolution ever changes. Optional: hoist to one `ROLES.map`.
2. **RoleMatrix.tsx:120** — `RoleCapabilityEditor` dual-mounted; each instance seeds `useState` from props independently. Only one is ever visible; the hidden one would show stale checkboxes if the breakpoint is crossed mid-edit. Accepted limitation (same class as Phase 38.4). Note: Settings/Appointments/RoleReassignment keep their edit state in the *parent*, so they're actually better — RoleCapabilityEditor is the lone exception.
3. **BranchTable.tsx:103-109** — a desktop empty-state row (`colSpan={5}`) was added that didn't exist at base. Benign and improves consistency (all sibling tables have one), but was outside the stated presentation-only scope — named here rather than absorbed silently.
4. **RoleMatrix.tsx:22,48** — minor idiom drift (`space-y-4`/`p-4` and class order) vs the branch-wide `space-y-3`/`p-3`; functionally identical, denser spacing justified by content. Not worth churning.
5. **SettingsTable.tsx:~266** — desktop edit input lacks a label/`aria-label` (pre-existing); the new card input got an `sr-only` label, so the two halves now disagree on a11y. One-line `aria-label` fix whenever Settings is next touched.

## Other deferred (cosmetic, from per-task reviews)

- AppointmentsTable cancel-reason input lacks `min-h-11` (secondary control; surrounding buttons have it).
- RoleReassignmentTable desktop lacks an empty-state row (card has one; now the only such table without one).
- Wrapped `<table>` blocks not re-indented under new wrappers (whitespace only).
- Report wide tables lack inner `overflow-x-auto` in the `md:block` shell (cosmetic; unlikely to overflow at `md`).
