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

import { POST as postService } from '@/app/api/services/route'
import { PATCH as patchService, DELETE as deleteService } from '@/app/api/services/[id]/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(method: string, body?: unknown) {
  return new Request('http://localhost', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

describe('services dual-write', () => {
  let inventoryManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Services DW Branch')
    inventoryManagerCookie = (
      await seedStaff({ role: 'inventory_manager', branchId: branch.id, email: 'inv-mgr-services-dw@test.local' })
    ).sessionCookie
  })

  function baseService(overrides: Record<string, unknown> = {}) {
    return { name: 'Consult', category: 'Medical', price: 20, durationMinutes: 30, ...overrides }
  }

  it('calls mirrorToNeon with op "insert" after a successful create', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () => postService(req('POST', baseService())))
    expect(res.status).toBe(201)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'services', op: 'insert' }))
  })

  it('calls mirrorToNeon with op "update" after a successful edit', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postService(req('POST', baseService())))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () =>
      patchService(req('PATCH', { durationMinutes: 45 }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'services', recordId: created.id, op: 'update' }))
  })

  it('only sets the fields present in the PATCH body, not every column (Review Focus: partial edits)', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postService(req('POST', baseService())))).json()
    setCalls.length = 0
    const res = await withSession(inventoryManagerCookie, () =>
      patchService(req('PATCH', { durationMinutes: 45 }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({ durationMinutes: 45 })
    expect(setCalls[0]).not.toHaveProperty('name')
    expect(setCalls[0]).not.toHaveProperty('category')
    expect(setCalls[0]).not.toHaveProperty('price')
    expect(setCalls[0]).not.toHaveProperty('description')
  })

  it('calls mirrorToNeon with op "delete" after a successful delete', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postService(req('POST', baseService())))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () =>
      deleteService(req('DELETE'), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'services', recordId: created.id, op: 'delete' }))
  })

  it('still returns 201 when mirrorToNeon rejects (never surfaces a Neon failure to the caller)', async () => {
    vi.mocked(mirrorToNeon).mockImplementationOnce(() => Promise.reject(new Error('should never happen, but even if it did')))
    const res = await withSession(inventoryManagerCookie, () => postService(req('POST', baseService())))
    expect(res.status).toBe(201)
  })
})
