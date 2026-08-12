# Demo data — user-testing seed

Reproducible, reversible demo dataset for `erp-lfd`, so the live app presents as a
populated, believable product for UI/UX user testing and stakeholder review.

## What it does

Seeds ~280 documents across ~23 collections, spread across both real branches
(Douala, Yaoundé) and the last ~60 days, attributed to the real per-role staff
accounts. Every seeded document is tagged **`_demo: true`** and uses a deterministic
**`demo-*`** doc ID.

- **batch 1** — catalog (products/services/suppliers), `productStock`, customers,
  sales (varied payments incl. split, a few voided, consistent `stockMovements`),
  expenses, payroll, leave requests, attendance.
- **batch 2** — clinical (treatments, appointments incl. upcoming, lab orders +
  results, nursing visits, demographics, shared intake questionnaire), seminars +
  attendance, messaging threads + messages, notifications.

## Properties

- **Idempotent** — deterministic IDs and absolute `set()`s (no `FieldValue.increment`),
  so re-running overwrites rather than duplicates. (Attendance IDs embed the date, so
  re-running on a later day adds new day rows — expected; all still `_demo`-tagged.)
- **Non-destructive** — only adds; never touches or deletes non-demo data. The shared
  `intakeQuestionnaire/default` is seeded only if it does not already exist.
- **Reversible** — `cleanup.js` deletes every `_demo: true` doc across all collections.

## Usage

Run from the repo root (scripts read `../../.env.local` for the `erp-lfd` Admin SDK
credentials — the same file `npm run dev` uses):

```bash
node scripts/demo/seed-batch1.js
node scripts/demo/seed-batch2.js
# ...to remove all demo data:
node scripts/demo/cleanup.js
```

## Notes

- These scripts hardcode `erp-lfd`'s real branch IDs and staff UIDs (not secrets) for
  realistic attribution — they are specific to this project's production database.
- `stockMovements` from demo sales keep `productStock` consistent so Dashboard,
  Reports, and the Sales Log all agree. A few products are deliberately left below
  their reorder threshold to populate the low-stock alerts.
