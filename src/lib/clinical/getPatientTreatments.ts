import { getAdminFirestore } from '@/lib/firebase/admin'
import { writeAuditLog } from '@/lib/audit/log'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { AuthError, type SessionUser } from '@/lib/auth/server-guard'
import type { Treatment } from '@/lib/types/treatment'

export interface TreatmentRow {
  id: string
  doctorUid: string
  doctorName: string
  date: string
  diagnosis: string
  notes: string | null
  prescription: string | null
  linkedSaleId: string | null
  // Set only when this record was entered on the doctor's behalf (Phase 53,
  // clinical.record.createOnBehalf) — null for a doctor's own direct entry,
  // and for any treatment recorded before recordedBy existed.
  recordedByName: string | null
}

// Called by both GET /api/treatments and customers/[id]/page.tsx directly
// (a Server Component, matching every other page in this app's own direct-
// Admin-SDK-read pattern — it does not make an HTTP call to the sibling
// API route). Re-checks the capability itself rather than trusting the
// caller already did, the same belt-and-suspenders discipline as
// StaffTable's super_admin delete guard.
export async function getPatientTreatments(customerId: string, viewer: SessionUser): Promise<TreatmentRow[]> {
  if (!hasEffectiveCapability(viewer, 'clinical.record.view')) {
    throw new AuthError('Forbidden', 403)
  }

  const db = getAdminFirestore()
  // Org-wide on purpose — a patient's clinical history spans every branch
  // they were ever seen at; there is no isBranchLocked check here at all,
  // deliberately. Most clinical.record.view holders are non-branch-locked,
  // but cashier (Phase 53, added so cashier can see a record after entering
  // one on a doctor's behalf) is branch-locked everywhere else and still
  // needs the patient's FULL history here — same reasoning this project
  // already applies to cashier's treatment-plan/payment view.
  const snap = await db
    .collection('treatments')
    .where('customerId', '==', customerId)
    .orderBy('date', 'desc')
    .get()

  const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() as Treatment }))
  const uniqueStaffUids = Array.from(
    new Set(docs.flatMap((d) => [d.data.doctorUid, d.data.recordedBy].filter((uid): uid is string => !!uid)))
  )
  const staffDocs = await Promise.all(uniqueStaffUids.map((uid) => db.collection('staff').doc(uid).get()))
  const staffNames: Record<string, string> = {}
  uniqueStaffUids.forEach((uid, i) => {
    staffNames[uid] = (staffDocs[i].data()?.name as string | undefined) ?? uid
  })

  const rows: TreatmentRow[] = docs.map(({ id, data }) => ({
    id,
    doctorUid: data.doctorUid,
    doctorName: staffNames[data.doctorUid] ?? data.doctorUid,
    date: data.date.toDate().toISOString().slice(0, 10),
    diagnosis: data.diagnosis,
    notes: data.notes,
    prescription: data.prescription,
    linkedSaleId: data.linkedSaleId,
    recordedByName: data.recordedBy && data.recordedBy !== data.doctorUid ? (staffNames[data.recordedBy] ?? data.recordedBy) : null,
  }))

  await writeAuditLog({
    action: 'clinical_record_view',
    actorUid: viewer.uid,
    actorEmail: viewer.email,
    targetUid: customerId,
    branchId: null,
    details: null,
  })

  return rows
}
