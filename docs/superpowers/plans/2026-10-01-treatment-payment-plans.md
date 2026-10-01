# Treatment Payment Plans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a doctor, cashier, or super_admin give a patient a variable total treatment cost, let cashiers/super_admin record installment payments against it over time with a running balance, and let finance staff see aggregate treatment income — all independent of POS/sales and P&L.

**Architecture:** Two new Firestore collections (`treatmentPlans`, `treatmentPayments`) form a standalone ledger module, following this project's existing `stockMovements`/`payrollRecords` pattern. Four new capabilities gate who can set cost, record payments, view a patient's plan, and view the aggregate report. Installment/deadline status is computed on every read by a pure function, never stored. A new top-level section on the customer detail page (sibling to `LabSection`/`IntakeSection`, not nested inside `ClinicalSection`) surfaces plans/payments; a new report page surfaces aggregate income.

**Tech Stack:** Next.js App Router (Server Components + Route Handlers), TypeScript, Firebase Admin SDK, Firestore, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-01-treatment-payment-plans-design.md`

## Global Constraints

- `getAdminFirestore()` and `getAdminAuth()` take no arguments — import both from `@/lib/firebase/admin`.
- Every route handler wraps its body in `try { ... } catch (err) { if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status }); throw err }`.
- Capability checks always use `requireCapability`/`hasEffectiveCapability` — never `hasCapability` directly at a call site (Phase 39 rule, so a future role-capability override reaches this module).
- `branchId` on any new doc is always server-derived from `user.branchId` — never accepted from the request body.
- Any read-check-write sequence on a numeric field (e.g. `amountPaid`) must run inside `db.runTransaction`, with every read before any write.
- Money is XAF — `formatCurrency` (from `@/lib/format`) has no decimals; amounts themselves are plain JS numbers, matching `Sale.total`/`unitCost`/etc.
- Audit log every create/edit via `writeAuditLog` from `@/lib/audit/log`, with full before/after detail on edits — never the thin TD-1-style gap.
- New files follow this codebase's exact existing patterns (shown per-task below from the real files they mirror) — do not invent a new convention.
- This sandboxed environment cannot start the Firestore emulator — integration tests are written test-first per this project's TDD convention, but cannot be executed here. Unit tests with no Firestore dependency (Task 4, the content-assertion tests) **can** and must be run and confirmed passing in every task that has one.

---

## File Structure

**New files:**
- `src/lib/types/treatmentPlan.ts` — `TreatmentPlan`, `TreatmentPayment` interfaces
- `src/lib/clinical/treatmentPlanStatus.ts` — pure installment/deadline computation
- `src/lib/clinical/getTreatmentPlans.ts` — read projection (plan + embedded payments + computed status)
- `src/app/api/treatment-plans/route.ts` — GET (list by customerId), POST (create plan)
- `src/app/api/treatment-plans/[planId]/route.ts` — PATCH (edit totalCost)
- `src/app/api/treatment-plans/[planId]/payments/route.ts` — POST (record payment)
- `src/components/clinical/TreatmentPlanForm.tsx` — create-plan form
- `src/components/clinical/TreatmentPlanPaymentForm.tsx` — record-payment form
- `src/components/clinical/TreatmentPlanSection.tsx` — list + orchestration (top-level page section)
- `src/lib/reports/treatmentIncome.ts` — `buildTreatmentIncomeReport`
- `src/app/(dashboard)/reports/treatment-income/page.tsx` — report page
- Test files: `tests/unit/treatmentPlanStatus.test.ts`, `tests/unit/treatmentPlanCapabilities.test.ts`, `tests/integration/treatmentPlans.test.ts`, `tests/unit/treatmentPlanFormFields.test.ts`, `tests/unit/treatmentPlanSectionWiring.test.ts`, `tests/unit/customerPageTreatmentPlansWiring.test.ts`, `tests/integration/treatmentIncomeReport.test.ts`, `tests/unit/treatmentIncomeReportWiring.test.ts`

**Modified files:**
- `src/lib/validation/index.ts` — add `isPositiveNumber`
- `src/lib/types/audit.ts` — add 3 `AuditAction` entries
- `src/lib/auth/permissions.ts` — add 4 capabilities, 4 role-list constants, `CAPABILITY_MODULE`/`ROLE_CAPABILITIES` entries
- `firestore.rules` — add `treatmentPlans`/`treatmentPayments` default-deny blocks
- `tests/setup/fixtures.ts` — add `seedTreatment`, `seedTreatmentPlan`, `seedTreatmentPayment`
- `src/app/(dashboard)/customers/[id]/page.tsx` — fetch plans, compute capability booleans, render `TreatmentPlanSection`
- `src/components/layout/Sidebar.tsx` — add nav link
- `CLAUDE.md` — phase-completion paragraph

---

### Task 1: Foundational types, validation, audit actions

**Files:**
- Create: `src/lib/types/treatmentPlan.ts`
- Modify: `src/lib/validation/index.ts`
- Modify: `src/lib/types/audit.ts`
- Test: `tests/unit/treatmentPlanValidation.test.ts`

**Interfaces:**
- Produces: `TreatmentPlan` (`{ id, customerId, treatmentId, branchId, totalCost, amountPaid, firstPaymentAt, status, createdBy, createdAt, updatedAt }`), `TreatmentPayment` (`{ id, planId, customerId, branchId, amount, method, reference, recordedBy, createdAt }`), `isPositiveNumber(value: unknown): value is number`, three new `AuditAction` string literals: `'treatment_plan_create'`, `'treatment_plan_cost_change'`, `'treatment_payment_record'`.

- [ ] **Step 1: Write the failing test for `isPositiveNumber`**

```typescript
// tests/unit/treatmentPlanValidation.test.ts
import { describe, it, expect } from 'vitest'
import { isPositiveNumber } from '@/lib/validation'

describe('isPositiveNumber', () => {
  it('accepts positive finite numbers', () => {
    expect(isPositiveNumber(1)).toBe(true)
    expect(isPositiveNumber(400000)).toBe(true)
    expect(isPositiveNumber(0.5)).toBe(true)
  })

  it('rejects zero, negatives, non-numbers, and non-finite values', () => {
    expect(isPositiveNumber(0)).toBe(false)
    expect(isPositiveNumber(-5)).toBe(false)
    expect(isPositiveNumber('100')).toBe(false)
    expect(isPositiveNumber(null)).toBe(false)
    expect(isPositiveNumber(undefined)).toBe(false)
    expect(isPositiveNumber(Infinity)).toBe(false)
    expect(isPositiveNumber(NaN)).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/treatmentPlanValidation.test.ts`
Expected: FAIL — `isPositiveNumber` is not exported from `@/lib/validation`.

- [ ] **Step 3: Add `isPositiveNumber` to the shared validation module**

Add to `src/lib/validation/index.ts` (after `isNonNegativeNumber`):

```typescript
export function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/treatmentPlanValidation.test.ts`
Expected: PASS

- [ ] **Step 5: Create the treatment-plan types**

Create `src/lib/types/treatmentPlan.ts`:

```typescript
export interface TreatmentPlan {
  id: string
  customerId: string
  treatmentId: string | null
  branchId: string
  totalCost: number
  amountPaid: number
  firstPaymentAt: FirebaseFirestore.Timestamp | null
  status: 'active' | 'completed'
  createdBy: string
  createdAt: FirebaseFirestore.Timestamp
  updatedAt: FirebaseFirestore.Timestamp
}

export interface TreatmentPayment {
  id: string
  planId: string
  customerId: string
  branchId: string
  amount: number
  method: 'cash' | 'mtn_momo' | 'orange_money'
  reference: string | null
  recordedBy: string
  createdAt: FirebaseFirestore.Timestamp
}
```

- [ ] **Step 6: Add the three new `AuditAction` entries**

In `src/lib/types/audit.ts`, add to the `AuditAction` union (after `'attachment_upload'`):

```typescript
  | 'treatment_plan_create'
  | 'treatment_plan_cost_change'
  | 'treatment_payment_record'
```

- [ ] **Step 7: Confirm the project still typechecks**

Run: `npx tsc --noEmit`
Expected: no new errors (the two new types/union members are additive only).

- [ ] **Step 8: Commit**

```bash
git add src/lib/types/treatmentPlan.ts src/lib/validation/index.ts src/lib/types/audit.ts tests/unit/treatmentPlanValidation.test.ts
git commit -m "feat(treatment-plans): add types, isPositiveNumber validator, audit actions"
```

---

### Task 2: Capabilities

**Files:**
- Modify: `src/lib/auth/permissions.ts`
- Test: `tests/unit/treatmentPlanCapabilities.test.ts`

**Interfaces:**
- Consumes: `RoleId`, `Capability`, `ROLE_CAPABILITIES`, `CAPABILITY_MODULE` (all from Task 1's unaffected `permissions.ts`)
- Produces: Four new `Capability` members: `'clinical.treatmentPlan.manage'`, `'clinical.treatmentPayment.record'`, `'clinical.treatmentPlan.view'`, `'reports.treatmentIncome.view'`.

- [ ] **Step 1: Write the failing test asserting exact role-list membership**

```typescript
// tests/unit/treatmentPlanCapabilities.test.ts
import { describe, it, expect } from 'vitest'
import { ROLE_CAPABILITIES, CAPABILITY_MODULE, hasCapability } from '@/lib/auth/permissions'

describe('Treatment payment plan capabilities', () => {
  it('clinical.treatmentPlan.manage is exactly super_admin, doctor, cashier', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPlan.manage'].sort()).toEqual(
      ['super_admin', 'doctor', 'cashier'].sort()
    )
  })

  it('clinical.treatmentPayment.record is exactly super_admin, cashier — not doctor', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPayment.record'].sort()).toEqual(
      ['super_admin', 'cashier'].sort()
    )
    expect(hasCapability('doctor', 'clinical.treatmentPayment.record')).toBe(false)
  })

  it('clinical.treatmentPlan.view adds medical_secretary and general_manager to the manage set', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPlan.view'].sort()).toEqual(
      ['super_admin', 'doctor', 'cashier', 'medical_secretary', 'general_manager'].sort()
    )
  })

  it('reports.treatmentIncome.view is exactly super_admin, finance_admin, general_manager — not cashier', () => {
    expect(ROLE_CAPABILITIES['reports.treatmentIncome.view'].sort()).toEqual(
      ['super_admin', 'finance_admin', 'general_manager'].sort()
    )
    expect(hasCapability('cashier', 'reports.treatmentIncome.view')).toBe(false)
  })

  it('all four capabilities are registered in CAPABILITY_MODULE', () => {
    expect(CAPABILITY_MODULE['clinical.treatmentPlan.manage']).toBe('clinical')
    expect(CAPABILITY_MODULE['clinical.treatmentPayment.record']).toBe('clinical')
    expect(CAPABILITY_MODULE['clinical.treatmentPlan.view']).toBe('clinical')
    expect(CAPABILITY_MODULE['reports.treatmentIncome.view']).toBe('reporting')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/treatmentPlanCapabilities.test.ts`
Expected: FAIL — TypeScript compile error, the four capability strings don't exist on the `Capability` union yet.

- [ ] **Step 3: Extend the `Capability` union**

In `src/lib/auth/permissions.ts`, add to the `Capability` union type (after `| 'admin.roleOverrides.manage'`):

```typescript
  // Phase 49 — Treatment Payment Plans. See the three standalone role-list
  // constants below for why none of these is composed from CLINICAL_ROLES/
  // CLINICAL_VIEW_ROLES by reference.
  | 'clinical.treatmentPlan.manage'
  | 'clinical.treatmentPayment.record'
  | 'clinical.treatmentPlan.view'
  | 'reports.treatmentIncome.view'
```

- [ ] **Step 4: Add the four role-list constants**

Add just above `export const ROLE_CAPABILITIES`:

```typescript
// Phase 49 — Treatment Payment Plans. Doctor/cashier/super_admin all need to
// set or revise a patient's total treatment cost — this is information made
// known to all three (illness severity from the doctor, the actual
// negotiation with the patient from the cashier at the till). Standalone
// list, not composed from CLINICAL_ROLES — cashier must never become part
// of the clinical-diagnosis wall just because it needs this one financial
// capability.
const TREATMENT_PLAN_MANAGE_ROLES: RoleId[] = ['super_admin', 'doctor', 'cashier']
// Recording money received is narrower than setting the cost — doctors
// don't handle cash/MoMo at the till, so doctor is deliberately absent here
// despite being in TREATMENT_PLAN_MANAGE_ROLES above.
const TREATMENT_PAYMENT_RECORD_ROLES: RoleId[] = ['super_admin', 'cashier']
// Viewing a patient's plan/balance/payment history is broader than acting
// on it — adds medical_secretary/general_manager, the same clinical-view-
// adjacent roles CLINICAL_VIEW_ROLES already covers, without reusing that
// constant by reference: this list also includes cashier (who needs the
// running balance to take the next payment), and CLINICAL_VIEW_ROLES must
// never silently gain cashier through an unrelated future change.
const TREATMENT_PLAN_VIEW_ROLES: RoleId[] = ['super_admin', 'doctor', 'cashier', 'medical_secretary', 'general_manager']
// The aggregate income report is a financial-oversight surface, not a
// per-patient operational one — finance_admin/general_manager/super_admin
// only. Deliberately excludes cashier (narrow per-patient access already
// covered by TREATMENT_PLAN_VIEW_ROLES above) and doctor (no financial-
// oversight role anywhere else in this app).
const TREATMENT_INCOME_VIEW_ROLES: RoleId[] = ['super_admin', 'finance_admin', 'general_manager']
```

- [ ] **Step 5: Wire the four entries into `CAPABILITY_MODULE` and `ROLE_CAPABILITIES`**

In `CAPABILITY_MODULE`, add (after `'admin.roleOverrides.manage': 'admin',`):

```typescript
  'clinical.treatmentPlan.manage': 'clinical',
  'clinical.treatmentPayment.record': 'clinical',
  'clinical.treatmentPlan.view': 'clinical',
  'reports.treatmentIncome.view': 'reporting',
```

In `ROLE_CAPABILITIES`, add (after `'admin.roleOverrides.manage': ROLE_OVERRIDES_MANAGE_ROLES,`):

```typescript
  'clinical.treatmentPlan.manage': TREATMENT_PLAN_MANAGE_ROLES,
  'clinical.treatmentPayment.record': TREATMENT_PAYMENT_RECORD_ROLES,
  'clinical.treatmentPlan.view': TREATMENT_PLAN_VIEW_ROLES,
  'reports.treatmentIncome.view': TREATMENT_INCOME_VIEW_ROLES,
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run tests/unit/treatmentPlanCapabilities.test.ts`
Expected: PASS

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/auth/permissions.ts tests/unit/treatmentPlanCapabilities.test.ts
git commit -m "feat(treatment-plans): add 4 standalone capabilities for plan/payment/report access"
```

---

### Task 3: Firestore rules

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Consumes: nothing new.
- Produces: default-deny rules for `treatmentPlans`/`treatmentPayments`, matching every other collection.

- [ ] **Step 1: Add the two rule blocks**

In `firestore.rules`, add (near the other clinical collection rules, e.g. next to `match /treatments/{treatmentId}`):

```
    match /treatmentPlans/{planId} {
      allow read, write: if false;
    }
    match /treatmentPayments/{paymentId} {
      allow read, write: if false;
    }
```

- [ ] **Step 2: Sanity-check the rules file is still valid syntax**

Run: `npx firebase deploy --only firestore:rules --dry-run` if available, otherwise visually confirm brace balance matches the surrounding blocks (this sandbox cannot reach a real Firebase project to validate rules directly — this is a manual syntax check only, same limitation this project has recorded before for rules changes made outside a live environment).

- [ ] **Step 3: Commit**

```bash
git add firestore.rules
git commit -m "feat(treatment-plans): default-deny Firestore rules for treatmentPlans/treatmentPayments"
```

---

### Task 4: Installment/deadline status computation (pure function)

**Files:**
- Create: `src/lib/clinical/treatmentPlanStatus.ts`
- Test: `tests/unit/treatmentPlanStatus.test.ts`

**Interfaces:**
- Produces: `TreatmentPlanStatusInput` (`{ totalCost: number; amountPaid: number; firstPaymentAt: Date | null }`), `InstallmentStatus` (`{ index: 1 | 2 | 3; targetAmount: number; dueDate: string | null; met: boolean; overdue: boolean }`), `TreatmentPlanComputedStatus` (`{ installments: InstallmentStatus[]; balanceRemaining: number }`), `getTreatmentPlanStatus(input: TreatmentPlanStatusInput, now?: Date): TreatmentPlanComputedStatus`.
- This function takes a plain `Date | null` for `firstPaymentAt`, never a Firestore `Timestamp` — callers (Task 5's `getTreatmentPlans`) convert with `.toDate()` first, keeping this function framework-independent and trivially unit-testable.

- [ ] **Step 1: Write the failing tests covering the exact scenario from the original request**

```typescript
// tests/unit/treatmentPlanStatus.test.ts
import { describe, it, expect } from 'vitest'
import { getTreatmentPlanStatus } from '@/lib/clinical/treatmentPlanStatus'

describe('getTreatmentPlanStatus', () => {
  it('reports no due dates and nothing overdue when no payment has been made yet', () => {
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 0, firstPaymentAt: null })
    expect(result.installments).toHaveLength(3)
    for (const installment of result.installments) {
      expect(installment.dueDate).toBeNull()
      expect(installment.overdue).toBe(false)
      expect(installment.met).toBe(false)
    }
    expect(result.balanceRemaining).toBe(400000)
  })

  it('the 400k example: a 100k payment does not complete the 200k first installment', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-01-08T00:00:00.000Z') // 1 week in, well before the 4-week deadline
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 100000, firstPaymentAt }, now)
    expect(result.installments[0].targetAmount).toBe(200000)
    expect(result.installments[0].met).toBe(false)
    expect(result.installments[0].overdue).toBe(false)
    expect(result.balanceRemaining).toBe(300000)
  })

  it('a combined 250k payment satisfies installment 1 (50%) but not installment 2 (85%)', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 250000, firstPaymentAt })
    expect(result.installments[0].targetAmount).toBe(200000)
    expect(result.installments[0].met).toBe(true)
    expect(result.installments[1].targetAmount).toBe(340000)
    expect(result.installments[1].met).toBe(false)
  })

  it('flags installment 1 as overdue once week 4 has passed with it still unmet', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-02-01T00:00:00.000Z') // more than 4 weeks later
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 100000, firstPaymentAt }, now)
    expect(result.installments[0].overdue).toBe(true)
  })

  it('never flags a met installment as overdue even after its due date has passed', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-02-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 400000, firstPaymentAt }, now)
    for (const installment of result.installments) {
      expect(installment.met).toBe(true)
      expect(installment.overdue).toBe(false)
    }
    expect(result.balanceRemaining).toBe(0)
  })

  it('due dates land at +4, +6, and +8 weeks from firstPaymentAt', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 0, firstPaymentAt })
    expect(result.installments[0].dueDate).toBe(new Date('2026-01-29T00:00:00.000Z').toISOString())
    expect(result.installments[1].dueDate).toBe(new Date('2026-02-12T00:00:00.000Z').toISOString())
    expect(result.installments[2].dueDate).toBe(new Date('2026-02-26T00:00:00.000Z').toISOString())
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/treatmentPlanStatus.test.ts`
Expected: FAIL — the module doesn't exist yet.

- [ ] **Step 3: Implement `getTreatmentPlanStatus`**

Create `src/lib/clinical/treatmentPlanStatus.ts`:

```typescript
export interface TreatmentPlanStatusInput {
  totalCost: number
  amountPaid: number
  firstPaymentAt: Date | null
}

export interface InstallmentStatus {
  index: 1 | 2 | 3
  targetAmount: number
  dueDate: string | null
  met: boolean
  overdue: boolean
}

export interface TreatmentPlanComputedStatus {
  installments: InstallmentStatus[]
  balanceRemaining: number
}

// The company's standard schedule: 50% by week 4, 85% cumulative (50+35) by
// week 6, 100% by week 8. Tracked as cumulative targets against amountPaid,
// not per-payment bucket assignment, so a single large payment can satisfy
// multiple installments at once (per the spec's explicit decision).
const INSTALLMENT_CUMULATIVE_PERCENTAGES: readonly number[] = [0.5, 0.85, 1]
const INSTALLMENT_DUE_WEEK_OFFSETS: readonly number[] = [4, 6, 8]

// Pure and framework-independent on purpose, same shape as isLowStock —
// never persisted, computed fresh on every read so an edited totalCost
// recalculates thresholds immediately without needing a migration.
export function getTreatmentPlanStatus(
  input: TreatmentPlanStatusInput,
  now: Date = new Date()
): TreatmentPlanComputedStatus {
  const installments: InstallmentStatus[] = INSTALLMENT_CUMULATIVE_PERCENTAGES.map((pct, i) => {
    const targetAmount = input.totalCost * pct
    const met = input.amountPaid >= targetAmount
    let dueDate: string | null = null
    let overdue = false
    // The 8-week clock has not started until the first payment lands — no
    // installment can be overdue before then.
    if (input.firstPaymentAt) {
      const due = new Date(input.firstPaymentAt)
      due.setUTCDate(due.getUTCDate() + INSTALLMENT_DUE_WEEK_OFFSETS[i] * 7)
      dueDate = due.toISOString()
      overdue = !met && now > due
    }
    return { index: (i + 1) as 1 | 2 | 3, targetAmount, dueDate, met, overdue }
  })

  return {
    installments,
    balanceRemaining: Math.max(0, input.totalCost - input.amountPaid),
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/treatmentPlanStatus.test.ts`
Expected: PASS (all 6 tests)

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/clinical/treatmentPlanStatus.ts tests/unit/treatmentPlanStatus.test.ts
git commit -m "feat(treatment-plans): pure installment/deadline status computation"
```

---

### Task 5: Treatment plan creation + listing (`GET`/`POST /api/treatment-plans`)

**Files:**
- Create: `src/lib/clinical/getTreatmentPlans.ts`
- Create: `src/app/api/treatment-plans/route.ts`
- Modify: `tests/setup/fixtures.ts` (add `seedTreatment`)
- Test: `tests/integration/treatmentPlans.test.ts`

**Interfaces:**
- Consumes: `getTreatmentPlanStatus` (Task 4), `requireCapability`/`AuthError`/`SessionUser` (`@/lib/auth/server-guard`), `hasEffectiveCapability` (`@/lib/auth/permissions`), `writeAuditLog` (`@/lib/audit/log`), `isBoundedString`/`isPositiveNumber`/`isNonEmptyString`/`MAX_STRING` (`@/lib/validation`), `TreatmentPlan`/`TreatmentPayment` (Task 1), `seedCustomer`/`seedBranch`/`seedStaff` (already exist in `tests/setup/fixtures.ts`).
- Produces: `TreatmentPaymentRow` (`{ id, amount, method, reference, recordedBy, createdAt: string }`), `TreatmentPlanRow` (`{ id, treatmentId, totalCost, amountPaid, balanceRemaining, status, firstPaymentAt: string | null, installments: InstallmentStatus[], payments: TreatmentPaymentRow[], createdAt: string }`), `getTreatmentPlans(customerId: string, viewer: SessionUser): Promise<TreatmentPlanRow[]>`, `seedTreatment(input: { customerId: string; doctorUid: string; branchId: string }): Promise<{ id: string }>`.

- [ ] **Step 1: Add the `seedTreatment` fixture**

Add to `tests/setup/fixtures.ts` (after `seedCustomer`):

```typescript
export async function seedTreatment(input: { customerId: string; doctorUid: string; branchId: string }): Promise<{ id: string }> {
  const db = getAdminFirestore()
  const ref = db.collection('treatments').doc()
  await ref.set({
    customerId: input.customerId,
    doctorUid: input.doctorUid,
    branchId: input.branchId,
    date: new Date(),
    diagnosis: 'Test diagnosis',
    notes: null,
    prescription: null,
    linkedSaleId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  return { id: ref.id }
}
```

- [ ] **Step 2: Write the failing integration tests for `POST /api/treatment-plans`**

```typescript
// tests/integration/treatmentPlans.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { GET as getTreatmentPlans, POST as postTreatmentPlan } from '@/app/api/treatment-plans/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedCustomer, seedTreatment } from '../setup/fixtures'

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

describe('POST /api/treatment-plans — create', () => {
  let branchId: string
  let customerId: string
  let treatmentId: string
  let doctorCookie: string
  let cashierCookie: string
  let branchManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Plan Branch')).id
    customerId = (await seedCustomer({ name: 'Jane Patient', phone: '555-0100' })).id
    const doctor = await seedStaff({ role: 'doctor', branchId, email: 'doctor-plans@test.local' })
    doctorCookie = doctor.sessionCookie
    treatmentId = (await seedTreatment({ customerId, doctorUid: doctor.uid, branchId })).id
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-plans@test.local' })).sessionCookie
    branchManagerCookie = (await seedStaff({ role: 'branch_manager', branchId, email: 'bm-plans@test.local' })).sessionCookie
  })

  it('a doctor can create a plan with a positive totalCost', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 400000 }))
    )
    expect(res.status).toBe(201)
    const body = await res.json()

    const planDoc = await getAdminFirestore().collection('treatmentPlans').doc(body.id).get()
    expect(planDoc.exists).toBe(true)
    const plan = planDoc.data()!
    expect(plan.totalCost).toBe(400000)
    expect(plan.amountPaid).toBe(0)
    expect(plan.firstPaymentAt).toBeNull()
    expect(plan.status).toBe('active')
    expect(plan.customerId).toBe(customerId)
  })

  it('a cashier can also create a plan, and can optionally link a treatmentId', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 150000, treatmentId }))
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(body.id).get()).data()!
    expect(plan.treatmentId).toBe(treatmentId)
  })

  it('rejects a role without clinical.treatmentPlan.manage (branch_manager)', async () => {
    const res = await withSession(branchManagerCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 100000 }))
    )
    expect(res.status).toBe(403)
  })

  it('rejects a non-positive totalCost', async () => {
    for (const badCost of [0, -5, 'a lot']) {
      const res = await withSession(doctorCookie, () =>
        postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: badCost }))
      )
      expect(res.status).toBe(400)
    }
  })

  it('rejects a customerId that does not reference an existing customer', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId: 'does-not-exist', totalCost: 100000 }))
    )
    expect(res.status).toBe(400)
  })

  it('rejects a treatmentId that does not belong to the given customer', async () => {
    const otherCustomerId = (await seedCustomer({ name: 'Other Patient', phone: '555-0199' })).id
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId: otherCustomerId, totalCost: 100000, treatmentId }))
    )
    expect(res.status).toBe(400)
  })
})

describe('GET /api/treatment-plans — list', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let branchManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('List Branch')).id
    customerId = (await seedCustomer({ name: 'List Patient', phone: '555-0200' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-list@test.local' })).sessionCookie
    branchManagerCookie = (await seedStaff({ role: 'branch_manager', branchId, email: 'bm-list@test.local' })).sessionCookie
    await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 200000 }))
    )
  })

  it('a viewer with clinical.treatmentPlan.view sees the created plan', async () => {
    const res = await withSession(doctorCookie, () =>
      getTreatmentPlans(new Request(`http://localhost?customerId=${customerId}`))
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveLength(1)
    expect(body[0].totalCost).toBe(200000)
    expect(body[0].installments).toHaveLength(3)
  })

  it('rejects a role without clinical.treatmentPlan.view (branch_manager)', async () => {
    const res = await withSession(branchManagerCookie, () =>
      getTreatmentPlans(new Request(`http://localhost?customerId=${customerId}`))
    )
    expect(res.status).toBe(403)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: FAIL — neither `getTreatmentPlans.ts` nor the route file exists yet. (This sandbox's Firestore emulator cannot start, so this will fail on emulator connection rather than assertions — confirm the failure is "module not found" / connection-related, not a logic bypass, then proceed; full pass/fail confirmation is a live-environment step, same limitation recorded for Phases 44/47/48.)

- [ ] **Step 4: Implement `getTreatmentPlans`**

Create `src/lib/clinical/getTreatmentPlans.ts`:

```typescript
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'
import { getTreatmentPlanStatus, type InstallmentStatus } from './treatmentPlanStatus'
import type { TreatmentPlan, TreatmentPayment } from '@/lib/types/treatmentPlan'

export interface TreatmentPaymentRow {
  id: string
  amount: number
  method: TreatmentPayment['method']
  reference: string | null
  recordedBy: string
  createdAt: string
}

export interface TreatmentPlanRow {
  id: string
  treatmentId: string | null
  totalCost: number
  amountPaid: number
  balanceRemaining: number
  status: TreatmentPlan['status']
  firstPaymentAt: string | null
  installments: InstallmentStatus[]
  payments: TreatmentPaymentRow[]
  createdAt: string
}

// Org-wide, like getPatientTreatments — a patient's treatment plans can span
// every branch they were ever billed at. No isBranchLocked check: cashier
// (the only branch-locked role in clinical.treatmentPlan.view's list) still
// needs the patient's full plan/payment history to know the running
// balance before taking the next payment, the same reasoning
// crm.customer.view's purchase history already applies. Single-equality
// query + in-memory sort, matching getLabRecords.ts's established pattern,
// to avoid a new composite index.
export async function getTreatmentPlans(customerId: string, viewer: SessionUser): Promise<TreatmentPlanRow[]> {
  if (!hasEffectiveCapability(viewer, 'clinical.treatmentPlan.view')) {
    throw new AuthError('Forbidden', 403)
  }

  const db = getAdminFirestore()
  const plansSnap = await db.collection('treatmentPlans').where('customerId', '==', customerId).get()

  const plans = plansSnap.docs
    .map((d) => ({ id: d.id, data: d.data() as TreatmentPlan }))
    .sort((a, b) => b.data.createdAt.toMillis() - a.data.createdAt.toMillis())

  const rows: TreatmentPlanRow[] = await Promise.all(
    plans.map(async ({ id, data }) => {
      const paymentsSnap = await db.collection('treatmentPayments').where('planId', '==', id).get()
      const payments: TreatmentPaymentRow[] = paymentsSnap.docs
        .map((d) => {
          const payment = d.data() as TreatmentPayment
          return {
            id: d.id,
            amount: payment.amount,
            method: payment.method,
            reference: payment.reference,
            recordedBy: payment.recordedBy,
            createdAt: payment.createdAt.toDate().toISOString(),
          }
        })
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

      const firstPaymentAtDate = data.firstPaymentAt ? data.firstPaymentAt.toDate() : null
      const { installments, balanceRemaining } = getTreatmentPlanStatus({
        totalCost: data.totalCost,
        amountPaid: data.amountPaid,
        firstPaymentAt: firstPaymentAtDate,
      })

      return {
        id,
        treatmentId: data.treatmentId,
        totalCost: data.totalCost,
        amountPaid: data.amountPaid,
        balanceRemaining,
        status: data.status,
        firstPaymentAt: firstPaymentAtDate ? firstPaymentAtDate.toISOString() : null,
        installments,
        payments,
        createdAt: data.createdAt.toDate().toISOString(),
      }
    })
  )

  return rows
}
```

- [ ] **Step 5: Implement the route**

Create `src/app/api/treatment-plans/route.ts`:

```typescript
import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { getTreatmentPlans } from '@/lib/clinical/getTreatmentPlans'
import { isBoundedString, isPositiveNumber, isNonEmptyString, MAX_STRING } from '@/lib/validation'

export async function GET(request: Request) {
  try {
    const user = await requireCapability('clinical.treatmentPlan.view')
    const { searchParams } = new URL(request.url)
    const customerId = searchParams.get('customerId')
    if (!isBoundedString(customerId)) {
      return NextResponse.json({ error: 'customerId is required and must be at most 500 characters' }, { status: 400 })
    }
    const rows = await getTreatmentPlans(customerId, user)
    return NextResponse.json(rows)
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCapability('clinical.treatmentPlan.manage')
    const body = await request.json()

    if (!isBoundedString(body.customerId)) {
      return NextResponse.json({ error: 'customerId is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isPositiveNumber(body.totalCost)) {
      return NextResponse.json({ error: 'totalCost must be a positive number' }, { status: 400 })
    }

    const db = getAdminFirestore()
    const customerId = body.customerId.trim()
    const customerSnap = await db.collection('customers').doc(customerId).get()
    if (!customerSnap.exists) {
      return NextResponse.json({ error: 'customerId does not reference an existing customer' }, { status: 400 })
    }

    // Optional link to the diagnosis/visit that prompted this plan — same
    // validation shape api/lab-orders/route.ts already applies to its own
    // treatmentId field.
    let treatmentId: string | null = null
    if ('treatmentId' in body && body.treatmentId !== undefined && body.treatmentId !== null && body.treatmentId !== '') {
      if (!isNonEmptyString(body.treatmentId) || body.treatmentId.trim().length > MAX_STRING) {
        return NextResponse.json({ error: 'treatmentId must be a string of at most 500 characters, or null' }, { status: 400 })
      }
      const treatmentSnap = await db.collection('treatments').doc(body.treatmentId.trim()).get()
      if (!treatmentSnap.exists || (treatmentSnap.data()!.customerId as string) !== customerId) {
        return NextResponse.json({ error: 'treatmentId does not reference a treatment belonging to this customer' }, { status: 400 })
      }
      treatmentId = body.treatmentId.trim()
    }

    const planData = {
      customerId,
      treatmentId,
      branchId: user.branchId,
      totalCost: body.totalCost,
      amountPaid: 0,
      firstPaymentAt: null,
      status: 'active' as const,
      createdBy: user.uid,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const docRef = await db.collection('treatmentPlans').add(planData)

    await writeAuditLog({
      action: 'treatment_plan_create',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: customerId,
      branchId: user.branchId,
      details: { totalCost: body.totalCost, treatmentId },
    })

    return NextResponse.json({ id: docRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: PASS in a live environment with the Firestore emulator running (cannot be confirmed in this sandbox — see Global Constraints).

- [ ] **Step 7: Typecheck and lint the touched files**

Run: `npx tsc --noEmit` and `npx eslint src/lib/clinical/getTreatmentPlans.ts src/app/api/treatment-plans/route.ts tests/setup/fixtures.ts`
Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add src/lib/clinical/getTreatmentPlans.ts src/app/api/treatment-plans/route.ts tests/setup/fixtures.ts tests/integration/treatmentPlans.test.ts
git commit -m "feat(treatment-plans): plan creation + listing (GET/POST /api/treatment-plans)"
```

---

### Task 6: Edit cost (`PATCH /api/treatment-plans/[planId]`)

**Files:**
- Create: `src/app/api/treatment-plans/[planId]/route.ts`
- Modify: `tests/integration/treatmentPlans.test.ts` (append a new `describe` block)

**Interfaces:**
- Consumes: `TreatmentPlan` (Task 1), `isPositiveNumber` (Task 1), `requireCapability`/`AuthError` (`@/lib/auth/server-guard`), `writeAuditLog` (`@/lib/audit/log`).
- Produces: `PATCH` handler at `/api/treatment-plans/[planId]`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/integration/treatmentPlans.test.ts` (add this import at the top alongside the existing ones: `import { PATCH as patchTreatmentPlan } from '@/app/api/treatment-plans/[planId]/route'`):

```typescript
describe('PATCH /api/treatment-plans/[planId] — edit cost', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let cashierCookie: string
  let planId: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Edit Branch')).id
    customerId = (await seedCustomer({ name: 'Edit Patient', phone: '555-0300' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-edit@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-edit@test.local' })).sessionCookie
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 300000 }))
    )
    planId = (await createRes.json()).id
  })

  it('a doctor can revise the total cost, and it writes a before/after audit entry', async () => {
    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${planId}`, 'PATCH', { totalCost: 350000 }), {
        params: Promise.resolve({ planId }),
      })
    )
    expect(res.status).toBe(200)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.totalCost).toBe(350000)

    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'treatment_plan_cost_change')
      .get()
    expect(auditSnap.docs.some((d) => d.data().details.from === 300000 && d.data().details.to === 350000)).toBe(true)
  })

  it('rejects a non-positive totalCost', async () => {
    const res = await withSession(cashierCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${planId}`, 'PATCH', { totalCost: -1 }), {
        params: Promise.resolve({ planId }),
      })
    )
    expect(res.status).toBe(400)
  })

  it('404s for a plan that does not exist', async () => {
    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest('http://localhost/api/treatment-plans/does-not-exist', 'PATCH', { totalCost: 100000 }), {
        params: Promise.resolve({ planId: 'does-not-exist' }),
      })
    )
    expect(res.status).toBe(404)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: FAIL — `src/app/api/treatment-plans/[planId]/route.ts` doesn't exist yet.

- [ ] **Step 3: Implement the route**

Create `src/app/api/treatment-plans/[planId]/route.ts`:

```typescript
import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { isPositiveNumber } from '@/lib/validation'
import type { TreatmentPlan } from '@/lib/types/treatmentPlan'

export async function PATCH(request: Request, { params }: { params: Promise<{ planId: string }> }) {
  try {
    const user = await requireCapability('clinical.treatmentPlan.manage')
    const { planId } = await params
    const body = await request.json()

    if (!isPositiveNumber(body.totalCost)) {
      return NextResponse.json({ error: 'totalCost must be a positive number' }, { status: 400 })
    }

    const db = getAdminFirestore()
    const planRef = db.collection('treatmentPlans').doc(planId)
    const planSnap = await planRef.get()
    if (!planSnap.exists) {
      return NextResponse.json({ error: 'Treatment plan not found' }, { status: 404 })
    }
    const plan = planSnap.data() as TreatmentPlan
    // A completed plan is read-only history — editing its cost after the
    // fact could un-complete it in a way nothing in the UI expects.
    if (plan.status !== 'active') {
      return NextResponse.json({ error: 'Cannot edit the cost of a completed treatment plan' }, { status: 409 })
    }

    const previousTotalCost = plan.totalCost
    await planRef.update({ totalCost: body.totalCost, updatedAt: new Date() })

    await writeAuditLog({
      action: 'treatment_plan_cost_change',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: plan.customerId,
      branchId: plan.branchId,
      details: { planId, from: previousTotalCost, to: body.totalCost },
    })

    return NextResponse.json({ id: planId })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: PASS in a live environment (see Global Constraints note on this sandbox).

- [ ] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit` and `npx eslint src/app/api/treatment-plans/[planId]/route.ts`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/treatment-plans/[planId]/route.ts tests/integration/treatmentPlans.test.ts
git commit -m "feat(treatment-plans): edit total cost with audit trail (PATCH /api/treatment-plans/[planId])"
```

---

### Task 7: Record a payment (`POST /api/treatment-plans/[planId]/payments`)

**Files:**
- Create: `src/app/api/treatment-plans/[planId]/payments/route.ts`
- Modify: `tests/integration/treatmentPlans.test.ts` (append a new `describe` block)

**Interfaces:**
- Consumes: `TreatmentPlan` (Task 1), `isPositiveNumber`/`isBoundedString` (Task 1/existing), `requireCapability`/`AuthError` (`@/lib/auth/server-guard`), `writeAuditLog` (`@/lib/audit/log`).
- Produces: `POST` handler at `/api/treatment-plans/[planId]/payments`.

- [ ] **Step 1: Write the failing tests covering the transactional behavior**

Append to `tests/integration/treatmentPlans.test.ts` (add import: `import { POST as postTreatmentPayment } from '@/app/api/treatment-plans/[planId]/payments/route'`):

```typescript
describe('POST /api/treatment-plans/[planId]/payments — record payment', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let cashierCookie: string
  let planId: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Payment Branch')).id
    customerId = (await seedCustomer({ name: 'Payment Patient', phone: '555-0400' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-pay@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-pay@test.local' })).sessionCookie
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 400000 }))
    )
    planId = (await createRes.json()).id
  })

  it('a doctor cannot record a payment (only cashier/super_admin can)', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 100000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(403)
  })

  it('the first payment sets firstPaymentAt and increments amountPaid', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 100000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.amountPaid).toBe(100000)
    expect(plan.firstPaymentAt).not.toBeNull()
    expect(plan.status).toBe('active')
  })

  it('a second payment does not reset firstPaymentAt, and method/reference are recorded on the ledger', async () => {
    const planBefore = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', {
          amount: 50000,
          method: 'mtn_momo',
          reference: 'MOMO-123',
        }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const planAfter = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(planAfter.amountPaid).toBe(150000)
    expect(planAfter.firstPaymentAt.toMillis()).toBe(planBefore.firstPaymentAt.toMillis())

    const payment = (await getAdminFirestore().collection('treatmentPayments').doc(body.id).get()).data()!
    expect(payment.method).toBe('mtn_momo')
    expect(payment.reference).toBe('MOMO-123')
  })

  it('a payment that reaches the total cost flips status to completed', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 250000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.amountPaid).toBe(400000)
    expect(plan.status).toBe('completed')
  })

  it('rejects a further payment against a completed plan with 409', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 1000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(409)
  })

  it('rejects a non-positive amount and an invalid method', async () => {
    const freshPlanRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 100000 }))
    )
    const freshPlanId = (await freshPlanRes.json()).id

    const badAmountRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 0, method: 'cash' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(badAmountRes.status).toBe(400)

    const badMethodRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 1000, method: 'bitcoin' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(badMethodRes.status).toBe(400)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: FAIL — the payments route doesn't exist yet.

- [ ] **Step 3: Implement the route**

Create `src/app/api/treatment-plans/[planId]/payments/route.ts`:

```typescript
import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { isPositiveNumber, isBoundedString } from '@/lib/validation'
import type { TreatmentPlan } from '@/lib/types/treatmentPlan'

const PAYMENT_METHODS = ['cash', 'mtn_momo', 'orange_money'] as const
type PaymentMethod = typeof PAYMENT_METHODS[number]

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value)
}

export async function POST(request: Request, { params }: { params: Promise<{ planId: string }> }) {
  try {
    const user = await requireCapability('clinical.treatmentPayment.record')
    const { planId } = await params
    const body = await request.json()

    if (!isPositiveNumber(body.amount)) {
      return NextResponse.json({ error: 'amount must be a positive number' }, { status: 400 })
    }
    if (!isPaymentMethod(body.method)) {
      return NextResponse.json({ error: 'method must be one of cash, mtn_momo, orange_money' }, { status: 400 })
    }
    let reference: string | null = null
    if ('reference' in body && body.reference !== undefined && body.reference !== null && body.reference !== '') {
      if (!isBoundedString(body.reference)) {
        return NextResponse.json({ error: 'reference must be a string of at most 500 characters, or null' }, { status: 400 })
      }
      reference = body.reference.trim()
    }

    const db = getAdminFirestore()
    const planRef = db.collection('treatmentPlans').doc(planId)
    const paymentRef = db.collection('treatmentPayments').doc()
    let planCustomerId = ''

    try {
      await db.runTransaction(async (tx) => {
        // Read before any write, per this project's standing transaction rule.
        const planSnap = await tx.get(planRef)
        if (!planSnap.exists) {
          throw new AuthError('Treatment plan not found', 404)
        }
        const plan = planSnap.data() as TreatmentPlan
        if (plan.status !== 'active') {
          throw new AuthError('Cannot record a payment against a completed treatment plan', 409)
        }
        planCustomerId = plan.customerId

        const newAmountPaid = plan.amountPaid + body.amount
        const isFirstPayment = plan.firstPaymentAt === null
        const now = new Date()

        tx.set(paymentRef, {
          planId,
          customerId: plan.customerId,
          branchId: user.branchId,
          amount: body.amount,
          method: body.method,
          reference,
          recordedBy: user.uid,
          createdAt: now,
        })

        tx.update(planRef, {
          amountPaid: newAmountPaid,
          // Set exactly once, on the real first payment — never re-set,
          // which is what starts the 8-week clock at the right moment.
          firstPaymentAt: isFirstPayment ? now : plan.firstPaymentAt,
          status: newAmountPaid >= plan.totalCost ? 'completed' : 'active',
          updatedAt: now,
        })
      })
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    await writeAuditLog({
      action: 'treatment_payment_record',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: planCustomerId,
      branchId: user.branchId,
      details: { planId, amount: body.amount, method: body.method },
    })

    return NextResponse.json({ id: paymentRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/treatmentPlans.test.ts`
Expected: PASS in a live environment (see Global Constraints note on this sandbox).

- [ ] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit` and `npx eslint src/app/api/treatment-plans/[planId]/payments/route.ts`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/treatment-plans/[planId]/payments/route.ts tests/integration/treatmentPlans.test.ts
git commit -m "feat(treatment-plans): record payments transactionally, starting the installment clock on first payment"
```

---

### Task 8: UI forms — create plan, record payment

**Files:**
- Create: `src/components/clinical/TreatmentPlanForm.tsx`
- Create: `src/components/clinical/TreatmentPlanPaymentForm.tsx`
- Test: `tests/unit/treatmentPlanFormFields.test.ts`

**Interfaces:**
- Consumes: `Button` (`@/components/ui/Button`), `Alert` (`@/components/ui/Alert`).
- Produces: `TreatmentPlanFormProps` (`{ customerId: string; treatmentOptions: { id: string; label: string }[]; onDone: () => void }`), `TreatmentPlanPaymentFormProps` (`{ planId: string; onDone: () => void }`).

- [ ] **Step 1: Write the failing content-assertion tests**

This mirrors the established pattern in `tests/unit/productFormBranchQuantity.test.ts` — reading the real source file and asserting it contains the field ids/payload keys a reviewer needs to see wired correctly.

```typescript
// tests/unit/treatmentPlanFormFields.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('TreatmentPlanForm (create a treatment plan)', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanForm.tsx'), 'utf8')

  it('renders the total cost field and posts to /api/treatment-plans', () => {
    expect(content).toContain('id="treatment-plan-total-cost"')
    expect(content).toContain("fetch('/api/treatment-plans'")
    expect(content).toContain('totalCost: Number(totalCost)')
  })

  it('sends the optional treatmentId as null when not selected', () => {
    expect(content).toContain('treatmentId: treatmentId || null')
  })
})

describe('TreatmentPlanPaymentForm (record a payment)', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanPaymentForm.tsx'), 'utf8')

  it('renders amount and method fields and posts to the payments sub-route', () => {
    expect(content).toContain('id="treatment-payment-amount"')
    expect(content).toContain('id="treatment-payment-method"')
    expect(content).toContain('/api/treatment-plans/${planId}/payments')
  })

  it('offers all three payment methods matching SalePayment.method', () => {
    expect(content).toContain("'cash'")
    expect(content).toContain("'mtn_momo'")
    expect(content).toContain("'orange_money'")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/treatmentPlanFormFields.test.ts`
Expected: FAIL — neither component file exists yet.

- [ ] **Step 3: Implement `TreatmentPlanForm.tsx`**

Create `src/components/clinical/TreatmentPlanForm.tsx`:

```tsx
'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

export interface TreatmentPlanFormProps {
  customerId: string
  treatmentOptions: { id: string; label: string }[]
  onDone: () => void
}

export default function TreatmentPlanForm({ customerId, treatmentOptions, onDone }: TreatmentPlanFormProps) {
  const [totalCost, setTotalCost] = useState('')
  const [treatmentId, setTreatmentId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const payload = {
      customerId,
      totalCost: Number(totalCost),
      treatmentId: treatmentId || null,
    }

    try {
      const res = await fetch('/api/treatment-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save — check your connection and try again.')
        setSubmitting(false)
        return
      }
      onDone()
    } catch {
      setError('Could not save — check your connection and try again.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <div>
        <label htmlFor="treatment-plan-total-cost" className="block text-sm font-medium text-ink">
          Total treatment cost (XAF)
        </label>
        <input
          id="treatment-plan-total-cost"
          required
          type="number"
          min={1}
          step={1}
          value={totalCost}
          onChange={(e) => setTotalCost(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink placeholder:text-slate focus:border-marine"
        />
      </div>
      {treatmentOptions.length > 0 && (
        <div>
          <label htmlFor="treatment-plan-treatment" className="block text-sm font-medium text-ink">
            Linked treatment record (optional)
          </label>
          <select
            id="treatment-plan-treatment"
            value={treatmentId}
            onChange={(e) => setTreatmentId(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
          >
            <option value="">None</option>
            {treatmentOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <Alert tone="error" inline>
          {error}
        </Alert>
      )}
      <Button type="submit" size="touch" loading={submitting}>
        Create treatment plan
      </Button>
    </form>
  )
}
```

- [ ] **Step 4: Implement `TreatmentPlanPaymentForm.tsx`**

Create `src/components/clinical/TreatmentPlanPaymentForm.tsx`:

```tsx
'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

export interface TreatmentPlanPaymentFormProps {
  planId: string
  onDone: () => void
}

const PAYMENT_METHOD_OPTIONS: Array<{ value: 'cash' | 'mtn_momo' | 'orange_money'; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'mtn_momo', label: 'MTN Mobile Money' },
  { value: 'orange_money', label: 'Orange Money' },
]

export default function TreatmentPlanPaymentForm({ planId, onDone }: TreatmentPlanPaymentFormProps) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'cash' | 'mtn_momo' | 'orange_money'>('cash')
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const payload = {
      amount: Number(amount),
      method,
      reference: reference.trim() || null,
    }

    try {
      const res = await fetch(`/api/treatment-plans/${planId}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save — check your connection and try again.')
        setSubmitting(false)
        return
      }
      onDone()
    } catch {
      setError('Could not save — check your connection and try again.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <div>
        <label htmlFor="treatment-payment-amount" className="block text-sm font-medium text-ink">
          Amount (XAF)
        </label>
        <input
          id="treatment-payment-amount"
          required
          type="number"
          min={1}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink placeholder:text-slate focus:border-marine"
        />
      </div>
      <div>
        <label htmlFor="treatment-payment-method" className="block text-sm font-medium text-ink">
          Payment method
        </label>
        <select
          id="treatment-payment-method"
          value={method}
          onChange={(e) => setMethod(e.target.value as 'cash' | 'mtn_momo' | 'orange_money')}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
        >
          {PAYMENT_METHOD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      {method !== 'cash' && (
        <div>
          <label htmlFor="treatment-payment-reference" className="block text-sm font-medium text-ink">
            Confirmation code (optional)
          </label>
          <input
            id="treatment-payment-reference"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
      )}
      {error && (
        <Alert tone="error" inline>
          {error}
        </Alert>
      )}
      <Button type="submit" size="touch" loading={submitting}>
        Record payment
      </Button>
    </form>
  )
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/unit/treatmentPlanFormFields.test.ts`
Expected: PASS

- [ ] **Step 6: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add src/components/clinical/TreatmentPlanForm.tsx src/components/clinical/TreatmentPlanPaymentForm.tsx tests/unit/treatmentPlanFormFields.test.ts
git commit -m "feat(treatment-plans): create-plan and record-payment forms"
```

---

### Task 9: `TreatmentPlanSection` (list + orchestration)

**Files:**
- Create: `src/components/clinical/TreatmentPlanSection.tsx`
- Test: `tests/unit/treatmentPlanSectionWiring.test.ts`

**Interfaces:**
- Consumes: `TreatmentPlanRow` (Task 5's `@/lib/clinical/getTreatmentPlans`), `TreatmentPlanForm`/`TreatmentPlanPaymentForm` (Task 8), `Button`/`Badge`/`Alert`/`EmptyState` (`@/components/ui/*`), `formatCurrency` (`@/lib/format`).
- Produces: `TreatmentPlanSectionProps` (`{ customerId: string; plans: TreatmentPlanRow[]; treatmentOptions: { id: string; label: string }[]; canManage: boolean; canRecordPayment: boolean }`).

- [ ] **Step 1: Write the failing content-assertion test**

```typescript
// tests/unit/treatmentPlanSectionWiring.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('TreatmentPlanSection', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanSection.tsx'), 'utf8')

  it('gates the create-plan action behind canManage and the record-payment action behind canRecordPayment', () => {
    expect(content).toContain('canManage &&')
    expect(content).toContain('canRecordPayment &&')
  })

  it('only offers Edit cost / Record payment actions while the plan is active', () => {
    expect(content).toContain("plan.status === 'active' &&")
  })

  it('refreshes the page via router.refresh() after a successful action, the same self-contained pattern as ClinicalSection', () => {
    expect(content).toContain('useRouter')
    expect(content).toContain('useTransition')
    expect(content).toContain('router.refresh()')
  })

  it('renders each installment with its met/overdue status', () => {
    expect(content).toContain('installment.met')
    expect(content).toContain('installment.overdue')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/treatmentPlanSectionWiring.test.ts`
Expected: FAIL — the component doesn't exist yet.

- [ ] **Step 3: Implement `TreatmentPlanSection.tsx`**

Create `src/components/clinical/TreatmentPlanSection.tsx`:

```tsx
'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import TreatmentPlanForm from './TreatmentPlanForm'
import TreatmentPlanPaymentForm from './TreatmentPlanPaymentForm'
import { formatCurrency } from '@/lib/format'
import { HandCoins } from 'lucide-react'
import type { TreatmentPlanRow } from '@/lib/clinical/getTreatmentPlans'

export interface TreatmentPlanSectionProps {
  customerId: string
  plans: TreatmentPlanRow[]
  treatmentOptions: { id: string; label: string }[]
  canManage: boolean
  canRecordPayment: boolean
}

function installmentBadgeTone(met: boolean, overdue: boolean): 'success' | 'warning' | 'error' {
  if (met) return 'success'
  if (overdue) return 'error'
  return 'warning'
}

function installmentLabel(met: boolean, overdue: boolean): string {
  if (met) return 'Met'
  if (overdue) return 'Overdue'
  return 'Pending'
}

export default function TreatmentPlanSection({
  customerId,
  plans,
  treatmentOptions,
  canManage,
  canRecordPayment,
}: TreatmentPlanSectionProps) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [recordingPaymentForPlanId, setRecordingPaymentForPlanId] = useState<string | null>(null)
  const [editingCostForPlanId, setEditingCostForPlanId] = useState<string | null>(null)
  const [editCostValue, setEditCostValue] = useState('')
  const [editCostError, setEditCostError] = useState<string | null>(null)
  const [editCostSubmitting, setEditCostSubmitting] = useState(false)

  function refresh() {
    startTransition(() => router.refresh())
  }

  async function handleEditCostSubmit(planId: string, e: React.FormEvent) {
    e.preventDefault()
    setEditCostError(null)
    setEditCostSubmitting(true)
    try {
      const res = await fetch(`/api/treatment-plans/${planId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalCost: Number(editCostValue) }),
      })
      const body = await res.json()
      if (!res.ok) {
        setEditCostError(body.error ?? 'Could not save — check your connection and try again.')
        setEditCostSubmitting(false)
        return
      }
      setEditingCostForPlanId(null)
      setEditCostSubmitting(false)
      refresh()
    } catch {
      setEditCostError('Could not save — check your connection and try again.')
      setEditCostSubmitting(false)
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-medium text-ink">Treatment plans</h2>

      {plans.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="No treatment plans yet"
          description="Create a treatment plan below to start tracking this patient's treatment cost and payments."
        />
      ) : (
        <div className="space-y-4">
          {plans.map((plan) => (
            <div key={plan.id} className="space-y-3 rounded-2xl border border-mist bg-surface p-4 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-slate">Total cost</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.totalCost)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate">Amount paid</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.amountPaid)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate">Balance remaining</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.balanceRemaining)}</p>
                </div>
                <Badge tone={plan.status === 'completed' ? 'success' : 'neutral'}>
                  {plan.status === 'completed' ? 'Completed' : 'Active'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {plan.installments.map((installment) => (
                  <div key={installment.index} className="rounded-lg border border-mist p-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink">Installment {installment.index}</span>
                      <Badge tone={installmentBadgeTone(installment.met, installment.overdue)}>
                        {installmentLabel(installment.met, installment.overdue)}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate">Target: {formatCurrency(installment.targetAmount)}</p>
                    <p className="text-xs text-slate">
                      Due: {installment.dueDate ? new Date(installment.dueDate).toLocaleDateString() : 'Starts at first payment'}
                    </p>
                  </div>
                ))}
              </div>

              {plan.payments.length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">Payment history</p>
                  <ul className="space-y-1 text-sm text-ink">
                    {plan.payments.map((payment) => (
                      <li key={payment.id} className="flex items-center justify-between gap-2">
                        <span>
                          {new Date(payment.createdAt).toLocaleString()} — {payment.method}
                          {payment.reference ? ` (${payment.reference})` : ''}
                        </span>
                        <span className="font-mono">{formatCurrency(payment.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.status === 'active' && (canManage || canRecordPayment) && (
                <div className="flex flex-wrap items-center gap-2">
                  {canManage && (
                    <Button
                      variant="secondary"
                      size="touch"
                      onClick={() => {
                        setEditingCostForPlanId((prev) => (prev === plan.id ? null : plan.id))
                        setEditCostValue(String(plan.totalCost))
                        setEditCostError(null)
                      }}
                    >
                      Edit cost
                    </Button>
                  )}
                  {canRecordPayment && (
                    <Button
                      variant="secondary"
                      size="touch"
                      onClick={() => setRecordingPaymentForPlanId((prev) => (prev === plan.id ? null : plan.id))}
                    >
                      Record payment
                    </Button>
                  )}
                </div>
              )}

              {editingCostForPlanId === plan.id && (
                <form onSubmit={(e) => handleEditCostSubmit(plan.id, e)} className="max-w-xs space-y-2">
                  <label htmlFor={`edit-cost-${plan.id}`} className="block text-sm font-medium text-ink">
                    New total cost (XAF)
                  </label>
                  <input
                    id={`edit-cost-${plan.id}`}
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={editCostValue}
                    onChange={(e) => setEditCostValue(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink focus:border-marine"
                  />
                  {editCostError && (
                    <Alert tone="error" inline>
                      {editCostError}
                    </Alert>
                  )}
                  <Button type="submit" size="touch" loading={editCostSubmitting}>
                    Save
                  </Button>
                </form>
              )}

              {recordingPaymentForPlanId === plan.id && (
                <TreatmentPlanPaymentForm
                  planId={plan.id}
                  onDone={() => {
                    setRecordingPaymentForPlanId(null)
                    refresh()
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <div className="space-y-3">
          <Button size="touch" onClick={() => setShowCreateForm((prev) => !prev)}>
            New treatment plan
          </Button>
          {showCreateForm && (
            <TreatmentPlanForm
              customerId={customerId}
              treatmentOptions={treatmentOptions}
              onDone={() => {
                setShowCreateForm(false)
                refresh()
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/treatmentPlanSectionWiring.test.ts`
Expected: PASS

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean (confirms `Badge`'s `tone` prop accepts `'success' | 'warning' | 'error' | 'neutral'`, matching Task 15's documented `BadgeTone`).

- [ ] **Step 6: Commit**

```bash
git add src/components/clinical/TreatmentPlanSection.tsx tests/unit/treatmentPlanSectionWiring.test.ts
git commit -m "feat(treatment-plans): TreatmentPlanSection — list, installment badges, edit-cost, record-payment"
```

---

### Task 10: Wire into the customer detail page

**Files:**
- Modify: `src/app/(dashboard)/customers/[id]/page.tsx`
- Test: `tests/unit/customerPageTreatmentPlansWiring.test.ts`

**Interfaces:**
- Consumes: `getTreatmentPlans` (Task 5), `TreatmentPlanSection` (Task 9), `hasEffectiveCapability` (existing import already in this file).
- Produces: no new exports — this task only adds a new section + data fetch to an existing Server Component.

- [ ] **Step 1: Write the failing content-assertion test**

```typescript
// tests/unit/customerPageTreatmentPlansWiring.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Customer detail page wires in TreatmentPlanSection', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'customers', '[id]', 'page.tsx'),
    'utf8'
  )

  it('imports getTreatmentPlans and TreatmentPlanSection', () => {
    expect(content).toContain("import { getTreatmentPlans } from '@/lib/clinical/getTreatmentPlans'")
    expect(content).toContain("import TreatmentPlanSection from '@/components/clinical/TreatmentPlanSection'")
  })

  it('computes the three new capability booleans via hasEffectiveCapability', () => {
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPlan.view')")
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPlan.manage')")
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPayment.record')")
  })

  it('only fetches plans when the viewer can view them', () => {
    expect(content).toContain('canViewTreatmentPlans ? await getTreatmentPlans(id, user) : []')
  })

  it('renders TreatmentPlanSection gated by canViewTreatmentPlans', () => {
    expect(content).toContain('{canViewTreatmentPlans && (')
    expect(content).toContain('<TreatmentPlanSection')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/customerPageTreatmentPlansWiring.test.ts`
Expected: FAIL — none of this wiring exists yet.

- [ ] **Step 3: Edit the customer detail page**

In `src/app/(dashboard)/customers/[id]/page.tsx`, add imports (after the existing `import IntakeSection from '@/components/clinical/IntakeSection'` line):

```typescript
import { getTreatmentPlans } from '@/lib/clinical/getTreatmentPlans'
import TreatmentPlanSection from '@/components/clinical/TreatmentPlanSection'
```

After the existing `const intake = canViewIntake ? await getPatientIntake(id, user) : { demographics: null, visits: [] }` line, add:

```typescript
  // No change needed to the top-level requireAnyCapability([...]) guard above:
  // every role that can hold any of these three new capabilities already
  // passes it today — doctor/medical_secretary/general_manager via
  // clinical.record.view, cashier via crm.customer.view, super_admin via
  // everything. finance_admin (reports.treatmentIncome.view) never needs to
  // reach this per-patient page at all.
  const canViewTreatmentPlans = hasEffectiveCapability(user, 'clinical.treatmentPlan.view')
  const canManageTreatmentPlans = hasEffectiveCapability(user, 'clinical.treatmentPlan.manage')
  const canRecordTreatmentPayment = hasEffectiveCapability(user, 'clinical.treatmentPayment.record')
  const treatmentPlans = canViewTreatmentPlans ? await getTreatmentPlans(id, user) : []
```

Finally, add a new top-level section — insert it right after the existing `{(canViewClinical || canViewSeminarAttendance) && ( ... )}` block (the `ClinicalSection` block) and before the `{canManageAppointments && ( ... )}` block:

```tsx
      {canViewTreatmentPlans && (
        <div className="border-t border-mist pt-8">
          <TreatmentPlanSection
            customerId={id}
            plans={treatmentPlans}
            treatmentOptions={treatments.map((t) => ({ id: t.id, label: `${t.date} — ${t.diagnosis}` }))}
            canManage={canManageTreatmentPlans}
            canRecordPayment={canRecordTreatmentPayment}
          />
        </div>
      )}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/customerPageTreatmentPlansWiring.test.ts`
Expected: PASS

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 6: Run the full unit suite to confirm no regressions in nearby tests**

Run: `npx vitest run tests/unit`
Expected: all passing, including the pre-existing clinical/customer-page-related unit tests.

- [ ] **Step 7: Commit**

```bash
git add "src/app/(dashboard)/customers/[id]/page.tsx" tests/unit/customerPageTreatmentPlansWiring.test.ts
git commit -m "feat(treatment-plans): wire TreatmentPlanSection into the customer detail page"
```

---

### Task 11: Treatment Income report builder

**Files:**
- Create: `src/lib/reports/treatmentIncome.ts`
- Modify: `tests/setup/fixtures.ts` (add `seedTreatmentPlan`, `seedTreatmentPayment`)
- Test: `tests/integration/treatmentIncomeReport.test.ts`

**Interfaces:**
- Consumes: `getAdminFirestore` (`@/lib/firebase/admin`), `TreatmentPayment` (Task 1).
- Produces: `ReportValidationError`, `TreatmentIncomeReportRow` (`{ id, customerId, customerName, amount, method, createdAt: string }`), `TreatmentIncomeReport` (`{ range: { start, end }, totalIncome, paymentCount, byBranch: Array<{ branchId, branchName, amount, count }>, payments: TreatmentIncomeReportRow[] }`), `buildTreatmentIncomeReport(startParam: string | null, endParam: string | null, branchIdParam: string | null): Promise<TreatmentIncomeReport>`, `seedTreatmentPlan(input: { customerId: string; branchId: string; totalCost: number; createdBy?: string }): Promise<{ id: string }>`, `seedTreatmentPayment(input: { planId: string; customerId: string; branchId: string; amount: number; method?: 'cash' | 'mtn_momo' | 'orange_money'; createdAt?: Date; recordedBy?: string }): Promise<{ id: string }>`.

- [ ] **Step 1: Add the two seed fixtures**

Add to `tests/setup/fixtures.ts` (after `seedTreatment`):

```typescript
export async function seedTreatmentPlan(input: { customerId: string; branchId: string; totalCost: number; createdBy?: string }): Promise<{ id: string }> {
  const db = getAdminFirestore()
  const ref = db.collection('treatmentPlans').doc()
  await ref.set({
    customerId: input.customerId,
    treatmentId: null,
    branchId: input.branchId,
    totalCost: input.totalCost,
    amountPaid: 0,
    firstPaymentAt: null,
    status: 'active',
    createdBy: input.createdBy ?? 'test-doctor',
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  return { id: ref.id }
}

export async function seedTreatmentPayment(input: {
  planId: string
  customerId: string
  branchId: string
  amount: number
  method?: 'cash' | 'mtn_momo' | 'orange_money'
  createdAt?: Date
  recordedBy?: string
}): Promise<{ id: string }> {
  const db = getAdminFirestore()
  const ref = db.collection('treatmentPayments').doc()
  await ref.set({
    planId: input.planId,
    customerId: input.customerId,
    branchId: input.branchId,
    amount: input.amount,
    method: input.method ?? 'cash',
    reference: null,
    recordedBy: input.recordedBy ?? 'test-cashier',
    createdAt: input.createdAt ?? new Date(),
  })
  return { id: ref.id }
}
```

- [ ] **Step 2: Write the failing report tests**

```typescript
// tests/integration/treatmentIncomeReport.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { buildTreatmentIncomeReport, ReportValidationError } from '@/lib/reports/treatmentIncome'
import { resetEmulator, seedBranch, seedCustomer, seedTreatmentPlan, seedTreatmentPayment } from '../setup/fixtures'

describe('buildTreatmentIncomeReport', () => {
  let branchAId: string
  let branchBId: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    branchAId = (await seedBranch('Income Branch A')).id
    branchBId = (await seedBranch('Income Branch B')).id
    customerId = (await seedCustomer({ name: 'Income Patient', phone: '555-0500' })).id
    const planA = await seedTreatmentPlan({ customerId, branchId: branchAId, totalCost: 400000 })
    const planB = await seedTreatmentPlan({ customerId, branchId: branchBId, totalCost: 200000 })
    await seedTreatmentPayment({ planId: planA.id, customerId, branchId: branchAId, amount: 150000, method: 'cash' })
    await seedTreatmentPayment({ planId: planA.id, customerId, branchId: branchAId, amount: 50000, method: 'mtn_momo' })
    await seedTreatmentPayment({ planId: planB.id, customerId, branchId: branchBId, amount: 200000, method: 'orange_money' })
  })

  it('totals income and payment count across all branches by default', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    expect(report.totalIncome).toBe(400000)
    expect(report.paymentCount).toBe(3)
    expect(report.payments).toHaveLength(3)
  })

  it('breaks down income by branch', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    const branchA = report.byBranch.find((b) => b.branchId === branchAId)!
    const branchB = report.byBranch.find((b) => b.branchId === branchBId)!
    expect(branchA.amount).toBe(200000)
    expect(branchA.count).toBe(2)
    expect(branchB.amount).toBe(200000)
    expect(branchB.count).toBe(1)
  })

  it('an optional branchId filter narrows the report to one branch', async () => {
    const report = await buildTreatmentIncomeReport(null, null, branchAId)
    expect(report.totalIncome).toBe(200000)
    expect(report.paymentCount).toBe(2)
  })

  it('resolves customerName for each payment row', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    expect(report.payments.every((p) => p.customerName === 'Income Patient')).toBe(true)
  })

  it('throws ReportValidationError for a backwards date range', async () => {
    await expect(buildTreatmentIncomeReport('2026-02-01', '2026-01-01', null)).rejects.toThrow(ReportValidationError)
  })

  it('throws ReportValidationError for a lone start/end param', async () => {
    await expect(buildTreatmentIncomeReport('2026-01-01', null, null)).rejects.toThrow(ReportValidationError)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/integration/treatmentIncomeReport.test.ts`
Expected: FAIL — `src/lib/reports/treatmentIncome.ts` doesn't exist yet.

- [ ] **Step 4: Implement `buildTreatmentIncomeReport`**

Create `src/lib/reports/treatmentIncome.ts`:

```typescript
import { getAdminFirestore } from '@/lib/firebase/admin'
import type { TreatmentPayment } from '@/lib/types/treatmentPlan'

// Same date-range validation shape as buildSalesReport, so the two report
// pages behave identically from the user's point of view.
export class ReportValidationError extends Error {}

function defaultRange(): { start: Date; end: Date } {
  const end = new Date()
  end.setUTCHours(23, 59, 59, 999)
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 30)
  start.setUTCHours(0, 0, 0, 0)
  return { start, end }
}

function parseRange(startParam: string | null, endParam: string | null): { start: Date; end: Date } | 'invalid-date' | 'invalid-order' | null {
  if (!startParam && !endParam) return defaultRange()
  if (!startParam || !endParam) return null
  const start = new Date(`${startParam}T00:00:00.000Z`)
  const end = new Date(`${endParam}T23:59:59.999Z`)
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 'invalid-date'
  if (end < start) return 'invalid-order'
  return { start, end }
}

export interface TreatmentIncomeReportRow {
  id: string
  customerId: string
  customerName: string
  amount: number
  method: TreatmentPayment['method']
  createdAt: string
}

export interface TreatmentIncomeReport {
  range: { start: string; end: string }
  totalIncome: number
  paymentCount: number
  byBranch: Array<{ branchId: string; branchName: string; amount: number; count: number }>
  payments: TreatmentIncomeReportRow[]
}

// treatmentPayments is org-wide, and reports.treatmentIncome.view's role
// list (super_admin, finance_admin, general_manager) holds no branch-locked
// role — unlike buildSalesReport, there is no isBranchLocked enforcement
// here. branchIdParam is a voluntary filter any viewer may apply, never a
// role-derived restriction.
export async function buildTreatmentIncomeReport(
  startParam: string | null,
  endParam: string | null,
  branchIdParam: string | null
): Promise<TreatmentIncomeReport> {
  const parsed = parseRange(startParam, endParam)
  if (parsed === null || parsed === 'invalid-date') {
    throw new ReportValidationError('startDate and endDate must be valid dates')
  }
  if (parsed === 'invalid-order') {
    throw new ReportValidationError('endDate must be on or after startDate')
  }
  const { start, end } = parsed

  const db = getAdminFirestore()
  let query: FirebaseFirestore.Query = db
    .collection('treatmentPayments')
    .where('createdAt', '>=', start)
    .where('createdAt', '<=', end)
  if (branchIdParam) {
    query = query.where('branchId', '==', branchIdParam)
  }
  const snap = await query.get()
  const payments = snap.docs.map((d) => ({ id: d.id, data: d.data() as TreatmentPayment }))

  const uniqueCustomerIds = Array.from(new Set(payments.map((p) => p.data.customerId)))
  const customerDocs = await Promise.all(uniqueCustomerIds.map((cid) => db.collection('customers').doc(cid).get()))
  const customerNames: Record<string, string> = {}
  uniqueCustomerIds.forEach((cid, i) => {
    customerNames[cid] = (customerDocs[i].data()?.name as string | undefined) ?? cid
  })

  const branchesSnap = await db.collection('branches').get()
  const branchNameById = new Map(branchesSnap.docs.map((d) => [d.id, d.data().name as string]))

  let totalIncome = 0
  const byBranch = new Map<string, { amount: number; count: number }>()
  const rows: TreatmentIncomeReportRow[] = payments
    .map(({ id, data }) => {
      totalIncome += data.amount
      const branchEntry = byBranch.get(data.branchId) ?? { amount: 0, count: 0 }
      branchEntry.amount += data.amount
      branchEntry.count += 1
      byBranch.set(data.branchId, branchEntry)
      return {
        id,
        customerId: data.customerId,
        customerName: customerNames[data.customerId] ?? data.customerId,
        amount: data.amount,
        method: data.method,
        createdAt: data.createdAt.toDate().toISOString(),
      }
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  const byBranchArray = Array.from(byBranch.entries()).map(([branchId, entry]) => ({
    branchId,
    branchName: branchNameById.get(branchId) ?? branchId,
    amount: entry.amount,
    count: entry.count,
  }))

  return {
    range: { start: start.toISOString(), end: end.toISOString() },
    totalIncome,
    paymentCount: payments.length,
    byBranch: byBranchArray,
    payments: rows,
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/treatmentIncomeReport.test.ts`
Expected: PASS in a live environment (see Global Constraints note on this sandbox).

- [ ] **Step 6: Typecheck and lint**

Run: `npx tsc --noEmit` and `npx eslint src/lib/reports/treatmentIncome.ts tests/setup/fixtures.ts`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add src/lib/reports/treatmentIncome.ts tests/setup/fixtures.ts tests/integration/treatmentIncomeReport.test.ts
git commit -m "feat(treatment-plans): Treatment Income report builder, independent of P&L"
```

---

### Task 12: Treatment Income report page + nav link

**Files:**
- Create: `src/app/(dashboard)/reports/treatment-income/page.tsx`
- Modify: `src/components/layout/Sidebar.tsx`
- Test: `tests/unit/treatmentIncomeReportWiring.test.ts`

**Interfaces:**
- Consumes: `buildTreatmentIncomeReport`/`ReportValidationError` (Task 11), `requireCapability`/`AuthError` (`@/lib/auth/server-guard`), `formatCurrency` (`@/lib/format`), `toCsv` (`@/lib/csv`), `DownloadCsvButton` (`@/components/reports/DownloadCsvButton`), `Alert`/`PageHeader`/`Button`/`Card` (`@/components/ui/*`), `DataTable*` (`@/components/ui/DataTable`), `NAV_GROUPS`/`NavLink` (`@/components/layout/Sidebar`).
- Produces: the report page; one new `NavLink` entry in the `COMMERCE` group.

- [ ] **Step 1: Write the failing content-assertion tests**

```typescript
// tests/unit/treatmentIncomeReportWiring.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NAV_GROUPS } from '@/components/layout/Sidebar'

describe('Treatment Income report page', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'reports', 'treatment-income', 'page.tsx'),
    'utf8'
  )

  it('is gated by reports.treatmentIncome.view', () => {
    expect(content).toContain("requireCapability('reports.treatmentIncome.view')")
  })

  it('offers CSV export via the shared DownloadCsvButton/toCsv pattern', () => {
    expect(content).toContain('DownloadCsvButton')
    expect(content).toContain('toCsv(')
  })

  it('is not wired into P&L anywhere — it reads from buildTreatmentIncomeReport only', () => {
    expect(content).toContain('buildTreatmentIncomeReport')
    expect(content).not.toContain('buildPnlReport')
  })
})

describe('Sidebar nav', () => {
  it('has a Treatment Income link in the COMMERCE group, gated by reports.treatmentIncome.view', () => {
    const commerce = NAV_GROUPS.find((g) => g.group === 'COMMERCE')!
    const link = commerce.links.find((l) => l.href === '/reports/treatment-income')
    expect(link).toBeDefined()
    expect(link!.capability).toBe('reports.treatmentIncome.view')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/treatmentIncomeReportWiring.test.ts`
Expected: FAIL — neither the page nor the nav link exists yet.

- [ ] **Step 3: Implement the report page**

Create `src/app/(dashboard)/reports/treatment-income/page.tsx`:

```tsx
import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { buildTreatmentIncomeReport, ReportValidationError } from '@/lib/reports/treatmentIncome'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { formatCurrency } from '@/lib/format'
import { toCsv } from '@/lib/csv'
import DownloadCsvButton from '@/components/reports/DownloadCsvButton'
import Alert from '@/components/ui/Alert'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function TreatmentIncomeReportPage({
  searchParams,
}: {
  searchParams: Promise<{ startDate?: string; endDate?: string; branchId?: string }>
}) {
  const { startDate: startParam, endDate: endParam, branchId: branchIdParam } = await searchParams

  try {
    await requireCapability('reports.treatmentIncome.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const branchesSnap = await getAdminFirestore().collection('branches').get()
  const branches = branchesSnap.docs
    .map((d) => ({ id: d.id, name: d.data().name as string }))
    .sort((a, b) => a.name.localeCompare(b.name))

  let report: Awaited<ReturnType<typeof buildTreatmentIncomeReport>> | null = null
  let rangeError: string | null = null
  try {
    report = await buildTreatmentIncomeReport(startParam ?? null, endParam ?? null, branchIdParam ?? null)
  } catch (err) {
    if (err instanceof ReportValidationError) {
      rangeError = err.message
    } else {
      throw err
    }
  }

  const startValue = report ? report.range.start.slice(0, 10) : startParam ?? ''
  const endValue = report ? report.range.end.slice(0, 10) : endParam ?? ''

  const csv = report
    ? toCsv(
        ['Date', 'Patient', 'Amount', 'Method'],
        report.payments.map((p) => [new Date(p.createdAt).toLocaleString(), p.customerName, p.amount.toFixed(2), p.method])
      )
    : ''

  return (
    <div className="mt-6 space-y-8">
      <PageHeader
        title="Treatment income"
        filters={
          <form method="GET" className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="treatment-income-start-date" className="block text-sm font-medium text-ink">
                Start date
              </label>
              <input
                id="treatment-income-start-date"
                type="date"
                name="startDate"
                defaultValue={startValue}
                className="rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              />
            </div>
            <div>
              <label htmlFor="treatment-income-end-date" className="block text-sm font-medium text-ink">
                End date
              </label>
              <input
                id="treatment-income-end-date"
                type="date"
                name="endDate"
                defaultValue={endValue}
                className="rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              />
            </div>
            <div>
              <label htmlFor="treatment-income-branch" className="block text-sm font-medium text-ink">
                Branch
              </label>
              <select
                id="treatment-income-branch"
                name="branchId"
                defaultValue={branchIdParam ?? ''}
                className="min-h-11 rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">View</Button>
          </form>
        }
      />

      {rangeError && (
        <Alert tone="error" inline>
          {rangeError}
        </Alert>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Card padding="compact" className="bg-surface">
              <div className="text-xs text-slate">Total income</div>
              <div className="font-mono text-lg font-semibold text-ink">{formatCurrency(report.totalIncome)}</div>
            </Card>
            <Card padding="compact" className="bg-surface">
              <div className="text-xs text-slate">Payments</div>
              <div className="font-mono text-lg font-semibold text-ink">{report.paymentCount}</div>
            </Card>
          </div>

          <DownloadCsvButton filename="treatment-income-report.csv" csv={csv} />

          <section>
            <h2 className="text-lg font-medium text-ink mb-2">By branch</h2>
            {report.byBranch.length === 0 ? (
              <p className="text-sm text-slate">No treatment payments in this range.</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
                <DataTable>
                  <DataTableHead>
                    <DataTableHeadCell>Branch</DataTableHeadCell>
                    <DataTableHeadCell align="right">Amount</DataTableHeadCell>
                    <DataTableHeadCell align="right">Count</DataTableHeadCell>
                  </DataTableHead>
                  <DataTableBody>
                    {report.byBranch.map((row) => (
                      <DataTableRow key={row.branchId}>
                        <DataTableCell>{row.branchName}</DataTableCell>
                        <DataTableCell align="right" className="font-mono">
                          {formatCurrency(row.amount)}
                        </DataTableCell>
                        <DataTableCell align="right" className="font-mono">
                          {row.count}
                        </DataTableCell>
                      </DataTableRow>
                    ))}
                  </DataTableBody>
                </DataTable>
              </div>
            )}
          </section>

          <section>
            <h2 className="text-lg font-medium text-ink mb-2">Payments</h2>
            {report.payments.length === 0 ? (
              <p className="text-sm text-slate">No treatment payments in this range.</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
                <DataTable>
                  <DataTableHead>
                    <DataTableHeadCell>Date</DataTableHeadCell>
                    <DataTableHeadCell>Patient</DataTableHeadCell>
                    <DataTableHeadCell align="right">Amount</DataTableHeadCell>
                    <DataTableHeadCell>Method</DataTableHeadCell>
                  </DataTableHead>
                  <DataTableBody>
                    {report.payments.map((row) => (
                      <DataTableRow key={row.id}>
                        <DataTableCell>{new Date(row.createdAt).toLocaleString()}</DataTableCell>
                        <DataTableCell>{row.customerName}</DataTableCell>
                        <DataTableCell align="right" className="font-mono">
                          {formatCurrency(row.amount)}
                        </DataTableCell>
                        <DataTableCell>{row.method}</DataTableCell>
                      </DataTableRow>
                    ))}
                  </DataTableBody>
                </DataTable>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Add the Sidebar nav link**

In `src/components/layout/Sidebar.tsx`, add `Banknote` to the `lucide-react` import list (after `ChartLine`), and add a new entry to the `COMMERCE` group's `links` array, right after `{ href: '/reports/inventory', label: 'Stock Report', capability: 'reports.inventory.view', icon: ChartLine },`:

```typescript
      { href: '/reports/treatment-income', label: 'Treatment Income', capability: 'reports.treatmentIncome.view', icon: Banknote },
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/unit/treatmentIncomeReportWiring.test.ts`
Expected: PASS

- [ ] **Step 6: Typecheck, lint, and full build**

Run: `npx tsc --noEmit`, `npx eslint src/app/(dashboard)/reports/treatment-income/page.tsx src/components/layout/Sidebar.tsx`, and `npm run build`
Expected: all clean — `npm run build` in particular confirms the new dynamic route compiles and every new import resolves.

- [ ] **Step 7: Run the full unit test suite**

Run: `npx vitest run tests/unit`
Expected: all passing, including the Sidebar's own pre-existing capability-gating regression tests (confirming the new link didn't break the existing nav tests).

- [ ] **Step 8: Commit**

```bash
git add "src/app/(dashboard)/reports/treatment-income/page.tsx" src/components/layout/Sidebar.tsx tests/unit/treatmentIncomeReportWiring.test.ts
git commit -m "feat(treatment-plans): Treatment Income report page + nav link"
```

---

### Task 13: Documentation

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing — this is a documentation-only task, per this project's own standing rule that every phase's work gets recorded in `CLAUDE.md` before being considered done (see the file's own "Process note" about drift when this step is skipped).

- [ ] **Step 1: Add a phase-completion paragraph**

Append a new paragraph to `CLAUDE.md`'s phase history (after the Phase 48 paragraph, before the "## Separately tracked, from Maxim directly" section), summarizing: the new `treatmentPlans`/`treatmentPayments` collections and their standalone module; the four new capabilities and exact role lists; the cumulative-percentage/4-6-8-week installment model and that it is purely informational; the new Treatment Income report and that it is deliberately not merged into P&L; and the test/build gates this phase passed (fill in the real `tsc`/`eslint`/`vitest` counts once Tasks 1–12 have actually run in a live environment — this sandbox cannot produce a real passing count, so do not write a fabricated number here).

- [ ] **Step 2: Update the "Current status" line if one exists summarizing the latest shipped phase**

Confirm whether `CLAUDE.md`'s "Current status" paragraph names the most recently completed phase by number; if so, update it to reference this phase once it has actually shipped and been verified, following this project's existing convention exactly as shown by how Phase 47/48 updated that same line.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs(treatment-plans): record phase completion in CLAUDE.md"
```

---

## Post-implementation notes for whoever executes this plan

- Every integration test in Tasks 5, 6, 7, and 11 requires the Firestore emulator. This planning environment could not start it (the same Java/Netty loopback-connection restriction this project has hit on every recent phase) — confirm all integration tests actually pass in a real environment before considering this phase done, the same verification gap Phases 44/47/48 each recorded honestly rather than papering over.
- Live verification against real `erp-lfd` data (creating a real plan, recording a real payment, confirming the installment badges and the Treatment Income report) is a manual step for Maxim, the same as every other phase's live-data verification in this project.
- Firestore rules changes are inert until `firebase deploy --only firestore:rules` is run against the real project — committing `firestore.rules` alone does not close this off in production, the same caveat Phase 43's H-5 fix recorded.
