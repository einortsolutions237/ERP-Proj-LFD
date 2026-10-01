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
