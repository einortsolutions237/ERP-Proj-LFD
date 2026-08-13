import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAdminAuth } from '@/lib/firebase/admin'
import { sessionCookieOptions, demoActorCookieOptions } from '@/lib/auth/session'
import { mintSessionCookieForUid } from '@/lib/auth/demoView'
import { writeAuditLog } from '@/lib/audit/log'

export async function POST(_request: Request) {
  const cookieStore = await cookies()
  const demoActorUid = cookieStore.get(demoActorCookieOptions().name)?.value
  if (!demoActorUid) {
    return NextResponse.json({ error: 'Not currently in a demo view' }, { status: 400 })
  }

  const clearedActorCookie = { ...demoActorCookieOptions(), maxAge: 0 }

  // Re-check LIVE claims, never trust the cookie alone — the account may
  // have been demoted or deleted since demo view started.
  let userRecord
  try {
    userRecord = await getAdminAuth().getUser(demoActorUid)
  } catch {
    const response = NextResponse.json({ error: 'Original account no longer exists' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  if (userRecord.customClaims?.role !== 'super_admin') {
    const response = NextResponse.json({ error: 'Original account is no longer super_admin' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  const sessionCookie = await mintSessionCookieForUid(demoActorUid)

  const response = NextResponse.json({ ok: true })
  response.cookies.set(sessionCookieOptions().name, sessionCookie, sessionCookieOptions())
  response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)

  await writeAuditLog({
    action: 'demo_view_end',
    actorUid: demoActorUid,
    actorEmail: userRecord.email ?? null,
    branchId: (userRecord.customClaims?.branchId as string) ?? null,
    details: null,
  })

  return response
}
