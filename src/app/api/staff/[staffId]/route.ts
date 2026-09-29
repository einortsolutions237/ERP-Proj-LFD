import { NextResponse } from 'next/server'
import { getAdminAuth, getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { ROLES, isBranchLocked, canAssignRole } from '@/lib/auth/permissions'
import { isBoundedString } from '@/lib/validation'

// Fields a caller is ever allowed to change via this generic per-field loop.
// uid, createdBy, createdAt are immutable/derived server-side and must never
// be settable from the request body, no matter what the client sends.
// branchId is also editable, but NOT through this list — it gets its own
// dedicated validation + Firebase Auth custom-claims sync further down,
// since a plain pass-through here would skip the "must reference a real
// branch" check the create route already enforces.
const EDITABLE_FIELDS = ['name', 'role', 'department', 'contact', 'emergencyContact', 'employment', 'qualifications', 'baseSalary'] as const

export async function PATCH(request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  const { staffId } = await params
  try {
    const user = await requireCapability('admin.staff.edit')
    const db = getAdminFirestore()
    const docRef = db.collection('staff').doc(staffId)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const existing = doc.data()!
    // Only a branch-locked role (e.g. branch_manager) is restricted to its own
    // branch's staff — that restriction doubles as "don't reveal that a staff
    // member exists in another branch" via the same 404 as a genuinely missing
    // doc. A non-branch-locked role (e.g. admin/hr_admin) is org-wide and may
    // act on any branch's staff doc.
    if (isBranchLocked(user.role) && existing.branchId !== user.branchId) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const body = await request.json()

    if ('role' in body && body.role !== undefined && !ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    }
    if (existing.role === 'super_admin' && (user.role !== 'super_admin' || user.uid === staffId)) {
      const attemptsRoleChange = 'role' in body && body.role !== 'super_admin'
      const attemptsDeactivate = body.employment?.status === 'inactive' && existing.employment?.status !== 'inactive'
      if (attemptsRoleChange || attemptsDeactivate) {
        return NextResponse.json({ error: 'super_admin role/status cannot be modified' }, { status: 403 })
      }
    }
    if (body.role === 'super_admin' && existing.role !== 'super_admin') {
      return NextResponse.json({ error: 'super_admin cannot be assigned through this endpoint' }, { status: 403 })
    }
    // C-1: you may never CHANGE your OWN role through this endpoint
    // (self-escalation), regardless of who you are. Fires only on an actual
    // role change — StaffForm sends `role` unconditionally even on a name/
    // contact-only self-edit, and a same-value write is a no-op, never an
    // escalation. Non-role self-edits (name, contact, etc.) are unaffected.
    // This is broader than the super_admin-only self guard above and
    // complements it.
    if (user.uid === staffId && 'role' in body && body.role !== undefined && body.role !== existing.role) {
      return NextResponse.json({ error: 'You cannot change your own role' }, { status: 403 })
    }
    // C-1: an assigner may only grant a role within their authority. Runs only
    // when the role actually changes — editing other fields of a higher-ranked
    // account stays governed by the existing capability + super_admin guards.
    if ('role' in body && body.role !== undefined && body.role !== existing.role && !canAssignRole(user.role, body.role)) {
      return NextResponse.json({ error: 'You are not permitted to assign this role' }, { status: 403 })
    }

    if ('baseSalary' in body && body.baseSalary !== null && body.baseSalary !== undefined) {
      if (typeof body.baseSalary !== 'number' || !isFinite(body.baseSalary) || body.baseSalary < 0) {
        return NextResponse.json({ error: 'baseSalary must be a non-negative number or null' }, { status: 400 })
      }
    }

    // branchId is deliberately NOT in EDITABLE_FIELDS — it needs its own
    // validation (a real branches/{id} doc, same rule POST /api/staff already
    // enforces at creation) plus a Firebase Auth custom-claims sync, so it's
    // handled here rather than the generic per-field loop below. Only a
    // non-branch-locked actor may ever change a target's branch — the same
    // "never let a client-supplied value override a branch-locked actor's own
    // scope" reasoning the sibling create route already applies. In practice
    // every role holding admin.staff.edit today is org-wide anyway, but a
    // Phase 39 capability override could someday hand this out to a
    // branch-locked role, so the guard stays real rather than assumed.
    let branchChanged = false
    let newBranchId = existing.branchId as string
    if (!isBranchLocked(user.role) && 'branchId' in body && body.branchId !== undefined && body.branchId !== existing.branchId) {
      if (!isBoundedString(body.branchId)) {
        return NextResponse.json({ error: 'branchId must be a non-empty string of at most 500 characters' }, { status: 400 })
      }
      const requestedBranchId = body.branchId.trim()
      const branchSnap = await db.collection('branches').doc(requestedBranchId).get()
      if (!branchSnap.exists) {
        return NextResponse.json({ error: 'branchId does not reference an existing branch' }, { status: 400 })
      }
      newBranchId = requestedBranchId
      branchChanged = true
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (branchChanged) updates.branchId = newBranchId
    for (const field of EDITABLE_FIELDS) {
      if (field in body) updates[field] = body[field]
    }
    // Match POST's shape: employment.startDate must be stored as a Date
    // (Firestore Timestamp), not whatever raw type the client sent (the edit
    // form sends a "YYYY-MM-DD" string) — otherwise the field drifts between
    // Date and string across create vs. edit.
    if (updates.employment && typeof updates.employment === 'object' && 'startDate' in (updates.employment as Record<string, unknown>)) {
      const employment = updates.employment as Record<string, unknown>
      updates.employment = { ...employment, startDate: new Date(employment.startDate as string | number | Date) }
    }
    await docRef.update(updates)

    const auth = getAdminAuth()
    const roleChanged = body.role && body.role !== existing.role
    const statusChangedToInactive = body.employment?.status === 'inactive' && existing.employment?.status !== 'inactive'
    const statusChangedToActive = body.employment?.status === 'active' && existing.employment?.status !== 'active'

    if (roleChanged || branchChanged) {
      // One combined claims write covers all four combinations (role only,
      // branch only, both, or — unreachable here since the block above only
      // runs — neither), so a request changing both in one submission can
      // never leave claims reflecting only one of the two.
      await auth.setCustomUserClaims(staffId, {
        role: roleChanged ? body.role : existing.role,
        branchId: branchChanged ? newBranchId : existing.branchId,
        superAdmin: false,
      })
    }
    if (roleChanged) {
      await writeAuditLog({ action: 'permission_change', actorUid: user.uid, actorEmail: user.email, targetUid: staffId, branchId: existing.branchId, details: { from: existing.role, to: body.role } })
    }
    if (branchChanged) {
      await writeAuditLog({ action: 'staff_branch_change', actorUid: user.uid, actorEmail: user.email, targetUid: staffId, branchId: newBranchId, details: { from: existing.branchId, to: newBranchId } })
    }
    if (statusChangedToInactive) {
      // Firebase Auth is the enforcement point for deactivation (Design Decision #2) —
      // no Firestore read is needed at login time, verifyIdToken/verifySessionCookie
      // reject disabled users automatically.
      await auth.updateUser(staffId, { disabled: true })
    }
    if (statusChangedToActive) {
      await auth.updateUser(staffId, { disabled: false })
    }
    if (roleChanged || branchChanged || statusChangedToInactive) {
      // Forces immediate re-authentication instead of waiting out the old token's lifetime.
      await auth.revokeRefreshTokens(staffId)
    }

    await writeAuditLog({ action: 'staff_edit', actorUid: user.uid, actorEmail: user.email, targetUid: staffId, branchId: existing.branchId })

    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  const { staffId } = await params
  try {
    const user = await requireCapability('admin.staff.delete')
    const db = getAdminFirestore()
    const docRef = db.collection('staff').doc(staffId)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const existing = doc.data()!
    // Only a branch-locked role (e.g. branch_manager) is restricted to its own
    // branch's staff — that restriction doubles as "don't reveal that a staff
    // member exists in another branch" via the same 404 as a genuinely missing
    // doc. A non-branch-locked role (e.g. admin/hr_admin) is org-wide and may
    // act on any branch's staff doc.
    if (isBranchLocked(user.role) && existing.branchId !== user.branchId) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (existing.role === 'super_admin') {
      return NextResponse.json({ error: 'super_admin cannot be deleted' }, { status: 403 })
    }

    await docRef.delete()
    await getAdminAuth().deleteUser(staffId)
    await writeAuditLog({ action: 'staff_delete', actorUid: user.uid, actorEmail: user.email, targetUid: staffId, branchId: existing.branchId })

    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
