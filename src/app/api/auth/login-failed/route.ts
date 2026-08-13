import { NextResponse } from 'next/server'
import { writeAuditLog } from '@/lib/audit/log'
import { isBoundedString } from '@/lib/validation'

export async function POST(request: Request) {
  const { email } = await request.json().catch(() => ({ email: null }))
  await writeAuditLog({
    action: 'login_failed',
    actorUid: null,
    actorEmail: isBoundedString(email) ? email.trim() : null,
    details: { source: 'client_reported' },
  })
  return NextResponse.json({ ok: true })
}
