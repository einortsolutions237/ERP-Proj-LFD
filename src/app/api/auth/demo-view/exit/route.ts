import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAdminAuth } from '@/lib/firebase/admin'
import { getSessionUser } from '@/lib/auth/server-guard'
import { sessionCookieOptions, demoActorCookieOptions } from '@/lib/auth/session'
import { getDemoSession, deleteDemoSession, mintSessionCookieForUid } from '@/lib/auth/demoView'
import { writeAuditLog } from '@/lib/audit/log'

export async function POST(_request: Request) {
  const cookieStore = await cookies()
  const token = cookieStore.get(demoActorCookieOptions().name)?.value
  if (!token) {
    return NextResponse.json({ error: 'Not currently in a demo view' }, { status: 400 })
  }

  const clearedActorCookie = { ...demoActorCookieOptions(), maxAge: 0 }

  const demoSession = await getDemoSession(token)
  if (!demoSession) {
    const response = NextResponse.json({ error: 'Demo view session not found or already ended' }, { status: 400 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  // The caller must currently hold a valid session matching the demo
  // target account — defense-in-depth alongside the unguessable token,
  // so a leaked/logged token alone still isn't sufficient on its own.
  // This is a pre-authorization rejection, not a decision about a real
  // actor, so it does not write an audit entry and leaves the session
  // record intact for a legitimate retry.
  const currentUser = await getSessionUser()
  if (!currentUser || currentUser.uid !== demoSession.targetUid) {
    const response = NextResponse.json({ error: 'Current session does not match this demo view' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  // Re-check LIVE claims, never trust the stored record alone — the
  // actor account may have been demoted or deleted since demo view started.
  let userRecord
  try {
    userRecord = await getAdminAuth().getUser(demoSession.actorUid)
  } catch {
    await deleteDemoSession(token)
    await writeAuditLog({
      action: 'demo_view_end',
      actorUid: demoSession.actorUid,
      actorEmail: null,
      targetUid: demoSession.targetUid,
      details: { outcome: 'rejected', reason: 'actor_account_missing', targetRole: demoSession.targetRole },
    })
    const response = NextResponse.json({ error: 'Original account no longer exists' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  if (userRecord.customClaims?.role !== 'super_admin') {
    await deleteDemoSession(token)
    await writeAuditLog({
      action: 'demo_view_end',
      actorUid: demoSession.actorUid,
      actorEmail: userRecord.email ?? null,
      targetUid: demoSession.targetUid,
      details: { outcome: 'rejected', reason: 'actor_no_longer_super_admin', targetRole: demoSession.targetRole },
    })
    const response = NextResponse.json({ error: 'Original account is no longer super_admin' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  const sessionCookie = await mintSessionCookieForUid(demoSession.actorUid)
  await deleteDemoSession(token)

  const response = NextResponse.json({ ok: true })
  response.cookies.set(sessionCookieOptions().name, sessionCookie, sessionCookieOptions())
  response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)

  await writeAuditLog({
    action: 'demo_view_end',
    actorUid: demoSession.actorUid,
    actorEmail: userRecord.email ?? null,
    targetUid: demoSession.targetUid,
    details: { outcome: 'ok', targetRole: demoSession.targetRole },
  })

  return response
}
