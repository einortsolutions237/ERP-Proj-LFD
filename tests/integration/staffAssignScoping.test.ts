import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as postStaff } from '@/app/api/staff/route'
import { PATCH as patchStaff } from '@/app/api/staff/[staffId]/route'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'

function createRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/staff — role-assignment authority (C-1)', () => {
  let branchA: string
  let superAdminCookie: string
  let hrAdminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('Assign Scoping Branch A')).id
    superAdminCookie = (await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-assign@test.local' })).sessionCookie
    hrAdminCookie = (await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-assign@test.local' })).sessionCookie
  })

  it('hr_admin CANNOT create a general_manager (the C-1 escalation)', async () => {
    const res = await withSession(hrAdminCookie, () =>
      postStaff(createRequest({ role: 'general_manager', name: 'X', email: 'esc-gm@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(403)
  })

  it('hr_admin CANNOT create a doctor or finance_admin', async () => {
    for (const role of ['doctor', 'finance_admin'] as const) {
      const res = await withSession(hrAdminCookie, () =>
        postStaff(createRequest({ role, name: 'X', email: `esc-${role}@test.local`, branchId: branchA }))
      )
      expect(res.status).toBe(403)
    }
  })

  it('hr_admin CAN create an in-authority role (cashier)', async () => {
    const res = await withSession(hrAdminCookie, () =>
      postStaff(createRequest({ role: 'cashier', name: 'Legit Cashier', email: 'ok-cashier@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(201)
  })

  it('super_admin CAN create a general_manager', async () => {
    const res = await withSession(superAdminCookie, () =>
      postStaff(createRequest({ role: 'general_manager', name: 'Legit GM', email: 'ok-gm@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(201)
  })

  it('assigning super_admin is still rejected (unchanged guard, distinct 403)', async () => {
    const res = await withSession(superAdminCookie, () =>
      postStaff(createRequest({ role: 'super_admin', name: 'X', email: 'no-sa@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(403)
  })
})

function patchRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/staff/[staffId] — role-assignment authority + self-role-edit (C-1)', () => {
  let branchA: string
  let hrAdminCookie: string
  let hrAdminSelf: { uid: string; sessionCookie: string }

  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('Patch Assign Branch A')).id
    const hr = await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-patch@test.local' })
    hrAdminCookie = hr.sessionCookie
    hrAdminSelf = hr
  })

  it('hr_admin CANNOT promote another account to general_manager', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'promote-target@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'general_manager' }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(403)
  })

  it('hr_admin CAN change another account to an in-authority role (branch_manager)', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'patch-ok-target@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'branch_manager' }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(200)
  })

  it('no actor may change their OWN role, even to an otherwise in-authority role', async () => {
    // hr_admin -> branch_manager would pass canAssignRole, but self-edit is blocked.
    const res = await withSession(hrAdminSelf.sessionCookie, () =>
      patchStaff(patchRequest({ role: 'branch_manager' }), { params: Promise.resolve({ staffId: hrAdminSelf.uid }) })
    )
    expect(res.status).toBe(403)
  })

  it('editing a non-role field on your own account still works (self-edit only blocks role changes)', async () => {
    const res = await withSession(hrAdminSelf.sessionCookie, () =>
      patchStaff(patchRequest({ name: 'HR Renamed Self' }), { params: Promise.resolve({ staffId: hrAdminSelf.uid }) })
    )
    expect(res.status).toBe(200)
  })
})
