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
