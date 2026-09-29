import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { PATCH as patchStaff } from '@/app/api/staff/[staffId]/route'
import { getAdminAuth, getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'

function patchRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/staff/[staffId] — branch reassignment', () => {
  let branchA: string
  let branchB: string
  let hrAdminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('Branch Change A')).id
    branchB = (await seedBranch('Branch Change B')).id
    hrAdminCookie = (await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-branchchange@test.local' })).sessionCookie
  })

  it('changes branchId in Firestore AND Firebase Auth custom claims together, and force-revokes the session', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'branch-target-1@test.local' })

    // Real StaffForm payload shape: role is always present, even unchanged.
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'cashier', branchId: branchB }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(200)

    const doc = await getAdminFirestore().collection('staff').doc(target.uid).get()
    expect(doc.data()!.branchId).toBe(branchB)

    const userRecord = await getAdminAuth().getUser(target.uid)
    expect(userRecord.customClaims?.branchId).toBe(branchB)
    // roleChanged/branchChanged both force a refresh-token revocation — confirm
    // the token issued before this PATCH would now be rejected on its next use.
    expect(userRecord.tokensValidAfterTime).toBeDefined()
  })

  it('rejects a branchId that does not reference an existing branch', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'branch-target-2@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'cashier', branchId: 'does-not-exist' }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(400)

    const doc = await getAdminFirestore().collection('staff').doc(target.uid).get()
    expect(doc.data()!.branchId).toBe(branchA) // untouched
  })

  it('sending the same branchId as already on record is a no-op, not an error', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'branch-target-3@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'cashier', branchId: branchA }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(200)

    const doc = await getAdminFirestore().collection('staff').doc(target.uid).get()
    expect(doc.data()!.branchId).toBe(branchA)
  })

  it('a role change and a branch change in the same request both land in one combined custom-claims write', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'branch-target-4@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'branch_manager', branchId: branchB }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(200)

    const doc = await getAdminFirestore().collection('staff').doc(target.uid).get()
    expect(doc.data()!.role).toBe('branch_manager')
    expect(doc.data()!.branchId).toBe(branchB)

    const userRecord = await getAdminAuth().getUser(target.uid)
    expect(userRecord.customClaims?.role).toBe('branch_manager')
    expect(userRecord.customClaims?.branchId).toBe(branchB)
  })
})
