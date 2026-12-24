import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()
vi.mock('@/lib/db/dualWrite', () => ({ mirrorToNeon: vi.fn(() => Promise.resolve()) }))

import { POST as postSetting } from '@/app/api/settings/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(body: unknown) {
  return new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

describe('settings dual-write', () => {
  let adminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Seed Branch')
    adminCookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'admin-settings-dw@test.local' })).sessionCookie
  })

  it('calls mirrorToNeon with op "update" on upsert, using the key as recordId', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () => postSetting(req({ key: 'tax.rate', value: 0 })))
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'settings', recordId: 'tax.rate', op: 'update' }))
  })
})
