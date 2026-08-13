import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withCookies } from '../setup/mockSession'

mockNextHeaders()

import { POST as postLogout } from '@/app/api/auth/logout/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'
import { SESSION_COOKIE_NAME, DEMO_ACTOR_COOKIE_NAME } from '@/lib/auth/session'

function hasMaxAgeZero(res: Response, name: string): boolean {
  const raw: string[] = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ?? '').split(/,(?=\s*\w+=)/)
  return raw.some((c) => c.trim().startsWith(`${name}=`) && /max-age=0/i.test(c))
}

describe('POST /api/auth/logout', () => {
  let sessionCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const b = await seedBranch('Logout Test Branch')
    sessionCookie = (await seedStaff({ role: 'cashier', branchId: b.id, email: 'logout-test@test.local' })).sessionCookie
  })

  it('clears both the session cookie and the demo-view marker cookie', async () => {
    const res = await withCookies(
      { [SESSION_COOKIE_NAME]: sessionCookie, [DEMO_ACTOR_COOKIE_NAME]: 'some-leftover-token' },
      () => postLogout()
    )
    expect(res.status).toBe(200)
    expect(hasMaxAgeZero(res, SESSION_COOKIE_NAME)).toBe(true)
    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)
  })

  it('writes a logout audit entry when a real session was present', async () => {
    const res = await withCookies({ [SESSION_COOKIE_NAME]: sessionCookie }, () => postLogout())
    expect(res.status).toBe(200)
    const auditSnap = await getAdminFirestore().collection('auditLogs').where('action', '==', 'logout').get()
    expect(auditSnap.empty).toBe(false)
  })
})
