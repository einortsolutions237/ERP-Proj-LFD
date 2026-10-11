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
    // Own sequential counter, separate from the sales receipt counter
    // (Phase 48) — a treatment-plan installment is not a sale, so it gets
    // its own independent sequence rather than sharing one.
    const counterRef = db.collection('counters').doc('treatmentPaymentReceiptNumber')
    let planCustomerId = ''
    let receiptNumber = 0

    try {
      await db.runTransaction(async (tx) => {
        // Reads before any write, per this project's standing transaction
        // rule. The counter read is last, same ordering api/sales/route.ts
        // already uses for its own receipt counter.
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

        const counterSnap = await tx.get(counterRef)
        const currentReceiptNumber = counterSnap.data()?.current
        receiptNumber =
          (typeof currentReceiptNumber === 'number' && Number.isFinite(currentReceiptNumber) ? currentReceiptNumber : 0) + 1

        tx.set(paymentRef, {
          planId,
          customerId: plan.customerId,
          branchId: user.branchId,
          amount: body.amount,
          method: body.method,
          reference,
          recordedBy: user.uid,
          createdAt: now,
          receiptNumber,
          // Snapshotted from values already computed above — zero extra
          // reads. A reprinted receipt must show what was true at the time
          // of THIS payment, immutably, even if totalCost is edited or
          // more payments are recorded afterward.
          totalCostAtPayment: plan.totalCost,
          amountPaidBeforeThisPayment: plan.amountPaid,
          amountPaidAfterThisPayment: newAmountPaid,
        })

        tx.set(counterRef, { current: receiptNumber }, { merge: true })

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

    return NextResponse.json({ id: paymentRef.id, receiptNumber }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
