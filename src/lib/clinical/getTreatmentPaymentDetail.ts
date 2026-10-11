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
  totalCost: number
  // Both computed as of THIS payment (by creation order among the plan's
  // payments), not the plan's live/current amountPaid — a reprinted
  // receipt for an old payment must still read correctly even if later
  // payments (or a totalCost edit) have since changed the plan's current
  // state. totalCost itself is NOT snapshotted (it's editable with its own
  // audit trail, same as the live plan view), so a cost edit after this
  // payment was recorded does change what a reprint shows for totalCost/
  // balanceRemaining — consistent with this project's existing choice to
  // never snapshot totalCost anywhere.
  amountPaidThroughThisPayment: number
  balanceRemainingAfterThisPayment: number
  // Installment indices (1/2/3) that became newly met strictly because of
  // this payment (cumulative-before < target <= cumulative-after) — empty
  // when this payment didn't cross any threshold on its own.
  installmentsNewlyMet: (1 | 2 | 3)[]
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

  const [planSnap, customerDoc, branchDoc, recordedByDoc, planPaymentsSnap] = await Promise.all([
    db.collection('treatmentPlans').doc(payment.planId).get(),
    db.collection('customers').doc(payment.customerId).get(),
    db.collection('branches').doc(payment.branchId).get(),
    db.collection('staff').doc(payment.recordedBy).get(),
    db.collection('treatmentPayments').where('planId', '==', payment.planId).get(),
  ])
  if (!planSnap.exists) return null
  const plan = planSnap.data() as TreatmentPlan

  // Cumulative amount paid through (and including) this payment, by
  // creation order among the plan's payments — not the plan's current
  // amountPaid, which may include payments recorded after this one.
  const orderedPayments = planPaymentsSnap.docs
    .map((d) => ({ id: d.id, data: d.data() as TreatmentPayment }))
    .sort((a, b) => a.data.createdAt.toMillis() - b.data.createdAt.toMillis())
  const thisIndex = orderedPayments.findIndex((p) => p.id === paymentId)
  const amountPaidBefore = orderedPayments.slice(0, thisIndex).reduce((sum, p) => sum + p.data.amount, 0)
  const amountPaidThroughThisPayment = amountPaidBefore + payment.amount

  const { installments: installmentsBefore } = getTreatmentPlanStatus({
    totalCost: plan.totalCost,
    amountPaid: amountPaidBefore,
    firstPaymentAt: null, // overdue/dueDate are irrelevant here — only `met` is compared
  })
  const { installments: installmentsAfter } = getTreatmentPlanStatus({
    totalCost: plan.totalCost,
    amountPaid: amountPaidThroughThisPayment,
    firstPaymentAt: null,
  })
  const installmentsNewlyMet = installmentsAfter
    .filter((after, i) => after.met && !installmentsBefore[i].met)
    .map((after) => after.index)

  await writeAuditLog({
    action: 'treatment_payment_view',
    actorUid: viewer.uid,
    actorEmail: viewer.email,
    targetUid: payment.customerId,
    branchId: null,
    details: null,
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
    totalCost: plan.totalCost,
    amountPaidThroughThisPayment,
    balanceRemainingAfterThisPayment: Math.max(0, plan.totalCost - amountPaidThroughThisPayment),
    installmentsNewlyMet,
  }
}
