import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, requireAnyCapability, AuthError } from '@/lib/auth/server-guard'
import { hasEffectiveCapability, isBranchLocked } from '@/lib/auth/permissions'
import { writeAuditLog } from '@/lib/audit/log'
import { getPatientTreatments } from '@/lib/clinical/getPatientTreatments'
import { isNonEmptyString, isBoundedString, MAX_STRING, MAX_TEXT } from '@/lib/validation'

export async function GET(request: Request) {
  try {
    const user = await requireCapability('clinical.record.view')
    const { searchParams } = new URL(request.url)
    const customerId = searchParams.get('customerId')
    if (!isBoundedString(customerId)) {
      return NextResponse.json({ error: 'customerId is required and must be at most 500 characters' }, { status: 400 })
    }
    const rows = await getPatientTreatments(customerId, user)
    return NextResponse.json(rows)
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAnyCapability(['clinical.record.create', 'clinical.record.createOnBehalf'])
    // Direct authoring (a real doctor, or super_admin) keeps today's exact
    // behavior below (doctorUid defaults to the actor). Anyone holding ONLY
    // the on-behalf capability (e.g. cashier, or any role a super_admin
    // later grants it to) must name a real doctor instead — see the
    // doctorUid resolution after validation, below.
    const canAuthorDirectly = hasEffectiveCapability(user, 'clinical.record.create')
    const body = await request.json()

    if (!isBoundedString(body.customerId)) {
      return NextResponse.json({ error: 'customerId is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isBoundedString(body.date)) {
      return NextResponse.json({ error: 'date is required and must be at most 500 characters' }, { status: 400 })
    }
    const parsedDate = new Date(body.date)
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'date is not a valid date' }, { status: 400 })
    }
    if (!isBoundedString(body.diagnosis, MAX_TEXT)) {
      return NextResponse.json({ error: 'diagnosis is required and must be at most 5000 characters' }, { status: 400 })
    }
    if ('notes' in body && body.notes !== null && (typeof body.notes !== 'string' || body.notes.trim().length > MAX_TEXT)) {
      return NextResponse.json({ error: 'notes must be a string of at most 5000 characters, or null' }, { status: 400 })
    }
    if ('prescription' in body && body.prescription !== null && (typeof body.prescription !== 'string' || body.prescription.trim().length > MAX_TEXT)) {
      return NextResponse.json({ error: 'prescription must be a string of at most 5000 characters, or null' }, { status: 400 })
    }

    const db = getAdminFirestore()
    const customerId = body.customerId.trim()
    const customerSnap = await db.collection('customers').doc(customerId).get()
    if (!customerSnap.exists) {
      return NextResponse.json({ error: 'customerId does not reference an existing customer' }, { status: 400 })
    }

    // On-behalf path only: the actor cannot self-attribute (that's exactly
    // what clinical.record.create is for), so a real doctor must be named
    // explicitly and validated — never trusted from the client beyond the
    // uid itself. Branch-matched when the actor is branch-locked (cashier)
    // since the doctor dictating to them is physically on-site.
    let doctorUid = user.uid
    if (!canAuthorDirectly) {
      if (!isBoundedString(body.doctorUid)) {
        return NextResponse.json({ error: 'doctorUid is required and must be at most 500 characters' }, { status: 400 })
      }
      const requestedDoctorUid = body.doctorUid.trim()
      const doctorSnap = await db.collection('staff').doc(requestedDoctorUid).get()
      if (!doctorSnap.exists || doctorSnap.data()?.role !== 'doctor') {
        return NextResponse.json({ error: 'doctorUid does not reference an existing doctor' }, { status: 400 })
      }
      if (isBranchLocked(user.role) && doctorSnap.data()?.branchId !== user.branchId) {
        return NextResponse.json({ error: 'doctorUid must belong to your own branch' }, { status: 400 })
      }
      doctorUid = requestedDoctorUid
    }

    let linkedSaleId: string | null = null
    if ('linkedSaleId' in body && body.linkedSaleId !== undefined && body.linkedSaleId !== null && body.linkedSaleId !== '') {
      if (!isNonEmptyString(body.linkedSaleId) || body.linkedSaleId.trim().length > MAX_STRING) {
        return NextResponse.json({ error: 'linkedSaleId must be a non-empty string of at most 500 characters' }, { status: 400 })
      }
      const requestedSaleId = body.linkedSaleId.trim()
      const saleSnap = await db.collection('sales').doc(requestedSaleId).get()
      if (!saleSnap.exists) {
        return NextResponse.json({ error: 'linkedSaleId does not reference an existing sale' }, { status: 400 })
      }
      if (saleSnap.data()?.customerId !== customerId) {
        return NextResponse.json({ error: 'linkedSaleId does not belong to this customer' }, { status: 400 })
      }
      linkedSaleId = requestedSaleId
    }

    const treatmentData = {
      customerId,
      doctorUid,
      branchId: user.branchId,
      date: parsedDate,
      diagnosis: body.diagnosis.trim(),
      notes: isNonEmptyString(body.notes) ? body.notes.trim() : null,
      prescription: isNonEmptyString(body.prescription) ? body.prescription.trim() : null,
      linkedSaleId,
      createdAt: new Date(),
      updatedAt: new Date(),
      recordedBy: user.uid,
    }
    const docRef = await db.collection('treatments').add(treatmentData)

    await writeAuditLog({
      action: 'clinical_record_create',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: customerId,
      branchId: user.branchId,
      details: canAuthorDirectly ? null : { recordedBy: user.uid, doctorUid },
    })

    return NextResponse.json({ id: docRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
