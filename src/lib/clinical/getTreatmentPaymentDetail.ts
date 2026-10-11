import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { getTreatmentPlanStatus } from './treatmentPlanStatus'
import type { TreatmentPlan, TreatmentPayment } from '@/lib/types/treatmentPlan'

export interface TreatmentPaymentDetail {
  id: string
  receiptNumber: number | null
  planId: string
  customerId: string
  customerName: string
  branchId: string
  branchName: string
  amount: number
  method: TreatmentPayment['method']
  reference: string | null
  recordedByName: string
  createdAt: string
  // totalCost, amountPaidThroughThisPayment, and balanceRemainingAfterThisPayment
  // are all AS OF THIS PAYMENT, immutably — never the plan's current live
  // state. Preferentially read from this payment doc's own snapshot fields
  // (totalCostAtPayment/amountPaidBeforeThisPayment/amountPaidAfterThisPayment,
  // written inside the same transaction that created the payment); only
  // recomputed from the plan's current totalCost and its other payments for
  // a payment recorded before those snapshot fields existed.
  totalCost: number
  amountPaidThroughThisPayment: number
  balanceRemainingAfterThisPayment: number
  // Installment indices (1/2/3) that became newly met strictly because of
  // this payment (cumulative-before < target <= cumulative-after) — empty
  // when this payment didn't cross any threshold on its own.
  installmentsNewlyMet: (1 | 2 | 3)[]
}

function installmentsCrossedBy(totalCost: number, amountPaidBefore: number, amountPaidAfter: number): (1 | 2 | 3)[] {
  const { installments: before } = getTreatmentPlanStatus({ totalCost, amountPaid: amountPaidBefore, firstPaymentAt: null })
  const { installments: after } = getTreatmentPlanStatus({ totalCost, amountPaid: amountPaidAfter, firstPaymentAt: null })
  return after.filter((a, i) => a.met && !before[i].met).map((a) => a.index)
}

// Org-wide, same reasoning as getTreatmentPlans — a receipt belongs to the
// patient's full billing history, not any one branch, and the only
// branch-locked role in clinical.treatmentPlan.view's list (cashier) still
// needs to be able to reprint a receipt for a payment taken at any branch
// this patient has ever been billed at.
export async function getTreatmentPaymentDetail(
  paymentId: string,
  viewer: SessionUser
): Promise<TreatmentPaymentDetail | null> {
  if (!hasEffectiveCapability(viewer, 'clinical.treatmentPlan.view')) {
    throw new AuthError('Forbidden', 403)
  }

  const db = getAdminFirestore()
  const paymentSnap = await db.collection('treatmentPayments').doc(paymentId).get()
  if (!paymentSnap.exists) return null
  const payment = paymentSnap.data() as TreatmentPayment

  const hasSnapshot =
    typeof payment.totalCostAtPayment === 'number' &&
    typeof payment.amountPaidBeforeThisPayment === 'number' &&
    typeof payment.amountPaidAfterThisPayment === 'number'

  const [planSnap, customerDoc, branchDoc, recordedByDoc, planPaymentsSnap] = await Promise.all([
    db.collection('treatmentPlans').doc(payment.planId).get(),
    db.collection('customers').doc(payment.customerId).get(),
    db.collection('branches').doc(payment.branchId).get(),
    db.collection('staff').doc(payment.recordedBy).get(),
    // Only needed for the legacy (no-snapshot) fallback path below — still
    // fetched unconditionally alongside the other reads rather than adding
    // a second network round-trip for the rare pre-snapshot payment case.
    hasSnapshot
      ? Promise.resolve(null)
      : db.collection('treatmentPayments').where('planId', '==', payment.planId).get(),
  ])
  if (!planSnap.exists) return null
  const plan = planSnap.data() as TreatmentPlan

  let totalCost: number
  let amountPaidBefore: number
  let amountPaidAfter: number

  if (hasSnapshot) {
    totalCost = payment.totalCostAtPayment!
    amountPaidBefore = payment.amountPaidBeforeThisPayment!
    amountPaidAfter = payment.amountPaidAfterThisPayment!
  } else {
    // Legacy fallback: this payment predates the snapshot fields. Best
    // effort only — reconstructs from the plan's CURRENT totalCost (which
    // may have since been edited) and the cumulative sum of the plan's
    // other payments ordered by createdAt, the same approach this
    // function originally used before snapshotting was added.
    totalCost = plan.totalCost
    const orderedPayments = planPaymentsSnap!.docs
      .map((d) => ({ id: d.id, data: d.data() as TreatmentPayment }))
      .sort((a, b) => a.data.createdAt.toMillis() - b.data.createdAt.toMillis())
    const thisIndex = orderedPayments.findIndex((p) => p.id === paymentId)
    amountPaidBefore = orderedPayments.slice(0, thisIndex).reduce((sum, p) => sum + p.data.amount, 0)
    amountPaidAfter = amountPaidBefore + payment.amount
  }

  await writeAuditLog({
    action: 'treatment_payment_view',
    actorUid: viewer.uid,
    actorEmail: viewer.email,
    targetUid: payment.customerId,
    branchId: null,
    details: { paymentId, planId: payment.planId },
  })

  return {
    id: paymentId,
    receiptNumber: payment.receiptNumber ?? null,
    planId: payment.planId,
    customerId: payment.customerId,
    customerName: (customerDoc.data()?.name as string | undefined) ?? payment.customerId,
    branchId: payment.branchId,
    branchName: (branchDoc.data()?.name as string | undefined) ?? payment.branchId,
    amount: payment.amount,
    method: payment.method,
    reference: payment.reference,
    recordedByName: (recordedByDoc.data()?.name as string | undefined) ?? payment.recordedBy,
    createdAt: payment.createdAt.toDate().toISOString(),
    totalCost,
    amountPaidThroughThisPayment: amountPaidAfter,
    balanceRemainingAfterThisPayment: Math.max(0, totalCost - amountPaidAfter),
    installmentsNewlyMet: installmentsCrossedBy(totalCost, amountPaidBefore, amountPaidAfter),
  }
}
