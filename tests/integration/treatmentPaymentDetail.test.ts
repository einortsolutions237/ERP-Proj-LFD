import { describe, it, expect, beforeAll } from 'vitest'
import { resetEmulator, seedBranch, seedCustomer, seedStaff, seedTreatmentPlan, seedTreatmentPayment } from '../setup/fixtures'
import { getTreatmentPaymentDetail } from '@/lib/clinical/getTreatmentPaymentDetail'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'

describe('getTreatmentPaymentDetail', () => {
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
    branchId = (await seedBranch('Payment Detail Branch')).id
    customerId = (await seedCustomer({ name: 'Detail Patient', phone: '555-0600' })).id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'tpd-cashier@test.local' })
    cashierUid = cashier.uid
    planId = (await seedTreatmentPlan({ customerId, branchId, totalCost: 200000 })).id

    // 100,000 then another 100,000 — the second payment exactly completes
    // installment 1 (50%) and installment 2 (85%) is not yet met at 100%
    // cumulative... actually at 200,000 cumulative (100%), all three
    // thresholds (50/85/100%) are met by the second payment, none by the
    // first (100,000 / 200,000 = 50% exactly meets installment 1 too).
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

  it('computes amountPaidThroughThisPayment as the cumulative total up to and including this payment, not the plan\'s current total', async () => {
    const firstDetail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    expect(firstDetail!.amountPaidThroughThisPayment).toBe(100000)
    expect(firstDetail!.balanceRemainingAfterThisPayment).toBe(100000)

    const secondDetail = await getTreatmentPaymentDetail(secondPaymentId, doctorViewer)
    expect(secondDetail!.amountPaidThroughThisPayment).toBe(200000)
    expect(secondDetail!.balanceRemainingAfterThisPayment).toBe(0)
  })

  it('reports which installments became newly met by each specific payment', async () => {
    const firstDetail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    // 100,000 / 200,000 = exactly 50% — meets installment 1 only.
    expect(firstDetail!.installmentsNewlyMet).toEqual([1])

    const secondDetail = await getTreatmentPaymentDetail(secondPaymentId, doctorViewer)
    // Cumulative goes from 50% to 100% — installments 2 (85%) and 3 (100%)
    // both newly met by this payment; installment 1 was already met before it.
    expect(secondDetail!.installmentsNewlyMet).toEqual([2, 3])
  })

  it('resolves customer, branch, and recordedBy names, and carries the receipt number through', async () => {
    const detail = await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    expect(detail!.customerName).toBe('Detail Patient')
    expect(detail!.branchName).toBe('Payment Detail Branch')
    expect(detail!.recordedByName).toBe('Test cashier')
    expect(detail!.receiptNumber).toBe(1)
    expect(detail!.method).toBe('cash')
  })

  it('a payment missing receiptNumber (pre-feature data) resolves to null, not a crash', async () => {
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

  it('rejects a viewer without clinical.treatmentPlan.view (branch_manager) with an AuthError', async () => {
    await expect(getTreatmentPaymentDetail(firstPaymentId, branchManagerViewer)).rejects.toThrow(AuthError)
  })

  it('writes a treatment_payment_view audit entry on a successful view', async () => {
    await getTreatmentPaymentDetail(firstPaymentId, doctorViewer)
    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'treatment_payment_view')
      .where('targetUid', '==', customerId)
      .get()
    expect(auditSnap.empty).toBe(false)
  })
})
