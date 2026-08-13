import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/server-guard'
import { ASSIGNABLE_ROLES, type RoleId } from '@/lib/auth/permissions'
import { getAdminAuth, getAdminFirestore } from '@/lib/firebase/admin'
import { sessionCookieOptions, demoActorCookieOptions } from '@/lib/auth/session'
import { createDemoSession, mintSessionCookieForUid } from '@/lib/auth/demoView'
import { writeAuditLog } from '@/lib/audit/log'

// The 13 non-super_admin roles super_admin can demo-view as — reuses
// ASSIGNABLE_ROLES.super_admin (Phase 43's role-assignment map) rather
// than redefining a parallel list, since it already is exactly that set.
const DEMO_TARGET_ROLES: RoleId[] = ASSIGNABLE_ROLES.super_admin

export async function POST(request: Request) {
  // Hardcoded identity check, not hasEffectiveCapability — must never
  // become reachable via a Phase 39 capability override. See
  // docs/superpowers/specs/2026-08-13-demo-access-design.md.
  const user = await getSessionUser()
  if (!user || user.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const targetRole = body.targetRole as RoleId | undefined
  if (!targetRole || !DEMO_TARGET_ROLES.includes(targetRole)) {
    return NextResponse.json({ error: 'targetRole must be one of the 13 non-super_admin roles' }, { status: 400 })
  }

  const configDoc = await getAdminFirestore().collection('config').doc('demoAccounts').get()
  const targetUid = configDoc.data()?.[targetRole] as string | undefined
  if (!targetUid) {
    return NextResponse.json({ error: `Demo account not configured for role '${targetRole}'` }, { status: 500 })
  }

  // The config/demoAccounts map is a point-in-time snapshot and can drift
  // if the target account's real role changes after the map was
  // populated — re-verify live claims before minting, mirroring the exit
  // route's existing actor re-check, so the session (and audit trail)
  // never claims a role the account doesn't actually currently hold.
  const targetUserRecord = await getAdminAuth().getUser(targetUid).catch(() => null)
  if (!targetUserRecord || targetUserRecord.customClaims?.role !== targetRole) {
    return NextResponse.json({ error: `Demo account for role '${targetRole}' is misconfigured — its current role no longer matches` }, { status: 500 })
  }

  const sessionCookie = await mintSessionCookieForUid(targetUid)
  const token = await createDemoSession({ actorUid: user.uid, targetUid, targetRole })

  const response = NextResponse.json({ ok: true })
  response.cookies.set(sessionCookieOptions().name, sessionCookie, sessionCookieOptions())
  response.cookies.set(demoActorCookieOptions().name, token, demoActorCookieOptions())

  await writeAuditLog({
    action: 'demo_view_start',
    actorUid: user.uid,
    actorEmail: user.email,
    targetUid,
    branchId: user.branchId,
    details: { targetRole },
  })

  return response
}
