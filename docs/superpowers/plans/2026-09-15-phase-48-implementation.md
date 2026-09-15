# Phase 48 (Custom Receipt Redesign) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every printed sale receipt a sequential receipt number (assigned atomically at sale creation) and redesign the printed layout to match the company's real paper "REÇU" form, in A5 landscape.

**Architecture:** Task 1 adds a transaction-safe counter to the sale-creation transaction and threads the resulting `receiptNumber` through to the sale-detail read path. Task 2 is a pure presentation change to the existing print-only block — no new data, no new queries beyond what Task 1 adds.

**Tech Stack:** Next.js App Router (Server Components), TypeScript, Firestore Admin SDK transactions, Tailwind CSS print variants, Vitest.

**Spec:** `docs/superpowers/plans/2026-09-15-phase-48-custom-receipt-design.md`

## Global Constraints

- Task 1 touches `api/sales/route.ts`'s core transaction — treat with the same review rigor as every prior change to this file (Opus-tier task review, per this project's established practice).
- Firestore transactions require every read before any write — the new counter read must be placed in the existing READS section, before the `// ---- WRITES ----` comment.
- An idempotent replay (the two `existing: true` early-return paths already in the transaction) must never consume a new receipt number.
- A voided sale keeps its assigned receipt number permanently — void logic is not touched by this plan.
- `firestore.rules` is default-deny; the new `counters` collection needs its own explicit `allow read, write: if false` rule (Admin-SDK-only), matching the existing `saleIdempotency` rule's exact style.
- The emulator-backed integration suite (`npm test`) cannot be run in this sandboxed environment (confirmed twice) — Task 1's new integration test is written but its pass/fail cannot be confirmed here; `npx tsc --noEmit` and `npx vitest run tests/unit` are the runnable gates. Flag emulator/live verification as an outstanding step in the final report.
- Every monetary value renders through `formatCurrency` (`src/lib/format.ts`) — never a raw template literal or `toFixed`.
- No `next/image` for the receipt logo — match the existing plain `<img src="/logo.png">` pattern already used in `src/components/layout/Sidebar.tsx:243-247` (with the same `eslint-disable-next-line @next/next/no-img-element` comment), not a new pattern.

---

### Task 1: Sequential receipt number, assigned inside the sale transaction

**Files:**
- Modify: `src/lib/types/sale.ts`
- Modify: `firestore.rules`
- Modify: `src/app/api/sales/route.ts`
- Modify: `src/lib/pos/getSaleDetail.ts`
- Test: `tests/integration/sales.test.ts` (append to the existing `describe('POST /api/sales — full transaction behavior', …)` block)

**Interfaces:**
- Consumes: nothing new from other tasks (this task is a prerequisite for Task 2).
- Produces: `Sale.receiptNumber: number | null` (every new sale gets a real number; legacy sales predating this change read back as `null`). `SaleDetail.receiptNumber: number | null`, consumed by Task 2's print block as `sale.receiptNumber`.

- [ ] **Step 1: Write the failing tests**

Append these two `it(...)` blocks to `tests/integration/sales.test.ts`, immediately after the existing `it('replaying the same clientIdempotencyKey returns the existing sale and writes no new document', …)` test and before that `describe` block's closing `})`:

```typescript
  it('assigns a sequential receiptNumber, incrementing by exactly 1 per sale', async () => {
    const first = await withSession(cashierCookie, () =>
      postSale(saleRequest({ lineItems: [{ type: 'product', itemId: productId, quantity: 1 }], payments: [{ method: 'cash', amount: 1000 }] }))
    )
    const firstBody = await first.json()
    const firstSaleDoc = await getAdminFirestore().collection('sales').doc(firstBody.id).get()
    const firstNumber = firstSaleDoc.data()!.receiptNumber as number
    expect(typeof firstNumber).toBe('number')

    const second = await withSession(cashierCookie, () =>
      postSale(saleRequest({ lineItems: [{ type: 'product', itemId: productId, quantity: 1 }], payments: [{ method: 'cash', amount: 1000 }] }))
    )
    const secondBody = await second.json()
    const secondSaleDoc = await getAdminFirestore().collection('sales').doc(secondBody.id).get()
    const secondNumber = secondSaleDoc.data()!.receiptNumber as number

    expect(secondNumber).toBe(firstNumber + 1)

    const counterDoc = await getAdminFirestore().collection('counters').doc('salesReceiptNumber').get()
    expect(counterDoc.data()!.current).toBe(secondNumber)
  })

  it('does not consume a new receiptNumber when a request is replayed via clientIdempotencyKey', async () => {
    const key = 'idempotency-key-receipt-number-test'
    const body = { lineItems: [{ type: 'product', itemId: productId, quantity: 1 }], payments: [{ method: 'cash', amount: 1000 }], clientIdempotencyKey: key }

    const first = await withSession(cashierCookie, () => postSale(saleRequest(body)))
    const firstBody = await first.json()
    const firstSaleDoc = await getAdminFirestore().collection('sales').doc(firstBody.id).get()
    const firstNumber = firstSaleDoc.data()!.receiptNumber as number

    const counterAfterFirst = await getAdminFirestore().collection('counters').doc('salesReceiptNumber').get()
    const counterValueAfterFirst = counterAfterFirst.data()!.current as number

    const second = await withSession(cashierCookie, () => postSale(saleRequest(body)))
    const secondBody = await second.json()
    expect(secondBody.id).toBe(firstBody.id)

    const secondSaleDoc = await getAdminFirestore().collection('sales').doc(secondBody.id).get()
    expect(secondSaleDoc.data()!.receiptNumber).toBe(firstNumber)

    const counterAfterSecond = await getAdminFirestore().collection('counters').doc('salesReceiptNumber').get()
    expect(counterAfterSecond.data()!.current).toBe(counterValueAfterFirst)
  })
```

- [ ] **Step 2: Run the tests to confirm they fail (or cannot run) against the current code**

Run: `npx vitest run tests/integration/sales.test.ts` via `npm test`'s emulator wrapper.

Expected in a working emulator environment: FAIL — `receiptNumber` is `undefined` on the sale doc, the `counters` collection is never written, so `counterDoc.data()!.current` throws on a missing document.

**If the emulator does not start in your environment** (confirmed to fail in this session — a Java/Netty loopback-connection error, unrelated to this change): note that in your report and proceed on the strength of `npx tsc --noEmit` plus a careful manual re-read of the transaction diff against Step 3 below. Do not claim the test passed if you could not run it.

- [ ] **Step 3: Implement**

In `src/lib/types/sale.ts`, add one field to the `Sale` interface (after `createdAt`):

```typescript
export interface Sale {
  id: string
  branchId: string
  lineItems: SaleLineItem[]
  subtotal: number
  discountAmount: number
  taxAmount: number
  total: number
  payments: SalePayment[]
  cashierUid: string
  customerId: string | null
  clientIdempotencyKey: string | null
  voidedAt: FirebaseFirestore.Timestamp | null
  voidedBy: string | null
  voidReason: string | null
  createdAt: FirebaseFirestore.Timestamp
  receiptNumber: number | null
}
```

In `firestore.rules`, add a new rule immediately after the existing `match /saleIdempotency/{key} { … }` block (around line 123), matching its exact style:

```
    match /counters/{counterId} {
      allow read, write: if false; // Admin SDK only — sequential receipt-number counter, written inside the sale transaction
    }
```

In `src/app/api/sales/route.ts`:

1. Right after the line `const saleRef = db.collection('sales').doc()` (line 107), add:

```typescript
    const counterRef = db.collection('counters').doc('salesReceiptNumber')
```

2. Inside the transaction, right after the existing block:

```typescript
        if (backorders.length > 0 && !customerId) {
          throw new AuthError('A sale with a backordered item must have a customer attached', 409)
        }
```

and immediately before the `// ---- WRITES ----` comment, add:

```typescript
        // Sequential receipt number: the last read before the WRITES section
        // (Firestore transactions require every read before any write), and
        // written back below in the SAME transaction, so two concurrent
        // sales can never be assigned the same number. The two idempotent-
        // replay paths above both return before this line, so a replay never
        // consumes a number it didn't already have.
        const counterSnap = await tx.get(counterRef)
        const receiptNumber = ((counterSnap.data()?.current as number | undefined) ?? 0) + 1
```

3. In the `tx.set(saleRef, { … })` write, add `receiptNumber,` so it reads:

```typescript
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

4. Immediately after that `tx.set(saleRef, …)` call (before the `if (idemRef) { … }` block), add:

```typescript
        tx.set(counterRef, { current: receiptNumber }, { merge: true })
```

In `src/lib/pos/getSaleDetail.ts`:

1. Add `receiptNumber: number | null` to the `SaleDetail` interface, after `id: string`:

```typescript
export interface SaleDetail {
  id: string
  receiptNumber: number | null
  branchId: string
  branchName: string
  createdAt: string
  cashierUid: string
  cashierName: string
  customerId: string | null
  customerName: string | null
  lineItems: SaleLineItem[]
  subtotal: number
  discountAmount: number
  taxAmount: number
  total: number
  payments: SalePayment[]
  voided: boolean
  voidedAt: string | null
  voidedBy: string | null
  voidedByName: string | null
  voidReason: string | null
  pendingDeliveries: SaleDetailPendingDelivery[]
}
```

2. In the returned object, add `receiptNumber: sale.receiptNumber ?? null,` right after `id: saleId,` (the `?? null` guards against a legacy sale doc where the field is literally absent, i.e. `undefined` at runtime despite the `Sale` type claiming `number | null`):

```typescript
  return {
    id: saleId,
    receiptNumber: sale.receiptNumber ?? null,
    branchId: sale.branchId,
    ...
```

- [ ] **Step 4: Run the tests again**

Run: `npx vitest run tests/integration/sales.test.ts` via `npm test`'s emulator wrapper, in an environment where the emulator actually starts.

Expected: PASS. If your environment cannot start the emulator (as in this session), state that plainly in your report instead of claiming a result you did not observe.

- [ ] **Step 5: Run `npx tsc --noEmit` and the unit suite**

Run: `npx tsc --noEmit && npx vitest run tests/unit`
Expected: both clean.

- [ ] **Step 6: Commit**

```bash
git add src/lib/types/sale.ts firestore.rules src/app/api/sales/route.ts src/lib/pos/getSaleDetail.ts tests/integration/sales.test.ts
git commit -m "feat(sales): assign a sequential receiptNumber inside the sale transaction

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: Redesign the printed receipt to match the company's paper REÇU form (A5 landscape)

**Files:**
- Modify: `src/app/(dashboard)/pos/sales/[id]/page.tsx` (the print-only block, lines 193-248 in the pre-Task-1 file — line numbers will have shifted slightly after Task 1's unrelated changes elsewhere in the repo, but this task does not touch any file Task 1 touched, so the block's own line numbers are unaffected by Task 1)
- Modify: `src/app/globals.css`
- Test: `tests/unit/receiptPrintDesign.test.ts` (create)

**Interfaces:**
- Consumes: `SaleDetail.receiptNumber: number | null` (Task 1).
- Produces: nothing consumed by a later task.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Printed receipt matches the company REÇU design (Phase 48)', () => {
  const pageContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'pos', 'sales', '[id]', 'page.tsx'),
    'utf8'
  )
  const cssContent = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'globals.css'), 'utf8')

  it('renders the logo image using the existing plain-img pattern, not next/image', () => {
    expect(pageContent).toContain('src="/logo.png"')
    expect(pageContent).toContain('eslint-disable-next-line @next/next/no-img-element')
  })

  it('shows the company tagline', () => {
    expect(pageContent).toContain("L'AMBASSADE DU BIEN-ETRE & L'ACCOMPLISSEMENT")
  })

  it('shows REÇU with the sequential receipt number, zero-padded to 7 digits', () => {
    expect(pageContent).toContain('REÇU')
    expect(pageContent).toContain("padStart(7, '0')")
  })

  it('uses the French table headers Qté / Désignation / P.U / TOTAL', () => {
    expect(pageContent).toContain('Qté')
    expect(pageContent).toContain('Désignation')
    expect(pageContent).toContain('P.U')
  })

  it('no longer shows Subtotal/Discount/Tax in the printed block', () => {
    const printBlockStart = pageContent.indexOf("hidden print:block")
    const printBlock = pageContent.slice(printBlockStart)
    expect(printBlock).not.toContain('Subtotal')
    expect(printBlock).not.toContain('Discount')
    expect(printBlock).not.toContain('Tax')
  })

  it('shows Avance and Reste fields', () => {
    expect(pageContent).toContain('Avance')
    expect(pageContent).toContain('Reste')
  })

  it('shows La Caisse and Le Client signature labels', () => {
    expect(pageContent).toContain('La Caisse')
    expect(pageContent).toContain('Le Client')
  })

  it('shows the footer contact details', () => {
    expect(pageContent).toContain('671 83 60 02')
    expect(pageContent).toContain('lfd-services@yahoo.com')
    expect(pageContent).toContain('lfdstableproductshop.org')
  })

  it('sets the print page size to A5 landscape', () => {
    expect(cssContent).toMatch(/@page\s*\{[^}]*size:\s*A5 landscape/)
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run tests/unit/receiptPrintDesign.test.ts`
Expected: FAIL — none of this exists in the current print block or `globals.css`.

- [ ] **Step 3: Add the A5 landscape print page rule**

In `src/app/globals.css`, add this block (placement: anywhere at the top level of the file, e.g. immediately after the `@theme` block — it is a standalone `@page` at-rule, order relative to other rules does not matter):

```css
/* A5 landscape sizing for the one thing this app prints today — the sale
   receipt (src/app/(dashboard)/pos/sales/[id]/page.tsx). Unscoped: no other
   page in the app has print-specific styling, so an app-wide default costs
   nothing today. If print support is ever added for another page, scope
   this with a named `@page` rule instead of widening it. */
@page {
  size: A5 landscape;
  margin: 10mm;
}
```

- [ ] **Step 4: Replace the print-only block**

In `src/app/(dashboard)/pos/sales/[id]/page.tsx`, replace the entire block from `{/* ---- Print-only receipt … ---- */}` through its closing `</div>` (the whole `hidden print:block` section) with:

```tsx
      {/* ---- Print-only receipt (invisible on screen, the only thing that
          prints). Matches the company's paper REÇU form exactly, per
          docs/superpowers/plans/2026-09-15-phase-48-custom-receipt-design.md
          — unlike the rest of this app's print styling, this uses the real
          brand colors (green/red) by explicit design request, not the
          plain-black-and-white convention the old version of this block
          used. ---- */}
      <div className="hidden print:block print:p-2 print:text-black">
        <div className="mx-auto max-w-2xl space-y-3 text-sm">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed small local asset (public/logo.png), next/image's runtime optimizer is unneeded overhead for a single 128x128 static icon */}
            <img src="/logo.png" alt="LFD Services" className="h-20 w-20 shrink-0 object-contain" />
            <div className="flex-1 pt-4 text-center">
              <p className="text-lg font-extrabold uppercase leading-tight text-[#0f7a3c]">
                L&apos;Ambassade du Bien-Etre &amp; L&apos;Accomplissement
              </p>
            </div>
          </div>

          <div className="text-center">
            <span className="text-xl font-bold">REÇU</span>{' '}
            <span className="text-xl font-bold text-[#c0392b]">
              {sale.receiptNumber != null ? String(sale.receiptNumber).padStart(7, '0') : '—'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-4 border-b border-black pb-1 text-xs">
            <span>NOM DU BÉNÉFICIAIRE: {sale.customerName ?? 'Client de passage'}</span>
            <span className="shrink-0">Date: {createdAtDisplay}</span>
          </div>

          {sale.voided && <p className="text-center text-sm font-semibold">*** ANNULÉ ***</p>}

          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr>
                <th className="border border-black px-2 py-1 text-left">Qté</th>
                <th className="border border-black px-2 py-1 text-left">Désignation</th>
                <th className="border border-black px-2 py-1 text-right">P.U</th>
                <th className="border border-black px-2 py-1 text-right">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {sale.lineItems.map((line, i) => (
                <tr key={i}>
                  <td className="border border-black px-2 py-1">{line.quantity}</td>
                  <td className="border border-black px-2 py-1">{line.name}</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(line.unitPrice)}</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(line.lineTotal)}</td>
                </tr>
              ))}
              <tr>
                <td className="border border-black px-2 py-1 text-right font-bold" colSpan={3}>
                  TOTAL
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono font-bold">{formatCurrency(sale.total)}</td>
              </tr>
            </tbody>
          </table>

          <div className="flex items-center justify-between gap-6 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">Avance</span>
              <span className="border border-black px-3 py-1 font-mono text-xs">{formatCurrency(sale.total)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">Reste</span>
              <span className="border border-black px-3 py-1 font-mono text-xs">{formatCurrency(0)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-6 pt-4 text-xs">
            <span className="font-medium">La Caisse</span>
            <span className="font-medium">Le Client</span>
          </div>

          <div className="flex items-center justify-between gap-4 border-y-2 border-[#0f7a3c] py-1 text-[10px] text-[#0f7a3c]">
            <span className="flex items-center gap-1">
              <MessageCircle className="h-3 w-3" aria-hidden="true" /> (+237) 671 83 60 02
            </span>
            <span className="flex items-center gap-1">
              <Mail className="h-3 w-3" aria-hidden="true" /> lfd-services@yahoo.com
            </span>
            <span className="flex items-center gap-1">
              <Globe className="h-3 w-3" aria-hidden="true" /> www.lfdstableproductshop.org
            </span>
          </div>

          <p className="text-[10px] text-slate">Cashier: {sale.cashierName}</p>
        </div>
      </div>
```

Then add the three new icon imports to the top of the file, alongside the existing imports (e.g. right after the `import type { PendingDeliveryStatus } from '@/lib/types/pendingDelivery'` line):

```typescript
import { MessageCircle, Mail, Globe } from 'lucide-react'
```

- [ ] **Step 5: Run the test to confirm it passes**

Run: `npx vitest run tests/unit/receiptPrintDesign.test.ts`
Expected: PASS

- [ ] **Step 6: Run `npx tsc --noEmit` and the unit suite**

Run: `npx tsc --noEmit && npx vitest run tests/unit`
Expected: both clean.

- [ ] **Step 7: Commit**

```bash
git add src/app/"(dashboard)"/pos/sales/"[id]"/page.tsx src/app/globals.css tests/unit/receiptPrintDesign.test.ts
git commit -m "feat(pos): redesign the printed receipt to match the company REÇU form, A5 landscape

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Final whole-branch check (after both tasks)

- [ ] Run `npx tsc --noEmit` — clean.
- [ ] Run `npx vitest run tests/unit` — full unit suite green, no regressions.
- [ ] Run `npm run build` — confirms no build-time breakage.
- [ ] Note in the completion report, explicitly: the emulator-backed integration test added in Task 1 has not been executed in this environment — recommend the user run `npm test` (or open the app and complete one real sale) before trusting the receipt-number feature in production.
- [ ] Update `CLAUDE.md` with a Phase 48 completion paragraph, committed immediately (per this project's own standing practice on `CLAUDE.md` drift).
- [ ] Write a completion report at `docs/superpowers/plans/2026-09-15-phase-48-completion.md`.
