import { describe, it, expect, beforeAll } from 'vitest'
import { resetEmulator, seedBranch, seedCustomer, seedStaff, seedTreatmentPlan, seedTreatmentPayment } from '../setup/fixtures'
import { getTreatmentPaymentDetail } from '@/lib/clinical/getTreatmentPaymentDetail'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'

describe('getTreatmentPaymentDetail — snapshot path (payments written by the current route)', () => {
  let branchId: string
  let customerId: string
  let planId: string
  let cashierUid: string
  let paymentId: string

  let doctorViewer: SessionUser

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Payment Snapshot Branch')).id
    customerId = (await seedCustomer({ name: 'Snapshot Patient', phone: '555-0601' })).id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'tpd-snap-cashier@test.local' })
    cashierUid = cashier.uid
    planId = (await seedTreatmentPlan({ customerId, branchId, totalCost: 200000 })).id
    doctorViewer = { uid: 'tpd-snap-doc', email: 'doc@test.local', role: 'doctor', branchId, effectiveCapabilities: null }

    // Seed WITH the snapshot fields, deliberately set to values that
    // DIFFER from what the plan's current live state would produce (the
    // plan here still has totalCost=200000 and amountPaid=0 — a real
    // payment would also update the plan, but this fixture only writes
    // the payment doc, so the plan is left exactly as created). This
    // directly proves getTreatmentPaymentDetail prefers the snapshot over
    // any live recompute, which is the whole point of the fix: a reprinted
    // receipt must show what was true AT THE TIME, not the plan's current
    // state.
    paymentId = (
      await seedTreatmentPayment({
        planId,
        customerId,
        branchId,
        amount: 50000,
        method: 'cash',
        recordedBy: cashierUid,
        receiptNumber: 7,
        totalCostAtPayment: 150000, // different from the plan's current 200000
        amountPaidBeforeThisPayment: 0,
        amountPaidAfterThisPayment: 50000,
      })
    ).id
  })

  it('uses the snapshotted totalCost/amountPaid, not the plan\'s current live state', async () => {
    const detail = await getTreatmentPaymentDetail(paymentId, doctorViewer)
    expect(detail!.totalCost).toBe(150000) // snapshot, not the plan's live 200000
    expect(detail!.amountPaidThroughThisPayment).toBe(50000)
    expect(detail!.balanceRemainingAfterThisPayment).toBe(100000) // 150000 - 50000, using the snapshot
  })

  it('computes installmentsNewlyMet from the snapshotted before/after amounts', async () => {
    const detail = await getTreatmentPaymentDetail(paymentId, doctorViewer)
    // Against the snapshotted totalCost of 150000: 50000/150000 ≈ 33%,
    // below the 50% threshold for installment 1 — none newly met.
    expect(detail!.installmentsNewlyMet).toEqual([])
  })

  it('a single payment that covers 100% of totalCost in one shot newly meets all three installments', async () => {
    const fullPaymentId = (
      await seedTreatmentPayment({
        planId,
        customerId,
        branchId,
        amount: 90000,
        method: 'cash',
        recordedBy: cashierUid,
        receiptNumber: 8,
        totalCostAtPayment: 90000,
        amountPaidBeforeThisPayment: 0,
        amountPaidAfterThisPayment: 90000,
      })
    ).id
    const detail = await getTreatmentPaymentDetail(fullPaymentId, doctorViewer)
    expect(detail!.installmentsNewlyMet).toEqual([1, 2, 3])
    expect(detail!.balanceRemainingAfterThisPayment).toBe(0)
  })
})

describe('getTreatmentPaymentDetail — legacy fallback path (payments without the snapshot fields)', () => {
  let branchId: string
  let customerId: string
  let planId: string
  let cashierUid: string
  let firstPaymentId: string
  let secondPaymentId: string

  let doctorViewer: SessionUser
  let branchManagerViewer: SessionUser

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Payment Legacy Branch')).id
    customerId = (await seedCustomer({ name: 'Legacy Patient', phone: '555-0600' })).id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'tpd-cashier@test.local' })
    cashierUid = cashier.uid
    planId = (await seedTreatmentPlan({ customerId, branchId, totalCost: 200000 })).id

    // Neither payment below gets the snapshot fields — exercising the
    // fallback path, which recomputes from the plan's current totalCost
    // (200000, unedited here) and the cumulative sum of the plan's other
    // payments ordered by createdAt.
    firstPaymentId = (
      await seedTreatmentPayment({ planId, customerId, branchId, amount: 100000, method: 'cash', recordedBy: cashierUid, receiptNumber: 1 })
    ).id
    secondPaymentId = (
      await seedTreatmentPayment({
        planId,
        customerId,
        branchId,
        amount: 100000,
        method: 'mtn_momo',
        recordedBy: cashierUid,
        receiptNumber: 2,
        createdAt: new Date(Date.now() + 1000), // strictly after the first, for deterministic ordering
      })
    ).id

    doctorViewer = { uid: 'tpd-doc', email: 'doc@test.local', role: 'doctor', branchId, effectiveCapabilities: null }
    branchManagerViewer = { uid: 'tpd-bm', email: 'bm@test.local', role: 'branch_manager', branchId, effectiveCapabilities: null }
  })

  it('computes amountPaidThroughThisPayment as the cumulative total up to and including this payment, not all payments', async () => {
    const firstDetail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    expect(firstDetail!.amountPaidThroughThisPayment).toBe(100000)
    expect(firstDetail!.balanceRemainingAfterThisPayment).toBe(100000)

    const secondDetail = await getTreatmentPaymentDetail(secondPaymentId, doctorViewer)
    expect(secondDetail!.amountPaidThroughThisPayment).toBe(200000)
    expect(secondDetail!.balanceRemainingAfterThisPayment).toBe(0)
  })

  it('reports which installments became newly met by each specific payment', async () => {
    const firstDetail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    expect(firstDetail!.installmentsNewlyMet).toEqual([1])

    const secondDetail = await getTreatmentPaymentDetail(secondPaymentId, doctorViewer)
    expect(secondDetail!.installmentsNewlyMet).toEqual([2, 3])
  })

  it('resolves customer, branch, and recordedBy names, and carries the receipt number through', async () => {
    const detail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    expect(detail!.customerName).toBe('Legacy Patient')
    expect(detail!.branchName).toBe('Payment Legacy Branch')
    expect(detail!.recordedByName).toBe('Test cashier')
    expect(detail!.receiptNumber).toBe(1)
    expect(detail!.method).toBe('cash')
  })

  it('a payment missing receiptNumber entirely resolves to null, not a crash', async () => {
    const legacyPaymentId = (
      await seedTreatmentPayment({ planId, customerId, branchId, amount: 5000, method: 'cash', recordedBy: cashierUid, receiptNumber: null })
    ).id
    const detail = await getTreatmentPaymentDetail(legacyPaymentId, doctorViewer)
    expect(detail!.receiptNumber).toBeNull()
  })

  it('returns null for a payment id that does not exist', async () => {
    const detail = await getTreatmentPaymentDetail('does-not-exist', doctorViewer)
    expect(detail).toBeNull()
  })

  it('returns null when the payment\'s own plan no longer exists', async () => {
    const orphanedPlanId = (await seedTreatmentPlan({ customerId, branchId, totalCost: 10000 })).id
    const orphanedPaymentId = (
      await seedTreatmentPayment({ planId: orphanedPlanId, customerId, branchId, amount: 1000, method: 'cash', recordedBy: cashierUid })
    ).id
    await getAdminFirestore().collection('treatmentPlans').doc(orphanedPlanId).delete()

    const detail = await getTreatmentPaymentDetail(orphanedPaymentId, doctorViewer)
    expect(detail).toBeNull()
  })

  it('rejects a viewer without clinical.treatmentPlan.view (branch_manager) with an AuthError', async () => {
    await expect(getTreatmentPaymentDetail(firstPaymentId, branchManagerViewer)).rejects.toThrow(AuthError)
  })

  it('writes exactly one new treatment_payment_view audit entry per view, with paymentId/planId detail', async () => {
    const before = await getAdminFirestore().collection('auditLogs').where('action', '==', 'treatment_payment_view').get()
    await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    const after = await getAdminFirestore().collection('auditLogs').where('action', '==', 'treatment_payment_view').get()
    expect(after.size).toBe(before.size + 1)
    const newest = after.docs.find((d) => !before.docs.some((b) => b.id === d.id))!
    expect(newest.data().details).toEqual({ paymentId: firstPaymentId, planId })
    expect(newest.data().targetUid).toBe(customerId)
  })
})
