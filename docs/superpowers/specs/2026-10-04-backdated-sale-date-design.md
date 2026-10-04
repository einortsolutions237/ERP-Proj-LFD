# Backdated Sale Date — Design

**Date**: 2026-10-04
**Status**: Approved by Maxim, ready for implementation planning.

## Problem

A sale sometimes genuinely happens on one day but can't be entered into the
system until later (a missed shift, a slow period, a cashier catching up on
paperwork). Today, `POST /api/sales` always stamps the sale's one and only
timestamp (`createdAt`) with the literal moment the API call is made — there
is no way to record "this sale happened on Monday" if it's actually being
entered on Thursday. The receipt, the Sales Log, and every revenue report
all show the entry moment as if it were the sale moment.

This spec adds a cashier-settable "sale date," bounded and audited, without
touching the sale-creation transaction's existing, already-reviewed
money/stock logic (idempotency, the sequential receipt-number counter,
stock decrements, backorder handling) at all.

## Decisions on record (confirmed with Maxim before this spec was written)

- **Two separate timestamps, not one.** `createdAt` stays exactly as it is
  today — server-set, immutable, the real moment the entry was made. A new,
  separate `saleDate` field is what the cashier can set. Nothing that
  currently depends on `createdAt` (idempotency, the receipt counter, stock
  movement writes) changes at all.
- **Reports group by `saleDate`, not `createdAt`.** "Monday's revenue" means
  sales dated Monday, matching what's printed on the receipt and what a
  branch manager reconciling that day's cash would expect — not literal
  entry timing.
- **Past only, 30 days back, never future.** `saleDate` must satisfy
  `today - 30 days <= saleDate <= today`. A future date is always rejected
  — there is no legitimate business reason to post-date a sale, only reasons
  to misuse it.
- **No extra role restriction.** Whoever can already create a sale
  (`cashier`, `branch_manager`, `super_admin`, per `CASHIER_BRANCH_MGR`) can
  also set its date. This is treated as filling a gap in the normal checkout
  flow, not a separate elevated capability.
- **A reason is required whenever the sale is actually backdated**, the same
  pattern this project already uses for voiding a sale (`voidReason`). A
  same-day sale (the default, overwhelming common case) carries no reason
  and nothing about its payload changes from today's behavior.
- **Backdated sales are visibly flagged**, not silently altered — a badge in
  the Sales Log and on the sale detail page, showing the real entry date and
  the stated reason alongside the sale date itself.
- **This is a creation-time setting only.** There is no route or UI to edit
  `saleDate` on an already-created sale after the fact — the same posture
  this project already takes toward the sale record in general (a sale is
  never edited after creation; voiding is the only post-creation mutation,
  and it doesn't touch dates).

## Data model

### `Sale` (two new fields; everything else unchanged)

```ts
interface Sale {
  // ...existing fields unchanged, including createdAt...
  saleDate: FirebaseFirestore.Timestamp        // defaults to "today" when omitted
  saleDateReason: string | null                 // non-null only when backdated
}
```

`createdAt` is never read from the request body today and that does not
change — it stays `new Date()`, set unconditionally inside the existing
transaction, exactly as now.

A sale is **backdated** precisely when `saleDate`'s calendar day (in the
server's timezone, consistent with how every other date-range check in this
app already works) differs from the real calendar day `createdAt` falls on.
This is never stored as a separate boolean — it's always derived from
comparing the two timestamps, so it can never drift out of sync with them.

## Server logic — `POST /api/sales`

This task touches **only the request-body validation and the two new fields
written into the existing `tx.set(saleRef, ...)` call** — not the
transaction's read order, the idempotency check, the receipt-counter logic,
the stock-decrement logic, or the backorder logic. All of those stay exactly
as Phase 44/18/18.1 left them.

Added validation, before the existing transaction begins (mirroring the
exact shape of every other optional-field validation block already in this
route):

1. If `'saleDate' in body` and it's not `undefined`/`null`/`''`: the client
   sends it as a plain `YYYY-MM-DD` string (the native value format of an
   HTML `<input type="date">`, and the same format `buildSalesReport`'s own
   `startDate`/`endDate` query params already use). Parse it as
   `` `${saleDate}T00:00:00.000Z` `` — UTC midnight on that calendar day,
   identical to how `parseRange` in `src/lib/reports/sales.ts` already
   parses its own date-string inputs. Reject 400 if the string doesn't match
   this shape or produces an invalid date.
2. Resolve "today" as the server's current date at request time (UTC,
   consistent with this project's existing date-range helpers in
   `src/lib/reports/sales.ts`). Reject 400 if the parsed `saleDate` is after
   today, or more than 30 days before today.
3. If `saleDate` is omitted entirely, default it to today (i.e. behave
   exactly as the app does now — this must never become a required field).
4. Determine `isBackdated` by comparing `saleDate`'s calendar day to today's.
   - If backdated: `saleDateReason` is required (`isBoundedString`, same
     length cap as other reason-style fields in this app, e.g. `voidReason`).
     Reject 400 if missing or empty.
   - If not backdated: `saleDateReason` is always stored as `null`,
     regardless of what the request body sent for it (never silently store
     a reason on a same-day sale).

The transaction's existing `tx.set(saleRef, { ... })` call gains exactly two
new fields, `saleDate` and `saleDateReason`, alongside the unchanged
`createdAt: new Date()`. No other line in the transaction changes.

### Audit logging

The existing `sale_create` audit entry's `details` gains, only when the sale
is backdated: `{ backdated: true, saleDate, reason: saleDateReason }`. A
same-day sale's audit entry is unchanged from today.

## Reports

`buildSalesReport` (`src/lib/reports/sales.ts`) and `buildPnlReport`
(which reuses it for revenue) switch their Firestore date-range filter from
`sales.createdAt` to `sales.saleDate`. The dashboard revenue-trend widget,
which calls the same builder, is covered by the same change with no
separate work.

**This will very likely require a new Firestore composite index** — the
existing `sales` indexes are built around `createdAt`
(`branchId`+`createdAt`, `customerId`+`branchId`+`createdAt`); a query
filtering by `saleDate` instead needs its own equivalent entries in
`firestore.indexes.json`. This is called out explicitly here so it isn't
missed the way the equivalent gap was first caught only at final review on
the Treatment Payment Plans feature — the implementation plan must include
adding and (eventually, by Maxim) deploying these indexes as its own task,
not an afterthought.

## UI

### Checkout (`CheckoutForm.tsx`)

A collapsed-by-default control — a small calendar-icon button near the
total, labeled to backdate the sale, matching this form's existing
reveal-on-click pattern (the same shape as its customer-picker panel).
Clicking it reveals:
- A date input, bounded to `[today - 30 days, today]` via the input's own
  `min`/`max` attributes (client-side convenience; the server validates
  independently and is the actual authority).
- A reason textarea, shown only once a date other than today is selected,
  and required before submit in that case.

If the cashier never opens this control, the payload sent to
`POST /api/sales` omits `saleDate`/`saleDateReason` entirely — checkout
behaves byte-identically to today for the default case.

### Printed receipt

The printed date switches from `sale.createdAt` to `sale.saleDate`.

### Sales Log / sale detail page

Any sale where `saleDate`'s calendar day differs from `createdAt`'s gets a
small "Backdated" badge (warning tone, matching this app's existing
non-error-but-notable badge convention — e.g. low-stock, overdue). The sale
detail page additionally shows the real entry date and the stored reason
next to the badge.

## Explicitly out of scope (YAGNI)

- No route or UI to change `saleDate` on an already-created sale — creation-
  time only, matching this project's "a sale is never edited after
  creation" posture.
- No additional approval workflow (e.g. a manager sign-off) beyond the
  required reason text — the reason plus the visible badge are the agreed
  oversight mechanism, not a blocking approval step.
- No change to void logic, stock-decrement logic, the idempotency-key
  mechanism, or the sequential receipt-number counter. The counter
  continues to increment in creation order regardless of `saleDate` — a
  backdated sale's receipt number will not necessarily sort consistently
  against its printed date relative to neighboring receipts. This is a
  known, accepted consequence of keeping the counter tied to real issuance
  order (matching the physical paper booklet), not a defect to fix here.
- No retroactive recomputation of past reports — once a sale is backdated
  into an earlier period, any report already generated for that period
  before the backdated sale existed simply won't have included it; reports
  are computed on-demand from live data, so re-running the same report
  later picks it up automatically, per this project's existing "reports
  read on-demand" design.

## Testing approach

Following this project's TDD convention: integration tests for the
`POST /api/sales` validation additions (rejects a future date, rejects a
date more than 30 days back, requires a reason when backdated, rejects a
reason when not backdated, defaults correctly when `saleDate` is omitted,
writes the correct audit detail), plus tests for the switched report
date-range filter. As with every recent phase, this sandboxed environment
cannot start the Firestore emulator, so these tests will be written
test-first but their actual execution — and live verification against real
`erp-lfd` data — remain manual steps, the same limitation already on record
for Phases 44/47/48/49.
