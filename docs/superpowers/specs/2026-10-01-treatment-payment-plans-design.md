# Treatment Payment Plans — Design

**Date**: 2026-10-01
**Status**: Approved by Maxim, ready for implementation planning.

## Problem

Patients are charged a total treatment cost that varies per case (illness severity,
treatment scope, the patient's own financial situation) and is not a fixed catalog
price. The company's standard schedule is three installments — 50% / 35% / 15% of
the total — but patients are explicitly allowed to pay in whatever amounts and at
whatever cadence they can afford, as long as the cumulative schedule is eventually
met. Today, nothing in the system supports this: a `Treatment` record has no cost
field at all, and the `Sale`/checkout model requires `sum(payments) === total`
exactly, with no partial-payment or balance-due concept anywhere (CLAUDE.md's
existing note that "treatment/consultation payment reuses the existing POS flow
entirely" assumed a flat, fixed-price consultation fee — a materially different
shape of problem than a variable, multi-month installment plan).

This spec adds a standalone treatment-plan/payment module, independent of POS and
of P&L, per the explicit decision that profit/loss accounting for a treatment is
too complex to fold into the existing Sales Report / P&L and should instead be its
own income figure.

## Decisions on record (confirmed with Maxim before this spec was written)

- Setting/editing a plan's total cost: `doctor`, `cashier`, `super_admin`.
- Recording a payment: `cashier`, `super_admin` only (not doctor).
- One plan per illness episode. A patient accumulates multiple plans over their
  history (one finishes, a new illness gets a new plan) — never a single running
  "patient tab."
- The 50/35/15 split is tracked as **cumulative percentage thresholds** against
  total cost, not per-payment bucket assignment — a single large payment can
  satisfy multiple installments at once.
- The 8-week clock starts on the plan's **first recorded payment**, not on
  diagnosis/plan-creation. Installment 1 due at +4 weeks, installment 2 at +6
  weeks, installment 3 (full payment) at +8 weeks.
- A missed deadline is **purely informational** (a visible overdue flag) — no
  blocking of treatment, lab orders, or anything else in the system.
- Editing `totalCost` later is allowed and recalculates the percentage thresholds
  immediately, but never resets `firstPaymentAt` — the clock, once started, is
  anchored to the real first payment.
- Plan/payment visibility (patient-page level): `doctor`, `cashier`, `super_admin`,
  `medical_secretary`, `general_manager`.
- Aggregate "Treatment Income" report visibility: `super_admin`, `finance_admin`,
  `general_manager` — deliberately excludes `cashier` (narrow operational access
  to a given patient's plan vs. broad financial access to the org-wide total,
  the same split already used elsewhere in this app, e.g. `branch_manager` holding
  stock access but not `inventory.catalog.manage`).
- Treatment plans/payments are **org-wide**, like `customers` and `treatments` —
  not branch-locked — since a patient can be seen at any branch.
- Treatment income is **not** merged into the existing P&L revenue total; it is
  its own report, reading from its own ledger.
- A customer may have more than one **active** plan at the same time (e.g. two
  concurrent illnesses) — there is no uniqueness constraint enforced. Nothing in
  the stated workflow requires blocking this, and it is simpler not to.

## Data model

### `treatmentPlans` (one doc per illness episode)

```ts
interface TreatmentPlan {
  id: string
  customerId: string
  treatmentId: string | null   // the originating Treatment record, if one exists
  branchId: string             // server-derived from the acting user at creation, never client-supplied
  totalCost: number
  amountPaid: number           // server-maintained only, same rule as productStock.quantity — never client-settable
  firstPaymentAt: Timestamp | null  // set exactly once, by the first payment ever recorded against this plan
  status: 'active' | 'completed'
  createdBy: string
  createdAt: Timestamp
  updatedAt: Timestamp
}
```

### `treatmentPayments` (immutable ledger — same convention as `stockMovements` / `payrollRecords`)

```ts
interface TreatmentPayment {
  id: string
  planId: string
  customerId: string
  branchId: string             // server-derived from the acting user, same as the plan
  amount: number                // must be > 0
  method: 'cash' | 'mtn_momo' | 'orange_money'   // reuses the exact enum SalePayment already uses
  reference: string | null      // optional MoMo/Orange confirmation code, same UX as SalePayment.reference
  recordedBy: string
  createdAt: Timestamp
}
```

No installment-tier field is stored anywhere on either doc — tier completion and
due dates are computed live from `totalCost`, `amountPaid`, and `firstPaymentAt`,
the same "reports compute on demand" philosophy this project already applies to
revenue reports. Storing a precomputed tier would risk drifting the moment
`totalCost` is edited.

### Firestore rules

Both collections default-deny, matching every other collection in this app:
```
match /treatmentPlans/{planId} { allow read, write: if false; }
match /treatmentPayments/{paymentId} { allow read, write: if false; }
```

## Capabilities (standalone constants, not composed by reference)

| Capability | Role list | Grants |
|---|---|---|
| `clinical.treatmentPlan.manage` | `['super_admin', 'doctor', 'cashier']` | Create a plan; edit its `totalCost` |
| `clinical.treatmentPayment.record` | `['super_admin', 'cashier']` | Record a payment against an active plan |
| `clinical.treatmentPlan.view` | `['super_admin', 'doctor', 'cashier', 'medical_secretary', 'general_manager']` | See a patient's plan(s), balance, installment status, payment history |
| `reports.treatmentIncome.view` | `['super_admin', 'finance_admin', 'general_manager']` | See the aggregate Treatment Income report |

`clinical.treatmentPlan.view` is deliberately **not** `CLINICAL_VIEW_ROLES` by
reference — that constant also backs diagnosis/treatment-record access, and
reusing it would silently couple an unrelated future change. This matches the
pattern already established for `nurse`/`lab_staff`/`medical_secretary` each
needing their own standalone clinical capability list.

All four capabilities are checked via `hasEffectiveCapability` (never
`hasCapability` directly), per the Phase 39 rule, so a future role-capability
override can reach this module like every other capability in the app.

## Server logic

### Creating a plan — `POST /api/treatment-plans`
Requires `clinical.treatmentPlan.manage`. Body: `customerId` (must reference an
existing customer), `totalCost` (positive number), `treatmentId` (optional,
must reference an existing treatment belonging to the same customer — same
validation shape `api/lab-orders/route.ts` already applies to its own
`treatmentId` field). `branchId`/`createdBy` are server-derived from the acting
user, never client-supplied — mirroring exactly how `POST /api/treatments`
already derives `doctorUid`/`branchId` today. No transaction needed (a single
new, fully-formed doc with no counters to touch).

### Editing cost — `PATCH /api/treatment-plans/[planId]`
Requires `clinical.treatmentPlan.manage`. Only `totalCost` is editable, only
while `status === 'active'`. Writes a `treatment_plan_cost_change` audit entry
with full before/after values (not the thin TD-1-style gap).

### Recording a payment — `POST /api/treatment-plans/[planId]/payments`
Requires `clinical.treatmentPayment.record`. Body: `amount` (positive number),
`method`, optional `reference`. Runs in a Firestore transaction (per this
project's standing rule: any read-check-write on a numeric quantity needs a real
transaction, not a plain read-then-write):
1. Read the plan. Reject (409) if `status !== 'active'` — a completed plan is
   immutable, the same way a voided sale can never be voided twice.
2. Write the new `treatmentPayments` doc.
3. `amountPaid += amount` on the plan.
4. If `firstPaymentAt` was null, set it to `now()` — this is what starts the
   8-week clock exactly once, on the real first payment.
5. If the new `amountPaid >= totalCost`, flip `status` to `'completed'`.

No cap on overpayment — if a payment pushes `amountPaid` past `totalCost`, the
plan simply completes; there is no refund/credit mechanism, deliberately out of
scope (YAGNI — nothing in the stated workflow calls for one).

### Installment/status computation — `src/lib/clinical/treatmentPlanStatus.ts`

A pure, unit-testable function (same shape as the existing `isLowStock` helper),
computed on every read, never persisted:

```ts
function getTreatmentPlanStatus(plan: TreatmentPlan, now = new Date()): {
  installments: Array<{
    targetAmount: number   // cumulative — 50%, 85%, 100% of totalCost
    dueDate: Date | null   // firstPaymentAt + 4/6/8 weeks; null if firstPaymentAt is null
    met: boolean           // amountPaid >= targetAmount
    overdue: boolean       // !met && dueDate !== null && now > dueDate
  }>
}
```

If `firstPaymentAt` is null (no payment yet recorded), no installment can be
`overdue` — the clock has not started.

## UI

A new `TreatmentPlanSection` inside `ClinicalSection.tsx` on the customer detail
page, gated by `clinical.treatmentPlan.view`:
- Lists all of a patient's plans, most recent first. Each shows total cost,
  amount paid, balance remaining, and the 3-installment breakdown (target
  amount, due date, status badge: met / pending / overdue).
- If `clinical.treatmentPlan.manage`: "New treatment plan" action, and "Edit
  cost" on an active plan.
- If `clinical.treatmentPayment.record`: "Record payment" form on an active
  plan (amount, method, optional reference) — same payment-method enum and
  reference-field UX as `CheckoutForm.tsx`, so cashiers see one consistent
  pattern for recording money received.
- A `status: 'completed'` plan renders read-only; a new plan can always be
  created for a new illness.

## Reporting — Treatment Income report

New page `/reports/treatment-income`, gated by `reports.treatmentIncome.view`,
following the existing on-demand report pattern (`reports/sales.ts`,
`reports/inventory.ts` — no new aggregate/summary collection):
- Total income over a selectable date range, optionally filtered by branch for
  org-wide roles (matching the existing Reports module convention).
- A line-item table: date, patient name, amount, method — same shape as the
  Sales Report's own breakdown table.
- CSV export via the existing `toCsv()` / `<DownloadCsvButton>` pattern used by
  every other report.
- Deliberately **not** merged into the P&L report or its revenue total — this
  gets recorded as a one-line addition to CLAUDE.md's Reporting section so a
  future phase doesn't read the omission as an oversight.

## Audit logging

Three new `AuditAction` entries, following this project's full-detail standard
(not the thin TD-1-style gap this file's own Audit log section calls out):
- `treatment_plan_create` — `{ customerId, totalCost, treatmentId }`
- `treatment_plan_cost_change` — `{ from: totalCost, to: totalCost }`
- `treatment_payment_record` — `{ planId, amount, method }`

## Explicitly out of scope (YAGNI)

- No refund/credit mechanism for overpayment.
- No automated notification/reminder for an approaching or missed deadline
  (the existing Cloud-Function notification pattern is a plausible future
  extension, not built here — the requirement as stated is a visible flag,
  not a push notification).
- No enforcement/blocking tied to a missed deadline anywhere else in the app.
- No merge with P&L/Sales Report revenue totals.
- No multi-currency support — XAF only, matching the rest of the app.

## Testing approach

Following this project's TDD convention: integration tests for all three new
API routes (plan creation, cost edit with audit trail, payment recording
including the transaction's first-payment-sets-clock and
completion-at-total-cost behavior, and the 409 on paying into a completed
plan), plus unit tests for `getTreatmentPlanStatus` covering the exact
100k-then-50k-against-a-200k-threshold scenario from the original request, and
for the report's aggregation logic. As with recent phases, the Firestore
emulator cannot start in this sandboxed environment — tests will be written
test-first per convention but live execution against real `erp-lfd` remains a
manual verification step, the same limitation already on record for Phases
44/47/48.
