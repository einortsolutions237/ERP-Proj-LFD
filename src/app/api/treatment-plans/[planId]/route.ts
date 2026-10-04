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
    let planCustomerId = ''
    let planBranchId = ''
    let previousTotalCost = 0

    try {
      await db.runTransaction(async (tx) => {
        // Read before any write, per this project's standing transaction rule —
        // the status check below must see the in-transaction value, or a
        // concurrent payment completing the plan could slip in between.
        const planSnap = await tx.get(planRef)
        if (!planSnap.exists) {
          throw new AuthError('Treatment plan not found', 404)
        }
        const plan = planSnap.data() as TreatmentPlan
        // A completed plan is read-only history — editing its cost after the
        // fact could un-complete it in a way nothing in the UI expects.
        if (plan.status !== 'active') {
          throw new AuthError('Cannot edit the cost of a completed treatment plan', 409)
        }
        planCustomerId = plan.customerId
        planBranchId = plan.branchId
        previousTotalCost = plan.totalCost

        tx.update(planRef, {
          totalCost: body.totalCost,
          // Same invariant the payment route enforces: a plan is completed
          // the instant amountPaid >= totalCost, including when the cost is
          // lowered to (or below) what has already been paid.
          status: plan.amountPaid >= body.totalCost ? 'completed' : 'active',
          updatedAt: new Date(),
        })
      })
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    await writeAuditLog({
      action: 'treatment_plan_cost_change',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: planCustomerId,
      branchId: planBranchId,
      details: { planId, from: previousTotalCost, to: body.totalCost },
    })

    return NextResponse.json({ id: planId })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
