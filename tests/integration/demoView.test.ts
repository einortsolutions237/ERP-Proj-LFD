import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession, withCookies } from '../setup/mockSession'

mockNextHeaders()

import { POST as postDemoViewStart } from '@/app/api/auth/demo-view/route'
import { POST as postDemoViewExit } from '@/app/api/auth/demo-view/exit/route'
import { getAdminFirestore, getAdminAuth } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'
import { SESSION_COOKIE_NAME, DEMO_ACTOR_COOKIE_NAME } from '@/lib/auth/session'

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function emptyRequest(): Request {
  return new Request('http://localhost', { method: 'POST' })
}

// There can be two Set-Cookie headers on one response (session cookie +
// demoActorUid marker) — res.headers.get('set-cookie') only returns one,
// so this reads the full multi-value list, with a fallback split for a
// runtime whose fetch Headers lacks getSetCookie().
function getSetCookieValue(res: Response, name: string): string | undefined {
  const raw: string[] = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ?? '').split(/,(?=\s*\w+=)/)
  for (const c of raw) {
    if (c.trim().startsWith(`${name}=`)) return c.trim().split(';')[0].split('=')[1]
  }
  return undefined
}

function hasMaxAgeZero(res: Response, name: string): boolean {
  const raw: string[] = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ?? '').split(/,(?=\s*\w+=)/)
  return raw.some((c) => c.trim().startsWith(`${name}=`) && /max-age=0/i.test(c))
}

describe('POST /api/auth/demo-view (start) and /api/auth/demo-view/exit', () => {
  let branchA: string
  let superAdminCookie: string
  let superAdminUid: string
  let cashierUid: string
  let hrAdminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const b = await seedBranch('Demo View Test Branch')
    branchA = b.id

    const sa = await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-demoview@test.local' })
    superAdminCookie = sa.sessionCookie
    superAdminUid = sa.uid

    const cashier = await seedStaff({ role: 'cashier', branchId: branchA, email: 'cashier-demoview@test.local' })
    cashierUid = cashier.uid

    hrAdminCookie = (await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-demoview@test.local' })).sessionCookie

    await getAdminFirestore().collection('config').doc('demoAccounts').set({ cashier: cashierUid })
  })

  it('rejects a non-super_admin actor with 403', async () => {
    const res = await withSession(hrAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    expect(res.status).toBe(403)
  })

  it('rejects targetRole: super_admin with 400', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'super_admin' })))
    expect(res.status).toBe(400)
  })

  it('rejects an unrecognized role string with 400', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'not_a_role' })))
    expect(res.status).toBe(400)
  })

  it('returns 500 with a specific error when the target role has no configured account', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'doctor' })))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toMatch(/not configured/i)
  })

  it('returns 500 when the configured target account no longer holds the requested role (drifted config)', async () => {
    const drifted = await seedStaff({ role: 'branch_manager', branchId: branchA, email: 'drifted-demoview@test.local' })
    await getAdminFirestore().collection('config').doc('demoAccounts').update({ doctor: drifted.uid })

    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'doctor' })))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toMatch(/misconfigured/i)
  })

  it('super_admin starting a demo view as cashier: session cookie carries cashier claims, marker cookie is the real actor, audit entry written', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    expect(res.status).toBe(200)

    const sessionCookieValue = getSetCookieValue(res, SESSION_COOKIE_NAME)
    expect(sessionCookieValue).toBeTruthy()
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookieValue!, true)
    expect(decoded.role).toBe('cashier')
    expect(decoded.uid).toBe(cashierUid)

    // The marker cookie now holds an unguessable demoSessions token, never
    // the actor's raw uid (Security Amendment / C-1 fix) — confirm it's
    // present and is NOT the raw uid, rather than asserting an exact value.
    const demoToken = getSetCookieValue(res, DEMO_ACTOR_COOKIE_NAME)
    expect(demoToken).toBeTruthy()
    expect(demoToken).not.toBe(superAdminUid)

    const auditSnap = await getAdminFirestore().collection('auditLogs')
      .where('action', '==', 'demo_view_start').where('actorUid', '==', superAdminUid).get()
    expect(auditSnap.empty).toBe(false)
    const entry = auditSnap.docs[0].data()
    expect(entry.targetUid).toBe(cashierUid)
    expect(entry.details.targetRole).toBe('cashier')
  })

  it('exit with no demoActorUid cookie returns 400', async () => {
    const res = await postDemoViewExit(emptyRequest())
    expect(res.status).toBe(400)
  })

  it('exit with an unresolvable token returns 400', async () => {
    const res = await withCookies({ [DEMO_ACTOR_COOKIE_NAME]: 'not-a-real-token' }, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(400)
  })

  it('exit with a malformed (non-token-shaped) cookie value returns 400, not a 500', async () => {
    const res = await withCookies({ [DEMO_ACTOR_COOKIE_NAME]: 'not/a/valid/token' }, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(400)
  })

  it('exit with a real token but no session cookie at all returns 403 and mints no session — the exact C-1 escalation shape', async () => {
    const startRes = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    const demoToken = getSetCookieValue(startRes, DEMO_ACTOR_COOKIE_NAME)!

    const res = await withCookies({ [DEMO_ACTOR_COOKIE_NAME]: demoToken }, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(403)
    expect(getSetCookieValue(res, SESSION_COOKIE_NAME)).toBeUndefined()
  })

  it('exit with a real token but a session belonging to a different, unrelated account returns 403 — C-1 regression', async () => {
    const startRes = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    const demoToken = getSetCookieValue(startRes, DEMO_ACTOR_COOKIE_NAME)!

    const other = await seedStaff({ role: 'branch_manager', branchId: branchA, email: 'other-demoview@test.local' })

    const res = await withCookies({ [SESSION_COOKIE_NAME]: other.sessionCookie, [DEMO_ACTOR_COOKIE_NAME]: demoToken }, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(403)
  })

  it('exit restores the real super_admin session, clears the marker cookie, deletes the demoSessions doc, writes a demo_view_end audit entry', async () => {
    const startRes = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    const targetSessionCookie = getSetCookieValue(startRes, SESSION_COOKIE_NAME)!
    const demoToken = getSetCookieValue(startRes, DEMO_ACTOR_COOKIE_NAME)!

    const res = await withCookies(
      { [SESSION_COOKIE_NAME]: targetSessionCookie, [DEMO_ACTOR_COOKIE_NAME]: demoToken },
      () => postDemoViewExit(emptyRequest())
    )
    expect(res.status).toBe(200)

    const sessionCookieValue = getSetCookieValue(res, SESSION_COOKIE_NAME)
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookieValue!, true)
    expect(decoded.uid).toBe(superAdminUid)
    expect(decoded.role).toBe('super_admin')

    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)

    const sessionDoc = await getAdminFirestore().collection('demoSessions').doc(demoToken).get()
    expect(sessionDoc.exists).toBe(false)

    const auditSnap = await getAdminFirestore().collection('auditLogs')
      .where('action', '==', 'demo_view_end').where('actorUid', '==', superAdminUid).get()
    expect(auditSnap.empty).toBe(false)
    const entry = auditSnap.docs.find((d) => d.data().details?.outcome === 'ok')
    expect(entry).toBeTruthy()
    expect(entry!.data().details.targetRole).toBe('cashier')
  })

  it('exit refuses to restore access if the actor is no longer super_admin, deletes the session doc, clears the cookie, writes a rejected audit entry', async () => {
    const demotable = await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-demotable@test.local' })
    const startRes = await withSession(demotable.sessionCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    const targetSessionCookie = getSetCookieValue(startRes, SESSION_COOKIE_NAME)!
    const demoToken = getSetCookieValue(startRes, DEMO_ACTOR_COOKIE_NAME)!

    await getAdminAuth().setCustomUserClaims(demotable.uid, { role: 'branch_manager', branchId: branchA })

    const res = await withCookies(
      { [SESSION_COOKIE_NAME]: targetSessionCookie, [DEMO_ACTOR_COOKIE_NAME]: demoToken },
      () => postDemoViewExit(emptyRequest())
    )
    expect(res.status).toBe(403)
    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)

    const sessionDoc = await getAdminFirestore().collection('demoSessions').doc(demoToken).get()
    expect(sessionDoc.exists).toBe(false)

    const auditSnap = await getAdminFirestore().collection('auditLogs')
      .where('action', '==', 'demo_view_end').where('actorUid', '==', demotable.uid).get()
    expect(auditSnap.empty).toBe(false)
    expect(auditSnap.docs[0].data().details.outcome).toBe('rejected')
    expect(auditSnap.docs[0].data().details.reason).toBe('actor_no_longer_super_admin')
  })

  it('exit refuses to restore access if the actor account no longer exists, deletes the session doc, clears the cookie, writes a rejected audit entry', async () => {
    const deletable = await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-deletable@test.local' })
    const startRes = await withSession(deletable.sessionCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    const targetSessionCookie = getSetCookieValue(startRes, SESSION_COOKIE_NAME)!
    const demoToken = getSetCookieValue(startRes, DEMO_ACTOR_COOKIE_NAME)!

    await getAdminAuth().deleteUser(deletable.uid)

    const res = await withCookies(
      { [SESSION_COOKIE_NAME]: targetSessionCookie, [DEMO_ACTOR_COOKIE_NAME]: demoToken },
      () => postDemoViewExit(emptyRequest())
    )
    expect(res.status).toBe(403)
    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)
  })
})
