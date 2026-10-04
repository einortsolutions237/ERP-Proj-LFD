import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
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

  await writeAuditLog({
    action: 'treatment_plan_view',
    actorUid: viewer.uid,
    actorEmail: viewer.email,
    targetUid: customerId,
    branchId: null,
    details: null,
  })

  return rows
}
