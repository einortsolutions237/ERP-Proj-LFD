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

import { POST as postSupplier } from '@/app/api/suppliers/route'
import { PATCH as patchSupplier, DELETE as deleteSupplier } from '@/app/api/suppliers/[id]/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(method: string, body?: unknown) {
  return new Request('http://localhost', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

describe('suppliers dual-write', () => {
  let adminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Seed Branch')
    adminCookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'admin-suppliers-dw@test.local' })).sessionCookie
  })

  it('calls mirrorToNeon with op "insert" after a successful create', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () => postSupplier(req('POST', { name: 'Acme Supplies' })))
    expect(res.status).toBe(201)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'suppliers', op: 'insert' }))
  })

  it('calls mirrorToNeon with op "update" after a successful edit', async () => {
    const created = await (await withSession(adminCookie, () => postSupplier(req('POST', { name: 'Edit Me Supplies' })))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      patchSupplier(req('PATCH', { name: 'Edited Supplies' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'suppliers', recordId: created.id, op: 'update' }))
  })

  it('only sets the fields present in the PATCH body, not every column (Review Focus: partial edits)', async () => {
    const created = await (await withSession(adminCookie, () => postSupplier(req('POST', { name: 'Partial Edit Supplies' })))).json()
    setCalls.length = 0
    const res = await withSession(adminCookie, () =>
      patchSupplier(req('PATCH', { name: 'Partially Edited Supplies' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({ name: 'Partially Edited Supplies' })
    expect(setCalls[0]).not.toHaveProperty('contact')
    expect(setCalls[0]).not.toHaveProperty('notes')
  })

  it('calls mirrorToNeon with op "delete" after a successful delete', async () => {
    const created = await (await withSession(adminCookie, () => postSupplier(req('POST', { name: 'Delete Me Supplies' })))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      deleteSupplier(req('DELETE'), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'suppliers', recordId: created.id, op: 'delete' }))
  })

  it('still returns 201 when mirrorToNeon rejects (never surfaces a Neon failure to the caller)', async () => {
    vi.mocked(mirrorToNeon).mockImplementationOnce(() => Promise.reject(new Error('should never happen, but even if it did')))
    const res = await withSession(adminCookie, () => postSupplier(req('POST', { name: 'Resilient Supplies' })))
    expect(res.status).toBe(201)
  })
})
