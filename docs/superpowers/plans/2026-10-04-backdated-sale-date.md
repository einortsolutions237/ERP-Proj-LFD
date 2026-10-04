# Backdated Sale Date Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a cashier record a sale under a date other than today (up to 30 days back, never future, reason required when backdating), without touching the sale-creation transaction's existing money/stock logic at all.

**Architecture:** Two new fields on `Sale` (`saleDate`, `saleDateReason`) added alongside the untouched, immutable `createdAt`. A single conditional validation block in `POST /api/sales`, entirely before the transaction begins; the transaction's only change is two new keys in one existing `tx.set()` call. Revenue reports and the dashboard trend widget switch their date-range query from `createdAt` to `saleDate`. The UI, Sales Log, and sale detail page surface a "Backdated" badge wherever a sale's `saleDate` differs from its real entry date.

**Tech Stack:** Next.js App Router (Server Components + Route Handlers), TypeScript, Firebase Admin SDK, Firestore, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-04-backdated-sale-date-design.md`

## Global Constraints

- `getAdminFirestore()` takes no arguments.
- Every route wraps its body in `try { ... } catch (err) { if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status }); throw err }`.
- `createdAt` in `api/sales/route.ts` is NEVER read from the request body and that does not change — it stays exactly `new Date()`, set unconditionally. No task in this plan touches the transaction's read order, the idempotency check, the receipt-counter logic, the stock-decrement logic, or the backorder logic.
- Dates from the client arrive as a plain `YYYY-MM-DD` string (an HTML `<input type="date">`'s native value), parsed server-side as `` `${value}T00:00:00.000Z` `` — identical to how `src/lib/reports/sales.ts`'s own `parseRange` already parses date-string inputs.
- A sale is **backdated** exactly when `saleDate`'s calendar day is earlier than the real server date at creation time — never stored as a separate boolean, always derived by comparison, so it can never drift.
- New files follow this codebase's exact existing patterns shown per-task below from the real files they mirror.
- This sandboxed environment cannot start the Firestore emulator — integration tests are written test-first per this project's TDD convention but cannot be executed here. `tsc --noEmit`, `eslint`, `npx vitest run tests/unit`, and `npm run build` are the reliable gates.

---

## File Structure

**New files:**
- `src/lib/pos/isBackdatedSale.ts` — pure helper comparing two timestamps' calendar days
- `tests/unit/isBackdatedSale.test.ts`

**Modified files:**
- `src/lib/types/sale.ts` — add `saleDate`, `saleDateReason` to `Sale`
- `src/app/api/sales/route.ts` — validation block + two new `tx.set()` keys + audit detail
- `src/lib/reports/sales.ts` — `buildSalesReport`'s query switches from `createdAt` to `saleDate`
- `src/lib/dashboard/revenueTrend.ts` — its own independent query switches from `createdAt` to `saleDate`
- `firestore.indexes.json` — new composite index for `saleDate`
- `src/lib/pos/getSaleDetail.ts` — thread `saleDate`/`saleDateReason`/derived `backdated` through `SaleDetail`
- `src/app/(dashboard)/pos/sales/[id]/page.tsx` — printed date uses `saleDate`; "Backdated" badge
- `src/components/pos/SalesTable.tsx` — "Backdated" badge in the Status column (mobile + desktop)
- `src/app/(dashboard)/pos/sales/page.tsx` — thread `saleDate` into `SaleRow`
- `src/components/pos/CheckoutForm.tsx` — the "Backdate this sale" reveal panel + payload wiring
- `tests/setup/fixtures.ts` — `seedSale` gains optional `saleDate`/`saleDateReason`, defaulting to `createdAt`
- `tests/integration/sales.test.ts` — new test cases for the validation block
- `CLAUDE.md` — phase-completion paragraph

---

### Task 1: Types, pure helper, and Firestore index

**Files:**
- Modify: `src/lib/types/sale.ts`
- Create: `src/lib/pos/isBackdatedSale.ts`
- Modify: `firestore.indexes.json`
- Test: `tests/unit/isBackdatedSale.test.ts`

**Interfaces:**
- Produces: `Sale.saleDate: FirebaseFirestore.Timestamp`, `Sale.saleDateReason: string | null`, `isBackdatedSale(saleDate: Date, createdAt: Date): boolean`.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/isBackdatedSale.test.ts
import { describe, it, expect } from 'vitest'
import { isBackdatedSale } from '@/lib/pos/isBackdatedSale'

describe('isBackdatedSale', () => {
  it('is false when saleDate and createdAt fall on the same UTC calendar day', () => {
    const createdAt = new Date('2026-10-04T14:32:00.000Z')
    const saleDate = new Date('2026-10-04T00:00:00.000Z')
    expect(isBackdatedSale(saleDate, createdAt)).toBe(false)
  })

  it('is true when saleDate is an earlier calendar day than createdAt', () => {
    const createdAt = new Date('2026-10-04T14:32:00.000Z')
    const saleDate = new Date('2026-09-20T00:00:00.000Z')
    expect(isBackdatedSale(saleDate, createdAt)).toBe(true)
  })

  it('is false when saleDate and createdAt are the exact same instant', () => {
    const now = new Date('2026-10-04T14:32:00.000Z')
    expect(isBackdatedSale(now, now)).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/isBackdatedSale.test.ts`
Expected: FAIL — the module doesn't exist yet.

- [ ] **Step 3: Implement the pure helper**

Create `src/lib/pos/isBackdatedSale.ts`:

```typescript
// A sale is "backdated" exactly when its saleDate falls on an earlier UTC
// calendar day than when it was actually entered (createdAt) — never stored
// as a separate flag, always derived here so it can never drift out of sync
// with the two real timestamps it's computed from.
export function isBackdatedSale(saleDate: Date, createdAt: Date): boolean {
  const saleDay = Date.UTC(saleDate.getUTCFullYear(), saleDate.getUTCMonth(), saleDate.getUTCDate())
  const createdDay = Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate())
  return saleDay < createdDay
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/isBackdatedSale.test.ts`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Add the two new fields to the `Sale` type**

In `src/lib/types/sale.ts`, add to the `Sale` interface (after `receiptNumber: number | null`):

```typescript
  saleDate: FirebaseFirestore.Timestamp
  saleDateReason: string | null
```

- [ ] **Step 6: Add the new Firestore composite index**

In `firestore.indexes.json`, insert a new entry into the `indexes` array, immediately after the existing two `sales`-collection entries (right after the `customerId`+`branchId`+`createdAt` entry, before the `leaveRequests` block begins):

```json
    {
      "collectionGroup": "sales",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "branchId", "order": "ASCENDING" },
        { "fieldPath": "saleDate", "order": "DESCENDING" }
      ]
    },
```

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors (the two new `Sale` fields are additive; nothing reads them yet).

- [ ] **Step 8: Commit**

```bash
git add src/lib/types/sale.ts src/lib/pos/isBackdatedSale.ts firestore.indexes.json tests/unit/isBackdatedSale.test.ts
git commit -m "feat(sale-date): add saleDate/saleDateReason to Sale, backdated-detection helper, index"
```

---

### Task 2: `seedSale` fixture extension

**Files:**
- Modify: `tests/setup/fixtures.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `seedSale` accepts optional `saleDate?: Date` and `saleDateReason?: string | null`, both defaulting from `input.createdAt`/`null` so every existing caller across the whole test suite keeps working byte-identically.

- [ ] **Step 1: Extend the fixture**

In `tests/setup/fixtures.ts`, modify `seedSale`'s input type and the `ref.set()` call:

```typescript
export async function seedSale(input: {
  branchId: string
  total: number
  createdAt: Date
  saleDate?: Date
  saleDateReason?: string | null
  voidedAt?: Date | null
  voidedBy?: string
  lineItems?: SaleLineItem[]
  payments?: SalePayment[]
  cashierUid?: string
  customerId?: string | null
}): Promise<{ id: string }> {
  const db = getAdminFirestore()
  const ref = db.collection('sales').doc()
  await ref.set({
    branchId: input.branchId,
    lineItems: input.lineItems ?? [],
    subtotal: input.total,
    discountAmount: 0,
    taxAmount: 0,
    total: input.total,
    payments: input.payments ?? [{ method: 'cash', amount: input.total, reference: null }],
    cashierUid: input.cashierUid ?? 'test-cashier',
    customerId: input.customerId ?? null,
    clientIdempotencyKey: null,
    voidedAt: input.voidedAt ?? null,
    voidedBy: input.voidedAt ? (input.voidedBy ?? 'test-voider') : null,
    voidReason: input.voidedAt ? 'test void' : null,
    createdAt: input.createdAt,
    saleDate: input.saleDate ?? input.createdAt,
    saleDateReason: input.saleDateReason ?? null,
  })
  return { id: ref.id }
}
```

(This is the ONLY change in this file — every other fixture is untouched. The default `saleDate: input.createdAt` means every one of this fixture's existing callers across the test suite keeps seeding byte-identical documents, just with one more field that happens to mirror `createdAt`.)

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add tests/setup/fixtures.ts
git commit -m "test(sale-date): extend seedSale fixture with optional saleDate/saleDateReason"
```

---

### Task 3: `POST /api/sales` validation and write

**Files:**
- Modify: `src/app/api/sales/route.ts`
- Modify: `tests/integration/sales.test.ts`

**Interfaces:**
- Consumes: `isBoundedString` (`@/lib/validation`, already imported in this file).
- Produces: no new exports — this task only adds request validation and two new write-payload keys to the existing POST handler.

- [ ] **Step 1: Write the failing integration tests**

Append to `tests/integration/sales.test.ts` (inside the existing `describe('POST /api/sales — full transaction behavior', ...)` block, after the last existing `it(...)`):

```typescript
  it('defaults saleDate to the same calendar day as createdAt when omitted', async () => {
    const res = await withSession(cashierCookie, () =>
      postSale(saleRequest({ lineItems: [{ type: 'product', itemId: productId, quantity: 1 }], payments: [{ method: 'cash', amount: 1000 }] }))
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const saleDoc = await getAdminFirestore().collection('sales').doc(body.id).get()
    const sale = saleDoc.data()!
    expect(sale.saleDate.toMillis()).toBe(sale.createdAt.toMillis())
    expect(sale.saleDateReason).toBeNull()
  })

  it('accepts an explicit saleDate of today with no reason required', async () => {
    const todayStr = new Date().toISOString().slice(0, 10)
    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDate: todayStr,
        })
      )
    )
    expect(res.status).toBe(201)
  })

  it('accepts a backdated saleDate with a reason, within the 30-day window', async () => {
    const tenDaysAgo = new Date()
    tenDaysAgo.setUTCDate(tenDaysAgo.getUTCDate() - 10)
    const dateStr = tenDaysAgo.toISOString().slice(0, 10)

    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDate: dateStr,
          saleDateReason: 'Recorded late, customer paid in person on the day',
        })
      )
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const saleDoc = await getAdminFirestore().collection('sales').doc(body.id).get()
    const sale = saleDoc.data()!
    expect(sale.saleDate.toDate().toISOString().slice(0, 10)).toBe(dateStr)
    expect(sale.saleDateReason).toBe('Recorded late, customer paid in person on the day')

    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'sale_create')
      .where('targetUid', '==', body.id)
      .get()
    expect(auditSnap.docs[0].data().details.backdated).toBe(true)
  })

  it('rejects a backdated saleDate with no reason', async () => {
    const tenDaysAgo = new Date()
    tenDaysAgo.setUTCDate(tenDaysAgo.getUTCDate() - 10)
    const dateStr = tenDaysAgo.toISOString().slice(0, 10)

    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDate: dateStr,
        })
      )
    )
    expect(res.status).toBe(400)
  })

  it('rejects a future saleDate', async () => {
    const tomorrow = new Date()
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    const dateStr = tomorrow.toISOString().slice(0, 10)

    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDate: dateStr,
          saleDateReason: 'test',
        })
      )
    )
    expect(res.status).toBe(400)
  })

  it('rejects a saleDate more than 30 days in the past', async () => {
    const tooOld = new Date()
    tooOld.setUTCDate(tooOld.getUTCDate() - 31)
    const dateStr = tooOld.toISOString().slice(0, 10)

    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDate: dateStr,
          saleDateReason: 'test',
        })
      )
    )
    expect(res.status).toBe(400)
  })

  it('a reason sent for a non-backdated sale is ignored and stored as null', async () => {
    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
          saleDateReason: 'should be ignored',
        })
      )
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const saleDoc = await getAdminFirestore().collection('sales').doc(body.id).get()
    expect(saleDoc.data()!.saleDateReason).toBeNull()
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/sales.test.ts`
Expected: FAIL — `saleDate`/`saleDateReason` aren't validated or written yet. (This sandbox's Firestore emulator cannot start, so confirm the failure is "assertion failure against a field that doesn't exist" or connection-related, not a logic bypass, then proceed — full pass/fail confirmation is a live-environment step, the same limitation recorded on every recent phase.)

- [ ] **Step 3: Implement the validation block and write changes**

In `src/app/api/sales/route.ts`, add this validation block after the existing `clientIdempotencyKey` block (right before `const db = getAdminFirestore()`):

```typescript
    let saleDate: Date | null = null
    let saleDateReason: string | null = null
    const todayUtc = new Date()
    todayUtc.setUTCHours(0, 0, 0, 0)

    if ('saleDate' in body && body.saleDate !== undefined && body.saleDate !== null && body.saleDate !== '') {
      if (typeof body.saleDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.saleDate)) {
        return NextResponse.json({ error: 'saleDate must be a string in YYYY-MM-DD format, or omitted' }, { status: 400 })
      }
      const parsedSaleDate = new Date(`${body.saleDate}T00:00:00.000Z`)
      if (isNaN(parsedSaleDate.getTime())) {
        return NextResponse.json({ error: 'saleDate is not a valid date' }, { status: 400 })
      }
      if (parsedSaleDate.getTime() > todayUtc.getTime()) {
        return NextResponse.json({ error: 'saleDate cannot be in the future' }, { status: 400 })
      }
      const thirtyDaysAgoUtc = new Date(todayUtc)
      thirtyDaysAgoUtc.setUTCDate(thirtyDaysAgoUtc.getUTCDate() - 30)
      if (parsedSaleDate.getTime() < thirtyDaysAgoUtc.getTime()) {
        return NextResponse.json({ error: 'saleDate cannot be more than 30 days in the past' }, { status: 400 })
      }
      saleDate = parsedSaleDate
    }

    // Backdated iff an explicit saleDate was given AND it's strictly before
    // today — a chosen date of "today" behaves identically to omitting the
    // field entirely, matching isBackdatedSale's own calendar-day semantics.
    const isBackdatedRequest = saleDate !== null && saleDate.getTime() < todayUtc.getTime()
    if (isBackdatedRequest) {
      if (!isBoundedString(body.saleDateReason)) {
        return NextResponse.json({ error: 'saleDateReason is required when saleDate is not today' }, { status: 400 })
      }
      saleDateReason = body.saleDateReason.trim()
    }
```

Then in the transaction, change the write section. Find:

```typescript
        // ---- WRITES ----
        tx.set(saleRef, {
          branchId: user.branchId,
          lineItems: resolvedLineItems,
          subtotal,
          discountAmount,
          taxAmount,
          total,
          receiptNumber,
          payments,
          cashierUid: user.uid,
          customerId,
          clientIdempotencyKey,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
          createdAt: new Date(),
        })
```

Replace with:

```typescript
        // ---- WRITES ----
        const now = new Date()
        tx.set(saleRef, {
          branchId: user.branchId,
          lineItems: resolvedLineItems,
          subtotal,
          discountAmount,
          taxAmount,
          total,
          receiptNumber,
          payments,
          cashierUid: user.uid,
          customerId,
          clientIdempotencyKey,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
          createdAt: now,
          saleDate: saleDate ?? now,
          saleDateReason,
        })
```

Finally, update the audit log call at the end of the function. Find:

```typescript
    await writeAuditLog({
      action: 'sale_create',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: saleRef.id,
      branchId: user.branchId,
      details: {
        lineItems: committed.resolvedLineItems,
        subtotal: committed.subtotal,
        discountAmount,
        taxAmount: 0,
        total: committed.total,
        payments,
        customerId,
        backorders: committed.backorders,
      },
    })
```

Replace with:

```typescript
    await writeAuditLog({
      action: 'sale_create',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: saleRef.id,
      branchId: user.branchId,
      details: {
        lineItems: committed.resolvedLineItems,
        subtotal: committed.subtotal,
        discountAmount,
        taxAmount: 0,
        total: committed.total,
        payments,
        customerId,
        backorders: committed.backorders,
        ...(isBackdatedRequest ? { backdated: true, saleDate: saleDate!.toISOString(), reason: saleDateReason } : {}),
      },
    })
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/sales.test.ts`
Expected: PASS in a live environment with the Firestore emulator running (cannot be confirmed in this sandbox — see Global Constraints).

- [ ] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit` and `npx eslint src/app/api/sales/route.ts`
Expected: clean.

- [ ] **Step 6: Run the full unit suite to confirm no regression**

Run: `npx vitest run tests/unit`
Expected: fully green, same count as before plus Task 1's 3 new tests.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/sales/route.ts tests/integration/sales.test.ts
git commit -m "feat(sale-date): validate and record a cashier-settable sale date, 30-day backdating window"
```

---

### Task 4: Revenue reports read `saleDate`

**Files:**
- Modify: `src/lib/reports/sales.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: no signature change to `buildSalesReport` — only its internal query's filtered field changes. `buildPnLReport` (`src/lib/reports/pnl.ts`) needs no changes at all, since it delegates 100% of its revenue figure to `buildSalesReport`.

- [ ] **Step 1: Update the query**

In `src/lib/reports/sales.ts`, inside `buildSalesReport`, find:

```typescript
  let query: FirebaseFirestore.Query = isBranchLocked(user.role)
    ? db.collection('sales').where('branchId', '==', user.branchId)
    : db.collection('sales')
  query = query.where('createdAt', '>=', start).where('createdAt', '<=', end)
```

Replace with:

```typescript
  let query: FirebaseFirestore.Query = isBranchLocked(user.role)
    ? db.collection('sales').where('branchId', '==', user.branchId)
    : db.collection('sales')
  query = query.where('saleDate', '>=', start).where('saleDate', '<=', end)
```

No other line in this file changes — the aggregation logic below (revenue totals, by-branch, by-payment-method, top-sellers) is unaffected, since it only reads fields unrelated to the date filter itself.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Attempt the existing report tests**

Run: `npx vitest run tests/integration` (or the specific report test file if one exists — search for it, e.g. `tests/integration/salesReport.test.ts` or similar)
Expected: connection-refused in this sandbox (no emulator). If any such test seeds sales via `seedSale` without an explicit `saleDate`, Task 2's fixture default (`saleDate: input.createdAt`) means those tests' existing assertions keep working unchanged once run in a live environment — confirm this reasoning holds by reading the actual test file's seed calls; if any test seeds a sale and asserts on date-range filtering using a `createdAt` far outside the fixture's default-matching `saleDate`, it would already be covered correctly, since both fields default to the same value.

- [ ] **Step 4: Commit**

```bash
git add src/lib/reports/sales.ts
git commit -m "feat(sale-date): buildSalesReport (and P&L via delegation) filter by saleDate, not createdAt"
```

---

### Task 5: Dashboard revenue-trend widget reads `saleDate`

**Files:**
- Modify: `src/lib/dashboard/revenueTrend.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: no signature change to `buildRevenueTrend` — only its internal query and day-bucketing key change.

**Context:** unlike `buildPnLReport`, this file does NOT delegate to `buildSalesReport` — it has its own independent Firestore query and its own day-bucketing logic, so it needs its own, separate fix.

- [ ] **Step 1: Update the query and bucketing key**

In `src/lib/dashboard/revenueTrend.ts`, find:

```typescript
  let query: FirebaseFirestore.Query = isBranchLocked(user.role)
    ? db.collection('sales').where('branchId', '==', user.branchId)
    : db.collection('sales')
  query = query.where('createdAt', '>=', start).where('createdAt', '<=', end)
  const snap = await query.get()
```

Replace with:

```typescript
  let query: FirebaseFirestore.Query = isBranchLocked(user.role)
    ? db.collection('sales').where('branchId', '==', user.branchId)
    : db.collection('sales')
  query = query.where('saleDate', '>=', start).where('saleDate', '<=', end)
  const snap = await query.get()
```

Then find:

```typescript
  for (const doc of snap.docs) {
    const sale = doc.data() as Sale
    if (sale.voidedAt) continue // voided sales never contribute to revenue, matching buildSalesReport
    const key = dayKey(sale.createdAt.toDate())
    byDay.set(key, (byDay.get(key) ?? 0) + sale.total)
  }
```

Replace with:

```typescript
  for (const doc of snap.docs) {
    const sale = doc.data() as Sale
    if (sale.voidedAt) continue // voided sales never contribute to revenue, matching buildSalesReport
    const key = dayKey(sale.saleDate.toDate())
    byDay.set(key, (byDay.get(key) ?? 0) + sale.total)
  }
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Run the full unit suite**

Run: `npx vitest run tests/unit`
Expected: fully green — there is a regression test from Phase 46.1 confirming the revenue chart card's DOM position (`fef32cd test(phase-46.1): lock in revenue chart card's first-position DOM order`); confirm it is unaffected (it tests layout order, not data values).

- [ ] **Step 4: Commit**

```bash
git add src/lib/dashboard/revenueTrend.ts
git commit -m "feat(sale-date): dashboard revenue-trend widget buckets by saleDate, not createdAt"
```

---

### Task 6: Sale detail page — printed date and "Backdated" badge

**Files:**
- Modify: `src/lib/pos/getSaleDetail.ts`
- Modify: `src/app/(dashboard)/pos/sales/[id]/page.tsx`

**Interfaces:**
- Consumes: `isBackdatedSale` (Task 1).
- Produces: `SaleDetail` gains `saleDate: string`, `backdated: boolean`, `saleDateReason: string | null`.

- [ ] **Step 1: Thread the new fields through `getSaleDetail`**

In `src/lib/pos/getSaleDetail.ts`, add the import:

```typescript
import { isBackdatedSale } from './isBackdatedSale'
```

Add to the `SaleDetail` interface (after `createdAt: string`):

```typescript
  saleDate: string
  backdated: boolean
  saleDateReason: string | null
```

In the function body, add before the `return` statement:

```typescript
  const saleDateJs = sale.saleDate.toDate()
  const createdAtJs = sale.createdAt.toDate()
  const backdated = isBackdatedSale(saleDateJs, createdAtJs)
```

Add to the returned object (after `createdAt: sale.createdAt.toDate().toISOString(),`):

```typescript
    saleDate: saleDateJs.toISOString(),
    backdated,
    saleDateReason: sale.saleDateReason,
```

- [ ] **Step 2: Update the sale detail page**

In `src/app/(dashboard)/pos/sales/[id]/page.tsx`, find:

```typescript
  const createdAtDisplay = new Date(sale.createdAt).toLocaleString()
```

Replace with:

```typescript
  const createdAtDisplay = new Date(sale.createdAt).toLocaleString()
  const saleDateDisplay = new Date(sale.saleDate).toLocaleDateString()
```

Find the heading block (the `<p className="text-sm text-slate">` showing `createdAtDisplay`) and the Voided badge block:

```tsx
            <p className="text-sm text-slate">
              {createdAtDisplay} &middot; {sale.branchName} &middot; Cashier {sale.cashierName}
            </p>
            {sale.customerName && <p className="text-sm text-slate">Customer: {sale.customerName}</p>}
            {sale.voided ? (
```

Replace with:

```tsx
            <p className="text-sm text-slate">
              {createdAtDisplay} &middot; {sale.branchName} &middot; Cashier {sale.cashierName}
            </p>
            {sale.customerName && <p className="text-sm text-slate">Customer: {sale.customerName}</p>}
            {sale.backdated && (
              <div className="mt-2 space-y-1">
                <Badge tone="warning">Backdated</Badge>
                <p className="text-sm text-slate">
                  Dated {saleDateDisplay}, entered {createdAtDisplay} — {sale.saleDateReason}
                </p>
              </div>
            )}
            {sale.voided ? (
```

Find the printed receipt's date line:

```tsx
            <span className="shrink-0">Date: {createdAtDisplay}</span>
```

Replace with:

```tsx
            <span className="shrink-0">Date: {saleDateDisplay}</span>
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Run the full unit suite**

Run: `npx vitest run tests/unit`
Expected: fully green, no regression.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pos/getSaleDetail.ts "src/app/(dashboard)/pos/sales/[id]/page.tsx"
git commit -m "feat(sale-date): sale detail page shows saleDate on receipt, Backdated badge with reason"
```

---

### Task 7: Sales Log — "Backdated" badge

**Files:**
- Modify: `src/components/pos/SalesTable.tsx`
- Modify: `src/app/(dashboard)/pos/sales/page.tsx`

**Interfaces:**
- Consumes: `isBackdatedSale` (Task 1).
- Produces: `SaleRow` gains `backdated: boolean`.

- [ ] **Step 1: Thread `backdated` into the parent page's mapper**

In `src/app/(dashboard)/pos/sales/page.tsx`, add the import:

```typescript
import { isBackdatedSale } from '@/lib/pos/isBackdatedSale'
```

Find:

```tsx
  const sales: SaleRow[] = snap.docs.map((d) => {
    const { voidedAt, ...data } = d.data()
    return {
      id: d.id,
      ...data,
      createdAt: data.createdAt?.toDate?.().toISOString() ?? '',
      voided: voidedAt != null,
      cashierName: cashierNames[data.cashierUid as string] ?? (data.cashierUid as string),
    } as SaleRow
  })
```

Replace with:

```tsx
  const sales: SaleRow[] = snap.docs.map((d) => {
    const { voidedAt, saleDate, ...data } = d.data()
    return {
      id: d.id,
      ...data,
      createdAt: data.createdAt?.toDate?.().toISOString() ?? '',
      voided: voidedAt != null,
      backdated: saleDate && data.createdAt ? isBackdatedSale(saleDate.toDate(), data.createdAt.toDate()) : false,
      cashierName: cashierNames[data.cashierUid as string] ?? (data.cashierUid as string),
    } as SaleRow
  })
```

(`saleDate` is destructured out alongside `voidedAt` specifically so the raw Firestore Timestamp never leaks into the `...data` spread passed to a Client Component — the same reasoning this file already applies to `voidedAt`.)

- [ ] **Step 2: Update `SaleRow` and `SalesTable`**

In `src/components/pos/SalesTable.tsx`, find:

```typescript
export type SaleRow = Omit<Sale, 'createdAt' | 'voidedAt'> & {
  id: string
  createdAt: string
  voided: boolean
  cashierName: string
}
```

Replace with:

```typescript
export type SaleRow = Omit<Sale, 'createdAt' | 'voidedAt' | 'saleDate'> & {
  id: string
  createdAt: string
  voided: boolean
  backdated: boolean
  cashierName: string
}
```

Find the mobile card's badge line:

```tsx
                {row.voided && <Badge tone="error" className="shrink-0">Voided</Badge>}
```

Replace with:

```tsx
                <div className="flex shrink-0 gap-1">
                  {row.voided && <Badge tone="error">Voided</Badge>}
                  {row.backdated && <Badge tone="warning">Backdated</Badge>}
                </div>
```

Find the desktop table's Status cell:

```tsx
                    <DataTableCell>
                      {row.voided && <Badge tone="error">Voided</Badge>}
                    </DataTableCell>
```

Replace with:

```tsx
                    <DataTableCell>
                      <div className="flex gap-1">
                        {row.voided && <Badge tone="error">Voided</Badge>}
                        {row.backdated && <Badge tone="warning">Backdated</Badge>}
                      </div>
                    </DataTableCell>
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Run the full unit suite**

Run: `npx vitest run tests/unit`
Expected: fully green.

- [ ] **Step 5: Commit**

```bash
git add src/components/pos/SalesTable.tsx "src/app/(dashboard)/pos/sales/page.tsx"
git commit -m "feat(sale-date): Backdated badge in the Sales Log (mobile + desktop)"
```

---

### Task 8: Checkout UI — set a custom sale date

**Files:**
- Modify: `src/components/pos/CheckoutForm.tsx`

**Interfaces:**
- Consumes: `Button`, `Badge` (already imported in this file), `useFocusTrap` (already imported).
- Produces: no new exports — adds local state and a new collapsible panel to the existing component.

- [ ] **Step 1: Add state and the date-bound helpers**

In `src/components/pos/CheckoutForm.tsx`, add to the imports:

```typescript
import { CalendarClock } from 'lucide-react'
```

Add alongside the existing `customerPickerOpen` state declarations:

```typescript
  const [backdatePanelOpen, setBackdatePanelOpen] = useState(false)
  const [saleDateInput, setSaleDateInput] = useState('')
  const [saleDateReason, setSaleDateReason] = useState('')
  const backdateTrapRef = useFocusTrap(backdatePanelOpen)

  const todayStr = new Date().toISOString().slice(0, 10)
  const minSaleDateStr = (() => {
    const d = new Date()
    d.setUTCDate(d.getUTCDate() - 30)
    return d.toISOString().slice(0, 10)
  })()
  const isBackdating = saleDateInput !== '' && saleDateInput !== todayStr
```

- [ ] **Step 2: Add the collapsible panel to the JSX**

Add this block near the customer-picker panel (as a sibling section, same card styling):

```tsx
        <div className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
          {!backdatePanelOpen && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-ink">
                {isBackdating ? `Dated ${saleDateInput}` : 'Dated today'}
              </span>
              <Button
                id="pos-backdate-trigger"
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setBackdatePanelOpen(true)}
              >
                <CalendarClock size={16} aria-hidden className="mr-1" />
                Backdate this sale
              </Button>
            </div>
          )}

          {backdatePanelOpen && (
            <div
              ref={backdateTrapRef}
              className="space-y-3"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setBackdatePanelOpen(false)
                }
              }}
            >
              <div>
                <label htmlFor="pos-sale-date" className="block text-sm font-medium text-ink">
                  Sale date
                </label>
                <input
                  id="pos-sale-date"
                  type="date"
                  min={minSaleDateStr}
                  max={todayStr}
                  value={saleDateInput}
                  onChange={(e) => setSaleDateInput(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
                />
              </div>
              {isBackdating && (
                <div>
                  <label htmlFor="pos-sale-date-reason" className="block text-sm font-medium text-ink">
                    Reason (required)
                  </label>
                  <textarea
                    id="pos-sale-date-reason"
                    required
                    value={saleDateReason}
                    onChange={(e) => setSaleDateReason(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
                  />
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setBackdatePanelOpen(false)
                  document.getElementById('pos-backdate-trigger')?.focus()
                }}
              >
                Done
              </Button>
            </div>
          )}
        </div>
```

- [ ] **Step 3: Wire the payload**

Find the existing payload construction:

```typescript
    const payload = {
      lineItems: cart.map((line) => ({ type: line.type, itemId: line.itemId, quantity: line.quantity })),
      discountAmount: discount,
      payments: payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({ method: p.method, amount: Number(p.amount), reference: p.reference.trim() || null })),
      customerId: customerId ?? null,
    }
```

Replace with:

```typescript
    const payload = {
      lineItems: cart.map((line) => ({ type: line.type, itemId: line.itemId, quantity: line.quantity })),
      discountAmount: discount,
      payments: payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({ method: p.method, amount: Number(p.amount), reference: p.reference.trim() || null })),
      customerId: customerId ?? null,
      ...(isBackdating ? { saleDate: saleDateInput, saleDateReason: saleDateReason.trim() } : {}),
    }
```

(When the cashier never opens the panel, `saleDateInput` stays `''`, `isBackdating` stays `false`, and the payload omits `saleDate`/`saleDateReason` entirely — checkout behaves byte-identically to today for the default case, exactly as the spec requires.)

- [ ] **Step 4: Add a client-side submit guard**

In `handleSubmit`, right after `setSubmitting(true)`, add:

```typescript
    if (isBackdating && saleDateReason.trim() === '') {
      setError('A reason is required when backdating a sale.')
      setSubmitting(false)
      return
    }
```

- [ ] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit` and `npx eslint src/components/pos/CheckoutForm.tsx`
Expected: clean (confirms the new raw `<input>`/`<textarea>` elements are fine per this project's lint rules — only raw `<button>` is banned, not other form elements; and confirms `Button`'s `size="sm"` variant is valid).

- [ ] **Step 6: Run the full unit suite**

Run: `npx vitest run tests/unit`
Expected: fully green.

- [ ] **Step 7: Commit**

```bash
git add src/components/pos/CheckoutForm.tsx
git commit -m "feat(sale-date): checkout UI to backdate a sale, collapsed by default"
```

---

### Task 9: Documentation

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing.

- [ ] **Step 1: Add a phase-completion paragraph**

Read a couple of recent phase paragraphs first (e.g. Phase 48, Phase 49) to match the exact voice before writing. Insert a new paragraph after the most recent phase paragraph in CLAUDE.md's history, before "## Separately tracked, from Maxim directly", covering: the two new `Sale` fields, the 30-day/no-future bound, the required-reason rule, which files now read `saleDate` instead of `createdAt` for reporting (`buildSalesReport`/`buildPnLReport` via delegation/`buildRevenueTrend`), the explicit statement that the sale-creation transaction's money/stock logic was never touched, the accepted consequence that the receipt-number counter stays tied to real creation order (not `saleDate`) so a backdated receipt's number won't necessarily sort against its printed date the way neighboring receipts' do, and the real gate numbers (fill in the actual `tsc`/`eslint`/`npm run build`/full-unit-suite results once Tasks 1–8 have actually run — do not fabricate a number here).

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs(sale-date): record phase completion in CLAUDE.md"
```

---

## Post-implementation notes for whoever executes this plan

- Every integration test in Tasks 3/4/5 requires the Firestore emulator, which this planning environment could not start — confirm they actually pass in a real environment before considering this phase done.
- Live verification against real `erp-lfd` data (creating a real backdated sale, confirming the receipt shows the right date, confirming the Sales Report attributes it to the right day) is a manual step for Maxim.
- The new Firestore index is inert until `firebase deploy --only firestore:indexes` is run against the real project — this must happen before the branch-filtered or date-ranged report queries are exercised live, or they will fail with `FAILED_PRECONDITION`, the same class of gap caught in the Treatment Payment Plans feature's final review.
