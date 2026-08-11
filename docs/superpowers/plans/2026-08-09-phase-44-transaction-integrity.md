# Phase 44 — Transaction Integrity (H-3, M-1, M-10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the three transaction-path integrity findings from the phase-41-baseline audit — H-3 (voided sale leaves a fulfillable backorder + fulfilment never decrements stock), M-1 (POS idempotency check isn't atomic under concurrent replay), and M-10 (stock routes write to `productStock` keyed on unvalidated product/branch IDs).

**Architecture:** All three live in this app's most-protected Firestore transactions (`api/sales/route.ts`, `api/sales/[id]/void/route.ts`, `api/pending-deliveries/[id]/fulfill/route.ts`, `api/stock/transfer/route.ts`, `api/stock/movements/route.ts`). Each fix adds reads/writes **inside the existing `runTransaction`**, preserving the "all reads before any writes" ordering Firestore requires. No new async boundaries, no parallel transaction logic.

**Tech Stack:** Next.js App Router route handlers (Node runtime, Firebase Admin SDK), Firestore transactions, Vitest against the Firestore emulator (`firebase emulators:exec`, JRE required), the existing `tests/setup/{mockSession,fixtures}` harness. New collection `saleIdempotency`.

## Global Constraints

- **Opus-tier review for every task** — all three findings touch the transaction paths TD-2's precedent governs. Task reviews AND the final whole-branch review run on the most capable model. This is the batched transaction review the audit asked for; do not fragment it.
- **Preserve the reads-before-writes invariant.** Every new `tx.get` goes in the READS block before the first `tx.set`/`tx.update`/`tx.create`. A read after a write throws at runtime.
- **`resultingQuantity` snapshot pattern (TD-2).** Any new `stockMovements` write computes and stores `resultingQuantity` inside the same transaction (current − delta), never reconstructed later. `onLowStock` reads this field.
- **Do NOT touch the same-branch-transfer guard** at `api/stock/transfer/route.ts:38` (`sourceBranchId === body.destBranchId` → 400). It is already correct; the register explicitly says don't "fix" it.
- **Do NOT run `npm audit fix --force`** (out of scope; M-12 is Phase 44.1 anyway).
- **Regression test for every finding** (project standing rule). Emulator integration tests that read real persisted Firestore state, not response bodies.
- **Verify with `npx tsc --noEmit`, `npx eslint .`, and `npm test`** (JRE on PATH for the emulator). NOT `npm run build` (fails on Google-Fonts-at-build-time, audit L-3, out of scope).
- **`sale`-decrement types are `'sale'` and the new `'delivery_fulfillment'`.** Void reverses both. `'void'`/`'transfer_*'`/`'restock'`/`'adjustment'`/`'waste'` are never reversed by a void.

## ⚠️ Design decisions to confirm at go-ahead

1. **Void reverses fulfilment movements, not just `type:'sale'`** (Task 4). Today void negates only `type:'sale'` movements (CLAUDE.md documents this). Once fulfilment decrements stock (Task 3, H-3b), a fulfil-then-void sequence would otherwise leave the owed units permanently un-restored. Worked example: sale of 10 with 4 in stock → 4 taken (`sale` −4), 6 owed; replenish +6; fulfil → 6 taken (`delivery_fulfillment` −6); void → today restores only +4, leaving stock 6 short forever. The fix makes void reverse **all** of the sale's decrement movements (`sale` + `delivery_fulfillment`), consistent with void's existing "goods return to stock" semantics. This updates the documented void behavior — flagged as the primary review item. Requires a matching CLAUDE.md edit at wrap-up.
2. **New `stockMovements.type = 'delivery_fulfillment'`** (Task 3). A negative-delta movement written when a pending delivery is fulfilled. It flows through `onLowStock` like any decrement (via `resultingQuantity`) and can legitimately trigger a low-stock notification. If a movement-type display/label map exists anywhere, it must learn this type (Task 3 Step: grep and handle).
3. **New `pendingDeliveries.status = 'cancelled'`** (Task 4). Void sets still-`'pending'` deliveries to `'cancelled'`. The pending-worklist query filters `status == 'pending'`, so cancelled ones drop off correctly. `PendingDelivery` type gains the third status.

---

## File Structure

- `src/app/api/stock/transfer/route.ts` — **Modify.** Add product + source/dest branch existence reads to the transaction (M-10).
- `src/app/api/stock/movements/route.ts` — **Modify.** Add product + branch existence reads to the transaction (M-10).
- `src/app/api/sales/route.ts` — **Modify.** Replace the query-based idempotency check with a `saleIdempotency/{hash}` companion-doc check (`tx.get` on a direct ref + `tx.create`) (M-1).
- `src/app/api/pending-deliveries/[id]/fulfill/route.ts` — **Modify.** Add a defensive `voidedAt` re-check (read parent sale) + decrement `productStock` by `quantityOwed` + write a `delivery_fulfillment` `stockMovements` doc with `resultingQuantity`, all in the transaction (H-3b).
- `src/app/api/sales/[id]/void/route.ts` — **Modify.** Cancel still-pending deliveries for the sale + reverse `delivery_fulfillment` movements in addition to `sale` movements (H-3a + decision 1).
- `src/lib/types/pendingDelivery.ts` — **Modify.** Add `'cancelled'` to the status union.
- `firestore.rules` — **Modify.** Add closed rule for `saleIdempotency`.
- `src/lib/idempotency.ts` — **Create.** `saleIdempotencyDocId(key)` → `sha256` hex (shared, testable).
- `tests/unit/saleIdempotencyId.test.ts` — **Create.** Unit test for the hash helper + determinism.
- `tests/unit/rulesClosed.test.ts` — **Modify or Create.** Assert `saleIdempotency` read+write closed (extend the H-5 pattern from `h5RulesHardening.test.ts`).
- `tests/integration/stockForeignKeys.test.ts` — **Create.** M-10 tests (transfer + movements).
- `tests/integration/salesIdempotency.test.ts` — **Create.** M-1 replay tests.
- `tests/integration/deliveryFulfillment.test.ts` — **Create.** H-3b tests (stock decrement + voidedAt re-check).
- `tests/integration/voidBackorder.test.ts` — **Create.** H-3a tests (pending-delivery cancellation + fulfilment reversal).

---

## Task 1: M-10 — validate product & branch existence in stock transactions

**Files:**
- Modify: `src/app/api/stock/transfer/route.ts:73-74` (add reads in the READS block)
- Modify: `src/app/api/stock/movements/route.ts:77` (add reads in the READS block)
- Test: `tests/integration/stockForeignKeys.test.ts`

**Interfaces:**
- Consumes: existing `AuthError`, `getAdminFirestore`, the transaction structure already in both files.
- Produces: nothing consumed downstream.

- [ ] **Step 1: Write the failing tests**

Create `tests/integration/stockForeignKeys.test.ts`. Mirror the existing `tests/integration/sales.test.ts` harness (`mockNextHeaders()` before importing the route; `withSession`; `resetEmulator`/`seedBranch`/`seedStaff`; seed a real product via the fixtures or a direct Admin write). Cases:

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'
mockNextHeaders()
import { POST as transferPost } from '@/app/api/stock/transfer/route'
import { POST as movementPost } from '@/app/api/stock/movements/route'
import { resetEmulator, seedBranch, seedStaff, seedProduct } from '../setup/fixtures'
// If seedProduct does not exist in fixtures, create the product doc inline via the Admin SDK
// (getAdminFirestore().collection('products').doc(id).set({ name, price, active: true, ... })),
// matching the shape api/sales/route.ts reads (name, price, active).

function req(body: unknown) {
  return new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

describe('stock routes validate product & branch existence (M-10)', () => {
  let branchA: string, branchB: string, product: string, superCookie: string
  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('FK Branch A')).id
    branchB = (await seedBranch('FK Branch B')).id
    product = (await seedProduct({ name: 'FK Product', price: 100 })).id
    superCookie = (await seedStaff({ role: 'super_admin', branchId: branchA, email: 'fk-sa@test.local' })).sessionCookie
  })

  it('transfer to a nonexistent destination branch is rejected 400', async () => {
    const res = await withSession(superCookie, () => transferPost(req({ productId: product, sourceBranchId: branchA, destBranchId: 'no-such-branch', quantity: 1 })))
    expect(res.status).toBe(400)
  })
  it('transfer of a nonexistent product is rejected 400', async () => {
    const res = await withSession(superCookie, () => transferPost(req({ productId: 'no-such-product', sourceBranchId: branchA, destBranchId: branchB, quantity: 1 })))
    expect(res.status).toBe(400)
  })
  it('movement for a nonexistent branch is rejected 400', async () => {
    const res = await withSession(superCookie, () => movementPost(req({ productId: product, branchId: 'no-such-branch', type: 'restock', quantityDelta: 5 })))
    expect(res.status).toBe(400)
  })
  it('movement for a nonexistent product is rejected 400', async () => {
    const res = await withSession(superCookie, () => movementPost(req({ productId: 'no-such-product', branchId: branchA, type: 'restock', quantityDelta: 5 })))
    expect(res.status).toBe(400)
  })
  it('a valid restock still succeeds (regression)', async () => {
    const res = await withSession(superCookie, () => movementPost(req({ productId: product, branchId: branchA, type: 'restock', quantityDelta: 5 })))
    expect(res.status).toBe(201)
  })
  it('a valid transfer still succeeds (regression)', async () => {
    const res = await withSession(superCookie, () => transferPost(req({ productId: product, sourceBranchId: branchA, destBranchId: branchB, quantity: 2 })))
    expect(res.status).toBe(201)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/stockForeignKeys.test.ts`
Expected: the four nonexistent-FK cases currently return **201** (writes succeed against phantom IDs) — that is M-10 reproduced.

- [ ] **Step 3: Add the reads to `transfer/route.ts`**

In the transaction READS block (currently lines 73-74, after `const destSnap = await tx.get(destStockRef)`), add:

```ts
        const productSnap = await tx.get(db.collection('products').doc(productId))
        const sourceBranchSnap = await tx.get(db.collection('branches').doc(sourceBranchId))
        const destBranchSnap = await tx.get(db.collection('branches').doc(destBranchId))
        if (!productSnap.exists) throw new AuthError('productId does not reference an existing product', 400)
        if (!sourceBranchSnap.exists) throw new AuthError('sourceBranchId does not reference an existing branch', 400)
        if (!destBranchSnap.exists) throw new AuthError('destBranchId does not reference an existing branch', 400)
```

Place these `tx.get` calls before the first `tx.set` (the existing writes stay where they are). The existing `sourceSnap`/`destSnap` reads and the insufficient-stock guard are unchanged.

- [ ] **Step 4: Add the reads to `movements/route.ts`**

In the transaction READS block (after `const stockSnap = await tx.get(stockRef)`, currently line 77), add:

```ts
        const productSnap = await tx.get(db.collection('products').doc(productId))
        const branchSnap = await tx.get(db.collection('branches').doc(branchId))
        if (!productSnap.exists) throw new AuthError('productId does not reference an existing product', 400)
        if (!branchSnap.exists) throw new AuthError('branchId does not reference an existing branch', 400)
```

before the first `tx.set`. Existing quantity guard unchanged.

- [ ] **Step 5: Run tests to verify pass**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/stockForeignKeys.test.ts`
Expected: all pass (4 rejections + 2 regressions).

- [ ] **Step 6: Typecheck + commit**

Run: `npx tsc --noEmit` (clean).
```bash
git add src/app/api/stock/transfer/route.ts src/app/api/stock/movements/route.ts tests/integration/stockForeignKeys.test.ts
git commit -m "fix(stock): validate product & branch existence in transfer/movement transactions (M-10)"
```

---

## Task 2: M-1 — atomic POS idempotency via a companion doc

**Files:**
- Create: `src/lib/idempotency.ts`
- Modify: `src/app/api/sales/route.ts:135-144` (read check) and `:257-270` region (add the companion `tx.create` in the WRITES block)
- Modify: `firestore.rules` (add `saleIdempotency` closed rule)
- Test: `tests/unit/saleIdempotencyId.test.ts`, `tests/integration/salesIdempotency.test.ts`, and extend the rules-closed unit test

**Interfaces:**
- Consumes: `crypto` (Node built-in).
- Produces: `saleIdempotencyDocId(key: string): string`.

- [ ] **Step 1: Write the hash-helper unit test**

Create `tests/unit/saleIdempotencyId.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { saleIdempotencyDocId } from '@/lib/idempotency'

describe('saleIdempotencyDocId', () => {
  it('is deterministic for the same key', () => {
    expect(saleIdempotencyDocId('abc-123')).toBe(saleIdempotencyDocId('abc-123'))
  })
  it('differs for different keys', () => {
    expect(saleIdempotencyDocId('abc-123')).not.toBe(saleIdempotencyDocId('abc-124'))
  })
  it('produces a Firestore-safe id (64 hex chars, no slashes)', () => {
    const id = saleIdempotencyDocId('any/key:with weird\\chars')
    expect(id).toMatch(/^[0-9a-f]{64}$/)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run tests/unit/saleIdempotencyId.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the helper**

Create `src/lib/idempotency.ts`:

```ts
import { createHash } from 'node:crypto'

// A client-supplied idempotency key can contain any string (including '/'),
// which is not a legal Firestore document ID. Hashing it to fixed-length hex
// guarantees a valid, collision-resistant doc ID for the saleIdempotency
// companion collection.
export function saleIdempotencyDocId(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run tests/unit/saleIdempotencyId.test.ts` → PASS.

- [ ] **Step 5: Replace the idempotency read-check in `sales/route.ts`**

Add the import: `import { saleIdempotencyDocId } from '@/lib/idempotency'`.

Replace the current query-based check (lines 135-144) with a direct-ref read on the companion doc (a `tx.get` on a specific `DocumentReference` locks that key even when it does not yet exist — a query on a not-yet-existing key cannot, which is the M-1 bug):

```ts
        let idemRef: FirebaseFirestore.DocumentReference | null = null
        if (clientIdempotencyKey) {
          idemRef = db.collection('saleIdempotency').doc(saleIdempotencyDocId(clientIdempotencyKey))
          const idemSnap = await tx.get(idemRef)
          if (idemSnap.exists) {
            const existingSaleId = idemSnap.data()!.saleId as string
            const existingSaleSnap = await tx.get(db.collection('sales').doc(existingSaleId))
            const data = existingSaleSnap.data()!
            return { existing: true, id: existingSaleId, subtotal: data.subtotal as number, total: data.total as number }
          }
        }
```

Keep this as the FIRST read in the transaction (it already is). All other reads follow. `idemRef` is declared here and used in the WRITES block.

- [ ] **Step 6: Claim the key in the WRITES block**

In the WRITES block, after `tx.set(saleRef, {...})` (right after the sale doc is written, ~line 232), add:

```ts
        if (idemRef) {
          tx.create(idemRef, { saleId: saleRef.id, clientIdempotencyKey, createdAt: new Date() })
        }
```

`tx.create` (not `tx.set`) so a redundant claim fails loudly; combined with the read-lock on `idemRef`, two concurrent replays cannot both create — the second conflicts on commit, retries, reads the now-existing companion doc, and returns the existing sale. The `sales.clientIdempotencyKey` field write stays (useful for tracing); only the *check mechanism* changed.

- [ ] **Step 7: Close the new collection in `firestore.rules`**

Add near the other closed collections:

```
    match /saleIdempotency/{key} {
      allow read, write: if false; // Admin SDK only — POS idempotency ledger, written inside the sale transaction
    }
```

Extend the rules-closed unit test (`tests/unit/h5RulesHardening.test.ts` or a shared `rulesClosed` test) to assert `saleIdempotency` read AND write are `if false`.

- [ ] **Step 8: Write the M-1 integration test**

Create `tests/integration/salesIdempotency.test.ts` (mirror `sales.test.ts` setup). Cases, all reading real Firestore state:
- POST a valid sale with `clientIdempotencyKey: 'k1'` → 201, capture `id`.
- POST the identical body with `clientIdempotencyKey: 'k1'` again → **200**, same `id` (replay short-circuits), and assert only ONE `sales` doc exists for that key and exactly one `saleIdempotency` doc.
- POST with `clientIdempotencyKey: 'k2'` → 201, different id.
- POST without a key → 201 (unchanged path).

- [ ] **Step 9: Run all Task-2 tests + typecheck**

Run: `npx vitest run tests/unit/saleIdempotencyId.test.ts tests/unit/h5RulesHardening.test.ts` and `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/salesIdempotency.test.ts` → all pass. `npx tsc --noEmit` clean.

- [ ] **Step 10: Commit**

```bash
git add src/lib/idempotency.ts src/app/api/sales/route.ts firestore.rules tests/unit/saleIdempotencyId.test.ts tests/unit/h5RulesHardening.test.ts tests/integration/salesIdempotency.test.ts
git commit -m "fix(sales): make POS idempotency atomic via saleIdempotency companion doc + tx.create (M-1)"
```

---

## Task 3: H-3b — fulfilment decrements stock + defensive voided re-check

**Files:**
- Modify: `src/app/api/pending-deliveries/[id]/fulfill/route.ts` (the transaction)
- Test: `tests/integration/deliveryFulfillment.test.ts`

**Interfaces:**
- Consumes: `FieldValue` (add import), `PendingDelivery`, the existing transaction.
- Produces: a `stockMovements` doc of `type: 'delivery_fulfillment'` linked by `saleId` (consumed by Task 4's void reversal).

- [ ] **Step 1: Write the failing tests**

Create `tests/integration/deliveryFulfillment.test.ts`. Build a backorder first: seed a product with low stock, POST a sale (with a customer) whose quantity exceeds stock to create a `pendingDeliveries` doc, then exercise fulfil. Cases:
- Fulfil a pending delivery → 200; assert `productStock` for that branch+product decreased by exactly `quantityOwed`; assert a `stockMovements` doc exists with `type: 'delivery_fulfillment'`, `quantityDelta === -quantityOwed`, `saleId` set, and `resultingQuantity === (stockBefore - quantityOwed)`.
- Fulfil a delivery whose parent sale is already voided → rejected (409), and assert `productStock` did NOT change and the delivery stays `pending` (the defensive re-check).
- Fulfil an already-fulfilled delivery → 409 (existing guard, still holds).

- [ ] **Step 2: Run to verify failure**

Run: `export PATH="...jdk...:$PATH" && npx vitest run tests/integration/deliveryFulfillment.test.ts`
Expected: the stock-decrement assertions fail (fulfilment currently only flips status) and the voided-sale case currently returns 200, not 409 — H-3b reproduced.

- [ ] **Step 3: Implement**

Add `import { FieldValue } from 'firebase-admin/firestore'`. Rewrite the transaction body so the READS (delivery, parent sale, productStock) precede the WRITES:

```ts
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(deliveryRef)
        if (!snap.exists) throw new AuthError('Pending delivery not found', 404)
        const data = snap.data() as PendingDelivery

        // Defensive re-check: a delivery whose parent sale was voided must not be fulfilled.
        const saleSnap = await tx.get(db.collection('sales').doc(data.saleId))
        const stockRef = db.collection('productStock').doc(`${data.branchId}_${data.productId}`)
        const stockSnap = await tx.get(stockRef)

        if (isBranchLocked(user.role) && data.branchId !== user.branchId) {
          throw new AuthError('Can only fulfill pending deliveries for your own branch', 403)
        }
        if (data.status === 'fulfilled') throw new AuthError('This delivery has already been fulfilled', 409)
        if (data.status === 'cancelled') throw new AuthError('This delivery has been cancelled', 409)
        if (saleSnap.exists && saleSnap.data()!.voidedAt) {
          throw new AuthError('Cannot fulfill a delivery for a voided sale', 409)
        }

        const currentQuantity = (stockSnap.data()?.quantity as number | undefined) ?? 0
        const resultingQuantity = currentQuantity - data.quantityOwed

        tx.update(deliveryRef, { status: 'fulfilled', fulfilledBy: user.uid, fulfilledAt: new Date() })
        tx.set(stockRef, { branchId: data.branchId, productId: data.productId, quantity: FieldValue.increment(-data.quantityOwed), updatedAt: new Date() }, { merge: true })
        tx.set(db.collection('stockMovements').doc(), {
          productId: data.productId,
          branchId: data.branchId,
          type: 'delivery_fulfillment',
          quantityDelta: -data.quantityOwed,
          resultingQuantity,
          reason: null,
          actorUid: user.uid,
          createdAt: new Date(),
          transferId: null,
          saleId: data.saleId,
        })
        return { ...data, id: snap.id }
      })
      delivery = result
```

(Adapt the surrounding `let delivery` declaration/try-catch to keep the audit-log call after the transaction, unchanged in shape.)

- [ ] **Step 4: Handle the new movement type in any display map**

Run: `Grep "type === 'sale'|type === 'void'|transfer_out|movementType|MOVEMENT_LABELS" src/` — if a stockMovements-type label/display map exists (e.g. in a StockMovements history component), add a human label for `'delivery_fulfillment'`. If none exists (movements are not rendered by type anywhere), record that in the task report and move on.

- [ ] **Step 5: Run tests + typecheck**

Run the Task-3 suite → pass; `npx tsc --noEmit` clean.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/pending-deliveries/[id]/fulfill/route.ts tests/integration/deliveryFulfillment.test.ts
git commit -m "fix(delivery): fulfilment decrements stock + writes a delivery_fulfillment movement; reject fulfilling a voided sale (H-3b)"
```

---

## Task 4: H-3a — void cancels pending deliveries + reverses fulfilment movements

**Files:**
- Modify: `src/lib/types/pendingDelivery.ts` (status union)
- Modify: `src/app/api/sales/[id]/void/route.ts` (the transaction)
- Test: `tests/integration/voidBackorder.test.ts`

**Interfaces:**
- Consumes: the `delivery_fulfillment` movement type from Task 3; existing void transaction.
- Produces: nothing downstream.

- [ ] **Step 1: Add the `'cancelled'` status**

In `src/lib/types/pendingDelivery.ts`, extend the `status` union to include `'cancelled'` (currently `'pending' | 'fulfilled'`).

- [ ] **Step 2: Write the failing tests**

Create `tests/integration/voidBackorder.test.ts`. Cases:
- Void a sale that has a still-`pending` delivery → 200; assert the `pendingDeliveries` doc's `status === 'cancelled'`.
- Fulfil-then-void: seed stock, create a backorder sale, replenish, fulfil (Task 3 decrements stock and writes a `delivery_fulfillment` movement), then void → assert `productStock` is restored by BOTH the `sale` quantity AND the `delivery_fulfillment` quantity (i.e. the full original sale quantity is back), and assert a `void` movement was written for each reversed decrement.
- Regression: void a normal fully-stocked sale (no backorder) → 200, stock restored by the `sale` movement only, no pending-delivery rows touched.

- [ ] **Step 3: Run to verify failure**

Run: `export PATH="...jdk...:$PATH" && npx vitest run tests/integration/voidBackorder.test.ts`
Expected: the pending-delivery-cancelled assertion fails (void never touches pendingDeliveries) and the fulfil-then-void restoration is short by `quantityOwed` (void only reverses `type:'sale'`) — H-3a reproduced.

- [ ] **Step 4: Implement**

In `void/route.ts`, in the READS block add (before any write): read all this sale's decrement movements (not just `type:'sale'`) and its pending deliveries.

Change the movements read from the type-filtered query to a saleId-only query, and add the pending-deliveries read:

```ts
        const saleSnap = await tx.get(saleRef)
        const saleMovementsSnap = await tx.get(db.collection('stockMovements').where('saleId', '==', id))
        const pendingSnap = await tx.get(db.collection('pendingDeliveries').where('saleId', '==', id))
```

(Single-field `where('saleId','==',id)` needs no composite index. A once-void guarantee means no `type:'void'` movements exist yet at void time, but filter defensively in code anyway.)

Keep the existing existence/already-voided/branch guards. In the WRITES block, reverse every decrement movement:

```ts
        const reversalMovements: { productId: string; branchId: string; quantityDelta: number }[] = []
        for (const movementDoc of saleMovementsSnap.docs) {
          const movement = movementDoc.data()
          // Reverse only the decrement movements this sale created; never re-reverse a prior 'void'.
          if (movement.type !== 'sale' && movement.type !== 'delivery_fulfillment') continue
          const productId = movement.productId as string
          const branchId = movement.branchId as string
          const restoreQuantity = -(movement.quantityDelta as number)
          const stockRef = db.collection('productStock').doc(`${branchId}_${productId}`)
          tx.set(stockRef, { branchId, productId, quantity: FieldValue.increment(restoreQuantity), updatedAt: new Date() }, { merge: true })
          tx.set(db.collection('stockMovements').doc(), {
            productId, branchId, type: 'void', quantityDelta: restoreQuantity, reason: null,
            actorUid: user.uid, createdAt: new Date(), transferId: null, saleId: id,
          })
          reversalMovements.push({ productId, branchId, quantityDelta: restoreQuantity })
        }
        // Cancel any still-pending deliveries for this sale (fulfilled ones are already
        // reversed above via their delivery_fulfillment movement; leave their status).
        for (const dDoc of pendingSnap.docs) {
          if (dDoc.data().status === 'pending') tx.update(dDoc.ref, { status: 'cancelled' })
        }
```

The `void` movements written here do NOT carry `resultingQuantity` (matching the pre-existing behavior — a void's always-positive delta can never trip the low-stock crossing, per TD-2's documented reasoning; `onLowStock` falls back gracefully when the field is absent). The `sale_void` audit-log call stays unchanged.

- [ ] **Step 5: Run tests + full suite + typecheck**

Run the Task-4 suite → pass. Then the adjacent suites that exercise the same transactions, to confirm no regression: `export PATH="...jdk...:$PATH" && npx vitest run tests/integration/sales.test.ts tests/integration/deliveryFulfillment.test.ts tests/integration/voidBackorder.test.ts`. `npx tsc --noEmit` clean.

- [ ] **Step 6: Commit**

```bash
git add src/lib/types/pendingDelivery.ts src/app/api/sales/[id]/void/route.ts tests/integration/voidBackorder.test.ts
git commit -m "fix(void): cancel pending deliveries and reverse delivery_fulfillment movements on void (H-3a)"
```

---

## Final verification (whole-phase gate)

- [ ] `npx tsc --noEmit` → clean.
- [ ] `npx eslint .` → no new errors vs. the phase-43 baseline (pre-existing debt only — audit M-7, Phase 44.1 scope).
- [ ] `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test` → all green, count increased by the new suites; the existing `sales.test.ts` still passes (void/backorder regression).
- [ ] NOT `npm run build` (L-3).

## Live verification (controller + user, post-implementation)

Against real `erp-lfd`, cleaning up test data:
- M-10: transfer with a typo'd `destBranchId` → 400 (was 201 creating phantom stock).
- M-1: POST a sale with a key, replay the same key → 200 same id, exactly one sale + one `saleIdempotency` doc.
- H-3b: create a backorder, replenish, fulfil → `productStock` drops by `quantityOwed`, a `delivery_fulfillment` movement is written.
- H-3a: fulfil-then-void → stock fully restored (both portions); void a still-pending backorder → delivery `cancelled`.

## Wrap-up deliverables

1. Completion report `docs/superpowers/plans/2026-08-09-phase-44-transaction-integrity-completion.md`.
2. **CLAUDE.md** — update the "Voiding a sale never rewrites it" section: void now reverses both `sale` and `delivery_fulfillment` movements and cancels still-pending deliveries; note the new `delivery_fulfillment` movement type and `pendingDeliveries` `'cancelled'` status; note fulfilment is now a real stock movement. Update the Phase-18 backorder section accordingly. Commit immediately.
3. **tech-debt.md** — no new deferral expected from the trio itself. If a movement-type display map turned out to need broader work, note it. Record that Phase 44.1 (the rest of the register's integrity/hardening tier) is next, carrying the two banked decisions (shared hand-rolled validation module; hardcoded-default-only notification routing).
4. Tag `phase-44-baseline` (tag-on-request-only), after live verification.

## Self-review (done at plan-writing time)

- **Spec coverage:** M-10 → Task 1 (both routes). M-1 → Task 2 (companion doc + rules + hash helper). H-3b → Task 3 (fulfilment stock decrement + voided re-check). H-3a → Task 4 (pending-delivery cancel + fulfilment reversal). Regression tests in every task. ✓
- **Reads-before-writes:** every new `tx.get` (Tasks 1/2/3/4) is specified in the READS block before the first write. ✓
- **Placeholder scan:** no TBD/TODO; real code in every implementation step. ✓
- **Type consistency:** `saleIdempotencyDocId` signature matches across Task 2 uses; `delivery_fulfillment` type string identical in Task 3 (write) and Task 4 (reversal filter); `'cancelled'` status added in Task 4 Step 1 before use. ✓
- **Index check:** the changed void query is single-field `where('saleId','==',id)` (auto-indexed); no new composite index required; the companion-doc lookups are by doc ID (no index). ✓
