import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'
mockNextHeaders()
import { POST as postCustomer } from '@/app/api/customers/route'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'

function jsonReq(body: unknown) {
  return new Request('http://localhost/api/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

describe('M-3 length caps (customers route, both tiers)', () => {
  let cookie: string
  let phoneSeq = 0
  const uniquePhone = () => `+15550${String(phoneSeq++).padStart(5, '0')}`

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Length Cap Branch')
    cookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'lc-admin@test.local' })).sessionCookie
  })

  it('accepts a 500-char name (MAX_STRING boundary)', async () => {
    const res = await withSession(cookie, () => postCustomer(jsonReq({ name: 'x'.repeat(500), phone: uniquePhone() })))
    expect(res.status).toBe(201)
  })
  it('rejects a 501-char name with 400', async () => {
    const res = await withSession(cookie, () => postCustomer(jsonReq({ name: 'x'.repeat(501), phone: uniquePhone() })))
    expect(res.status).toBe(400)
  })
  it('accepts 5000-char notes (MAX_TEXT boundary)', async () => {
    const res = await withSession(cookie, () => postCustomer(jsonReq({ name: 'ok', phone: uniquePhone(), notes: 'x'.repeat(5000) })))
    expect(res.status).toBe(201)
  })
  it('rejects 5001-char notes with 400', async () => {
    const res = await withSession(cookie, () => postCustomer(jsonReq({ name: 'ok', phone: uniquePhone(), notes: 'x'.repeat(5001) })))
    expect(res.status).toBe(400)
  })
})
