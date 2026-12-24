import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

const setCalls: Record<string, unknown>[] = []
const stubNeonDb = {
  insert: () => ({ values: () => Promise.resolve() }),
  update: () => ({
    set: (values: Record<string, unknown>) => {
      setCalls.push(values)
      return { where: () => Promise.resolve() }
    },
  }),
  delete: () => ({ where: () => Promise.resolve() }),
}

vi.mock('@/lib/db/dualWrite', () => ({
  mirrorToNeon: vi.fn((params: { write: (db: unknown) => Promise<void> }) => params.write(stubNeonDb)),
}))

import { POST as postBranch } from '@/app/api/branches/route'
import { PATCH as patchBranch, DELETE as deleteBranch } from '@/app/api/branches/[id]/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(method: string, body?: unknown) {
  return new Request('http://localhost', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

describe('branches dual-write', () => {
  let adminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Seed Branch')
    adminCookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'admin-branches-dw@test.local' })).sessionCookie
  })

  it('calls mirrorToNeon with op "insert" after a successful create', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      postBranch(req('POST', { name: 'New Branch', address: '1 Main St' }))
    )
    expect(res.status).toBe(201)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', op: 'insert' }))
  })

  it('calls mirrorToNeon with op "update" after a successful edit', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Edit Me', address: '2 Main St' })))
    ).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      patchBranch(req('PATCH', { name: 'Edited' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', recordId: created.id, op: 'update' }))
  })

  it('only sets the fields present in the PATCH body, not every column (Review Focus: partial edits)', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Partial Edit', address: '5 Main St' })))
    ).json()
    setCalls.length = 0
    const res = await withSession(adminCookie, () =>
      patchBranch(req('PATCH', { name: 'Partially Edited' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({ name: 'Partially Edited' })
    expect(setCalls[0]).not.toHaveProperty('address')
    expect(setCalls[0]).not.toHaveProperty('phone')
    expect(setCalls[0]).not.toHaveProperty('active')
  })

  it('calls mirrorToNeon with op "delete" after a successful delete', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Delete Me', address: '3 Main St' })))
    ).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      deleteBranch(req('DELETE'), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', recordId: created.id, op: 'delete' }))
  })

  it('still returns 201 when mirrorToNeon rejects (never surfaces a Neon failure to the caller)', async () => {
    vi.mocked(mirrorToNeon).mockImplementationOnce(() => Promise.reject(new Error('should never happen, but even if it did')))
    const res = await withSession(adminCookie, () =>
      postBranch(req('POST', { name: 'Resilient Branch', address: '4 Main St' }))
    )
    // mirrorToNeon itself never throws per Task 5's own contract, but this
    // guards the route against ever awaiting it in a way that would let a
    // rejection propagate if that contract were ever violated.
    expect(res.status).toBe(201)
  })
})
