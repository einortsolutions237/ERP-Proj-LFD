# Phase 47 (Design-Reference Alignment, Safe Items) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the five mechanical, zero-new-query, zero-access-control-change UI deltas identified by diffing the new AI-Studio reference prototype against the live app — Appointments' `PageHeader` adoption, KPI rows on Stock and Sales log, and `TwoLineCell` identity-column adoption on Stock and Customers.

**Architecture:** No new Firestore queries, no new capabilities, no schema changes. Every KPI value is computed in the existing Server Component from data the page already fetches. Every column-merge uses the existing `TwoLineCell` primitive (`src/components/ui/DataTable.tsx`), already built and exported since Phase 45 but unused (TD-19). Every task follows this project's established mechanical-migration test style: a Vitest unit test that reads the changed source file's text and asserts on imports/class strings/structure, matching `tests/unit/customersPageHeaderMigration.test.ts` and `tests/unit/customerTableCardTokenAndInput.test.ts` exactly.

**Tech Stack:** Next.js App Router (Server Components for pages, Client Components for tables), TypeScript, Tailwind CSS v4 tokens, Vitest for unit tests.

**Spec:** `docs/superpowers/plans/2026-09-13-phase-47-design-reference-alignment.md`

## Global Constraints

- No new Firestore reads/writes, no new capabilities, no new routes.
- Every monetary value renders through `formatCurrency` (`src/lib/format.ts`) — never a raw `toFixed`/template literal.
- `text-xs` (12px) is the floor for all text — never `text-[10px]`.
- Mobile card views for `StockTable`/`CustomerTable` already show the merged fields stacked (two `<p>` lines) — they are **not** touched by the `TwoLineCell` tasks, only the desktop `DataTable` markup changes.
- Match existing patterns exactly: KPI rows use `<Card><StatSummary .../></Card>` inside a `grid gap-4` (see `src/app/(dashboard)/dashboard/page.tsx:188-194`), not a hand-rolled card.
- Revenue figures exclude voided sales from the total (this project's standing reporting rule, `CLAUDE.md`'s Reporting section) — voided count/value is surfaced alongside, never hidden.
- Run `npx tsc --noEmit` and the full `npm test` after every task; both must be clean before commit.

---

### Task 1: Appointments page adopts `PageHeader`

**Files:**
- Modify: `src/app/(dashboard)/appointments/page.tsx`
- Test: `tests/unit/appointmentsPageHeaderMigration.test.ts` (create)

**Interfaces:**
- Consumes: `PageHeader` (`title`, `actions?`, `filters?` props — `src/components/ui/PageHeader.tsx`, unchanged), `buttonVariants` (`src/components/ui/Button.tsx`, unchanged).
- Produces: nothing consumed by later tasks in this plan (independent).

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Appointments page adopts PageHeader (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'appointments', 'page.tsx'),
    'utf8'
  )

  it('imports and renders PageHeader instead of a raw <h1>', () => {
    expect(content).toContain("import PageHeader from '@/components/ui/PageHeader'")
    expect(content).toContain('<PageHeader')
    expect(content).not.toMatch(/<h1\b/)
  })

  it('styles the Book appointment action with buttonVariants, matching the Customers page pattern', () => {
    expect(content).toContain("import { buttonVariants } from '@/components/ui/Button'")
    expect(content).toContain('buttonVariants()')
  })

  it('moves the doctor filter form into the filters prop', () => {
    expect(content).toContain('filters={')
    expect(content).toContain('name="doctorUid"')
  })

  it('still guards on clinical.appointments.manage', () => {
    expect(content).toContain("requireCapability('clinical.appointments.manage')")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/appointmentsPageHeaderMigration.test.ts`
Expected: FAIL — current file has a raw `<h1>`, no `PageHeader` import, no `buttonVariants`.

- [ ] **Step 3: Rewrite the page**

Replace the full contents of `src/app/(dashboard)/appointments/page.tsx` with:

```tsx
import { redirect } from 'next/navigation'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { getAppointments } from '@/lib/clinical/getAppointments'
import AppointmentsTable from '@/components/appointments/AppointmentsTable'
import PageHeader from '@/components/ui/PageHeader'
import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ doctorUid?: string }>
}) {
  const { doctorUid } = await searchParams

  let user
  try {
    user = await requireCapability('clinical.appointments.manage')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const doctorsSnap = await db.collection('staff').where('role', '==', 'doctor').get()
  const doctors = doctorsSnap.docs.map((d) => {
    const data = d.data()
    return { id: d.id, name: data.name as string }
  })

  const appointments = await getAppointments({ doctorUid: doctorUid || undefined }, user)

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Appointments"
        actions={
          <Link href="/appointments/new" className={cn(buttonVariants())}>
            Book appointment
          </Link>
        }
        filters={
          <form method="GET" className="flex items-end gap-2">
            <div>
              <label className="block text-sm font-medium text-ink">Doctor</label>
              <select
                name="doctorUid"
                defaultValue={doctorUid ?? ''}
                className="min-h-11 rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
              >
                <option value="">All doctors</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary" size="touch" className="rounded-lg px-3 text-sm">
              Filter
            </Button>
          </form>
        }
      />

      <AppointmentsTable appointments={appointments} />
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/appointmentsPageHeaderMigration.test.ts`
Expected: PASS

- [ ] **Step 5: Run `npx tsc --noEmit`**

Expected: clean (no new type errors).

- [ ] **Step 6: Commit**

```bash
git add src/app/"(dashboard)"/appointments/page.tsx tests/unit/appointmentsPageHeaderMigration.test.ts
git commit -m "fix(appointments): adopt PageHeader for title/actions/filters, matching every other list page

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: Stock page gains a KPI row (Total products / Critical stock)

**Files:**
- Modify: `src/app/(dashboard)/stock/page.tsx`
- Test: `tests/unit/stockPageKpiRow.test.ts` (create)

**Interfaces:**
- Consumes: `Card` (`src/components/ui/Card.tsx`, default export, unchanged), `StatSummary` (`src/components/ui/StatSummary.tsx`, props `count`/`label`/`tone`/`icon`, unchanged), `rows: StockRow[]` (already built in this file — `rows.length` and `rows.filter(r => r.lowStock).length`).
- Produces: nothing consumed by later tasks in this plan (independent of Task 3, which touches `StockTable.tsx` not `page.tsx`).

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Stock page shows a KPI row (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'stock', 'page.tsx'),
    'utf8'
  )

  it('imports Card and StatSummary', () => {
    expect(content).toContain("import Card from '@/components/ui/Card'")
    expect(content).toContain("import StatSummary from '@/components/ui/StatSummary'")
  })

  it('computes total tracked products and critical (low-stock) count from the existing rows array', () => {
    expect(content).toContain('rows.length')
    expect(content).toMatch(/rows\.filter\(\(r\) => r\.lowStock\)\.length/)
  })

  it('renders both StatSummary cards with the danger tone on the critical count', () => {
    expect(content).toContain('label="Total products tracked"')
    expect(content).toContain('label="Critical stock"')
    expect(content).toContain('tone="danger"')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/stockPageKpiRow.test.ts`
Expected: FAIL — none of this exists in the current file.

- [ ] **Step 3: Implement**

In `src/app/(dashboard)/stock/page.tsx`, change the imports at the top to:

```tsx
import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability, isBranchLocked } from '@/lib/auth/permissions'
import { isLowStock } from '@/lib/inventory/lowStock'
import StockTable, { type StockRow } from '@/components/stock/StockTable'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import StatSummary from '@/components/ui/StatSummary'
import { Package, AlertTriangle } from 'lucide-react'
```

Then replace the final `return` block (currently just `PageHeader` + `StockTable`) with:

```tsx
  const criticalCount = rows.filter((r) => r.lowStock).length

  return (
    <div className="mt-6 space-y-6">
      <PageHeader title="Stock" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <StatSummary count={rows.length} label="Total products tracked" icon={Package} />
        </Card>
        <Card>
          <StatSummary
            count={criticalCount}
            label="Critical stock"
            tone="danger"
            icon={AlertTriangle}
          />
        </Card>
      </div>
      <StockTable
        rows={rows}
        branches={branches}
        canAdjust={canAdjust}
        canTransfer={canTransfer}
        showBranch={!isBranchLocked(user.role)}
      />
    </div>
  )
}
```

(Leave every line above the `return` — the `db`/`stockSnap`/`rows`/`branches`/`canAdjust`/`canTransfer` construction — exactly as it is today; only the final JSX block changes.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/stockPageKpiRow.test.ts`
Expected: PASS

- [ ] **Step 5: Run `npx tsc --noEmit`**

Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/app/"(dashboard)"/stock/page.tsx tests/unit/stockPageKpiRow.test.ts
git commit -m "feat(stock): add Total products / Critical stock KPI row above the table

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 3: `StockTable` merges Product+SKU into one `TwoLineCell` (desktop only)

**Files:**
- Modify: `src/components/stock/StockTable.tsx`
- Test: `tests/unit/stockTableTwoLineCell.test.ts` (create)

**Interfaces:**
- Consumes: `TwoLineCell` (`src/components/ui/DataTable.tsx`, props `primary`/`secondary`, unchanged).
- Produces: the desktop `<DataTable>` column count drops from `(showBranch ? 6 : 5) + (showActions ? 1 : 0)` to `(showBranch ? 5 : 4) + (showActions ? 1 : 0)` — the `columnCount` variable already used for `colSpan` on the inline Adjust/Transfer forms and `EmptyStateRow` must be updated to match, or those rows will visually misalign by one column.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('StockTable merges Product+SKU into TwoLineCell (Phase 47, TD-19)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'stock', 'StockTable.tsx'),
    'utf8'
  )

  it('imports TwoLineCell from the DataTable primitive', () => {
    expect(content).toContain('TwoLineCell')
    expect(content).toMatch(/import \{[\s\S]*TwoLineCell[\s\S]*\} from '@\/components\/ui\/DataTable'/)
  })

  it('desktop table has one Product header cell, not a separate SKU header cell', () => {
    expect(content).toContain('<DataTableHeadCell>Product</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>SKU</DataTableHeadCell>')
  })

  it('desktop column count is reduced by one to match the merged column', () => {
    expect(content).toContain('const columnCount = (showBranch ? 5 : 4) + (showActions ? 1 : 0)')
  })

  it('renders the merged cell with productName as primary and sku as secondary', () => {
    expect(content).toContain('<TwoLineCell primary={row.productName} secondary={row.sku} />')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/stockTableTwoLineCell.test.ts`
Expected: FAIL — current file has separate Product/SKU columns and `columnCount = (showBranch ? 6 : 5) + ...`.

- [ ] **Step 3: Implement**

In `src/components/stock/StockTable.tsx`:

1. Add `TwoLineCell` to the existing `DataTable` import (line 10-18):

```tsx
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
  EmptyStateRow,
  TwoLineCell,
} from '@/components/ui/DataTable'
```

2. Change the `columnCount` line (line 61) from:

```tsx
  const columnCount = (showBranch ? 6 : 5) + (showActions ? 1 : 0)
```

to:

```tsx
  const columnCount = (showBranch ? 5 : 4) + (showActions ? 1 : 0)
```

3. In the desktop `<DataTableHead>` block (lines 175-189), remove the separate SKU header cell so it reads:

```tsx
            <DataTableHead>
                <DataTableHeadCell>Product</DataTableHeadCell>
                {showBranch && (
                  <DataTableHeadCell>Branch</DataTableHeadCell>
                )}
                <DataTableHeadCell align="right">Quantity</DataTableHeadCell>
                <DataTableHeadCell align="right">Reorder Threshold</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                {showActions && (
                  <DataTableHeadCell align="right">
                    <span className="sr-only">Actions</span>
                  </DataTableHeadCell>
                )}
            </DataTableHead>
```

4. In the desktop row body (lines 200-207), replace the two separate cells:

```tsx
                      <DataTableCell className="max-w-[14rem] truncate" title={row.productName}>
                        {row.productName}
                      </DataTableCell>
                      <DataTableCell>{row.sku}</DataTableCell>
```

with one merged cell:

```tsx
                      <DataTableCell className="max-w-[14rem]">
                        <TwoLineCell primary={row.productName} secondary={row.sku} />
                      </DataTableCell>
```

Leave the mobile card view (lines 80-172) untouched — it already shows product name and SKU stacked as two `<p>` lines.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/stockTableTwoLineCell.test.ts`
Expected: PASS

- [ ] **Step 5: Run `npx tsc --noEmit` and the full suite**

Run: `npx tsc --noEmit && npm test`
Expected: clean — check specifically for any other test asserting on `StockTable`'s old two-column header or old `columnCount` formula (none were found in `tests/` at plan time, but re-verify).

- [ ] **Step 6: Commit**

```bash
git add src/components/stock/StockTable.tsx tests/unit/stockTableTwoLineCell.test.ts
git commit -m "feat(stock): merge Product+SKU into one TwoLineCell column on desktop (TD-19)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 4: Sales log page gains a KPI row (Revenue today / Transactions today)

**Files:**
- Modify: `src/app/(dashboard)/pos/sales/page.tsx`
- Test: `tests/unit/salesLogPageKpiRow.test.ts` (create)

**Interfaces:**
- Consumes: `Card`, `StatSummary` (unchanged), `formatCurrency` (`src/lib/format.ts`, unchanged), the `sales: SaleRow[]` array already built in this file (each row has `createdAt: string`, `total: number`, `voided: boolean`).
- Produces: nothing consumed by later tasks in this plan (independent).

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Sales log page shows a KPI row (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'pos', 'sales', 'page.tsx'),
    'utf8'
  )

  it('imports Card, StatSummary, and formatCurrency', () => {
    expect(content).toContain("import Card from '@/components/ui/Card'")
    expect(content).toContain("import StatSummary from '@/components/ui/StatSummary'")
    expect(content).toContain("import { formatCurrency } from '@/lib/format'")
  })

  it('computes a same-calendar-day subset of sales', () => {
    expect(content).toContain('isSameDay')
  })

  it('excludes voided sales from the revenue total but counts all of today\'s transactions', () => {
    expect(content).toMatch(/todaySales\.filter\(\(s\) => !s\.voided\)/)
    expect(content).toContain('todaySales.length')
  })

  it('surfaces the voided count as a delta rather than hiding it', () => {
    expect(content).toContain('todayVoidedCount')
    expect(content).toContain('delta=')
  })

  it('renders both KPI cards', () => {
    expect(content).toContain('label="Revenue today"')
    expect(content).toContain('label="Transactions today"')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/salesLogPageKpiRow.test.ts`
Expected: FAIL — none of this exists yet.

- [ ] **Step 3: Implement**

Replace the full contents of `src/app/(dashboard)/pos/sales/page.tsx` with:

```tsx
import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { isBranchLocked } from '@/lib/auth/permissions'
import SalesTable, { type SaleRow } from '@/components/pos/SalesTable'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import StatSummary from '@/components/ui/StatSummary'
import { formatCurrency } from '@/lib/format'
import { TrendingUp, Receipt } from 'lucide-react'

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default async function SalesLogPage() {
  let user
  try {
    user = await requireCapability('pos.sale.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const snap = isBranchLocked(user.role)
    ? await db.collection('sales').where('branchId', '==', user.branchId).orderBy('createdAt', 'desc').get()
    : await db.collection('sales').orderBy('createdAt', 'desc').get()

  // Resolve cashierUid -> a display name, same batched-lookup-with-fallback
  // pattern getSaleDetail.ts already established for the sale detail page —
  // reused here rather than inventing a new one, per this phase's brief.
  const uniqueCashierUids = Array.from(new Set(snap.docs.map((d) => d.data().cashierUid as string).filter(Boolean)))
  const staffDocs = await Promise.all(uniqueCashierUids.map((uid) => db.collection('staff').doc(uid).get()))
  const cashierNames: Record<string, string> = {}
  uniqueCashierUids.forEach((uid, i) => {
    cashierNames[uid] = (staffDocs[i].data()?.name as string | undefined) ?? uid
  })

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

  const today = new Date()
  const todaySales = sales.filter((s) => s.createdAt && isSameDay(new Date(s.createdAt), today))
  const todayRevenue = todaySales.filter((s) => !s.voided).reduce((sum, s) => sum + s.total, 0)
  const todayVoidedCount = todaySales.filter((s) => s.voided).length

  return (
    <div className="mt-6 space-y-6">
      <PageHeader title="Sales log" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <StatSummary
            count={formatCurrency(todayRevenue)}
            label="Revenue today"
            icon={TrendingUp}
            delta={todayVoidedCount > 0 ? `${todayVoidedCount} voided sale${todayVoidedCount === 1 ? '' : 's'} excluded` : undefined}
          />
        </Card>
        <Card>
          <StatSummary count={todaySales.length} label="Transactions today" icon={Receipt} />
        </Card>
      </div>
      <SalesTable sales={sales} />
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/salesLogPageKpiRow.test.ts`
Expected: PASS

- [ ] **Step 5: Run `npx tsc --noEmit`**

Expected: clean — confirm `SaleRow`'s `total`/`createdAt`/`voided` fields are typed as used here (they already are, per `src/components/pos/SalesTable.tsx`'s existing `SaleRow` type).

- [ ] **Step 6: Commit**

```bash
git add src/app/"(dashboard)"/pos/sales/page.tsx tests/unit/salesLogPageKpiRow.test.ts
git commit -m "feat(sales): add Revenue today / Transactions today KPI row, voided sales excluded from revenue

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 5: `CustomerTable` merges Name+Phone into one `TwoLineCell` (desktop only)

**Files:**
- Modify: `src/components/customers/CustomerTable.tsx`
- Test: `tests/unit/customerTableTwoLineCell.test.ts` (create)

**Interfaces:**
- Consumes: `TwoLineCell` (`src/components/ui/DataTable.tsx`, unchanged).
- Produces: the desktop `<DataTable>` column count drops from 4 (Name/Phone/Email/Actions) to 3 (Customer/Email/Actions) — the two `EmptyStateRow` calls' `colSpan={4}` must become `colSpan={3}`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('CustomerTable merges Name+Phone into TwoLineCell (Phase 47, TD-19)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'customers', 'CustomerTable.tsx'),
    'utf8'
  )

  it('imports TwoLineCell from the DataTable primitive', () => {
    expect(content).toMatch(/import \{[\s\S]*TwoLineCell[\s\S]*\} from '@\/components\/ui\/DataTable'/)
  })

  it('desktop table has one Customer header cell, not separate Name and Phone cells', () => {
    expect(content).toContain('<DataTableHeadCell>Customer</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>Name</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>Phone</DataTableHeadCell>')
  })

  it('renders the merged cell with name as primary and phone as secondary', () => {
    expect(content).toContain('<TwoLineCell primary={row.name} secondary={row.phone} />')
  })

  it('both EmptyStateRow colSpans are reduced by one to 3', () => {
    const matches = content.match(/colSpan=\{3\}/g) ?? []
    expect(matches.length).toBe(2)
    expect(content).not.toContain('colSpan={4}')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/customerTableTwoLineCell.test.ts`
Expected: FAIL — current file has separate Name/Phone columns and `colSpan={4}`.

- [ ] **Step 3: Implement**

In `src/components/customers/CustomerTable.tsx`:

1. Add `TwoLineCell` to the existing `DataTable` import (lines 8-16):

```tsx
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
  EmptyStateRow,
  TwoLineCell,
} from '@/components/ui/DataTable'
```

2. In the desktop `<DataTableHead>` block (lines 88-95), remove the separate Phone header cell:

```tsx
            <DataTableHead>
                <DataTableHeadCell>Customer</DataTableHeadCell>
                <DataTableHeadCell>Email</DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
```

3. In the desktop row body (lines 99-102), replace the two separate cells:

```tsx
                  <DataTableCell className="max-w-[14rem] truncate" title={row.name}>
                    {row.name}
                  </DataTableCell>
                  <DataTableCell>{row.phone}</DataTableCell>
```

with one merged cell:

```tsx
                  <DataTableCell className="max-w-[14rem]">
                    <TwoLineCell primary={row.name} secondary={row.phone} />
                  </DataTableCell>
```

4. Change both `colSpan={4}` occurrences (lines 118 and 121) to `colSpan={3}`.

Leave the mobile card view (lines 47-85) untouched — it already shows name and phone stacked as two `<p>` lines.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/customerTableTwoLineCell.test.ts`
Expected: PASS

- [ ] **Step 5: Run `npx tsc --noEmit` and the full suite**

Run: `npx tsc --noEmit && npm test`
Expected: clean — check `tests/unit/customerTableCardTokenAndInput.test.ts` (Phase 46.1) still passes unmodified, since it asserts on unrelated `rounded-[var(--radius-card)]`/`Input` details this task doesn't touch.

- [ ] **Step 6: Commit**

```bash
git add src/components/customers/CustomerTable.tsx tests/unit/customerTableTwoLineCell.test.ts
git commit -m "feat(customers): merge Name+Phone into one TwoLineCell column on desktop (TD-19)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Final whole-branch check (after all 5 tasks)

- [ ] Run `npx tsc --noEmit` — clean.
- [ ] Run `npm test` — full suite green, no regressions.
- [ ] Run `npm run build` — confirms no build-time breakage (per this project's own Phase 30.1 lesson: passing tests is not the same claim as a codebase that builds).
- [ ] Re-read `docs/design/phase-46-candidates.md`'s TD-19 entry and confirm this phase's two `TwoLineCell` adoptions are recorded as resolved (partial — Product tables like `ProductTable.tsx` and Staff name+role were also named as TD-19 candidates and remain open; only Stock and Customers are in this phase's scope).
- [ ] Update `docs/tech-debt.md`'s TD-19 entry: note Stock and Customers adopted `TwoLineCell` in Phase 47; leave the entry open (not resolved) since Product/Staff tables and `EmptyState` adoption remain unaddressed.
- [ ] Update `CLAUDE.md` with a Phase 47 completion paragraph, per this project's own standing practice, immediately (not left as an uncommitted edit — see the Process note on `CLAUDE.md` drift).
- [ ] Write a completion report at `docs/superpowers/plans/2026-09-13-phase-47-completion.md` summarizing what shipped, matching the style of prior phase completion reports.
