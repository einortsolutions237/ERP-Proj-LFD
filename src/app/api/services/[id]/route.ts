import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { isNonEmptyString, isNonNegativeNumber, isPositiveInteger, isBoundedString, MAX_TEXT } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { toNumericString } from '@/lib/db/mappers'
import { services } from '@/lib/db/schema'

// Fields a caller is ever allowed to change via this endpoint. createdAt is
// immutable/derived server-side and must never be settable from the request
// body, no matter what the client sends. Services have no branchId field to
// scope against — like products/suppliers/branches, a service document is org-wide.
const EDITABLE_FIELDS = ['name', 'category', 'price', 'durationMinutes', 'description', 'active'] as const

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const user = await requireCapability('inventory.catalog.manage')
    const db = getAdminFirestore()
    const docRef = db.collection('services').doc(id)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const existing = doc.data()!
    const body = await request.json()

    if ('name' in body && !isBoundedString(body.name)) {
      return NextResponse.json({ error: 'name must be a non-empty string of at most 500 characters' }, { status: 400 })
    }
    if ('category' in body && !isBoundedString(body.category)) {
      return NextResponse.json({ error: 'category must be a non-empty string of at most 500 characters' }, { status: 400 })
    }
    if ('price' in body && !isNonNegativeNumber(body.price)) {
      return NextResponse.json({ error: 'price must be a non-negative number' }, { status: 400 })
    }
    if ('durationMinutes' in body && !isPositiveInteger(body.durationMinutes)) {
      return NextResponse.json({ error: 'durationMinutes must be an integer of at least 1' }, { status: 400 })
    }
    if ('description' in body && body.description !== null && (typeof body.description !== 'string' || body.description.trim().length > MAX_TEXT)) {
      return NextResponse.json({ error: 'description must be a string of at most 5000 characters, or null' }, { status: 400 })
    }
    if ('active' in body && typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'active must be a boolean' }, { status: 400 })
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}
    for (const field of EDITABLE_FIELDS) {
      if (!(field in body)) continue
      if (field === 'name' || field === 'category') {
        updates[field] = body[field].trim()
      } else if (field === 'description') {
        updates.description = isNonEmptyString(body.description) ? body.description.trim() : null
      } else {
        updates[field] = body[field]
      }
      before[field] = existing[field] ?? null
      after[field] = updates[field]
    }
    await docRef.update(updates)

    await writeAuditLog({
      action: 'service_edit',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: id,
      branchId: null,
      details: { before, after },
    })

    const neonUpdates: Record<string, unknown> = {}
    for (const [field, value] of Object.entries(updates)) {
      neonUpdates[field] = field === 'price' ? toNumericString(value as number) : value
    }
    try {
      await mirrorToNeon({
        collection: 'services',
        recordId: id,
        op: 'update',
        write: (db) => db.update(services).set(neonUpdates as never).where(eq(services.id, id)).then(() => {}),
      })
    } catch (mirrorErr) {
      console.error('mirrorToNeon threw unexpectedly', mirrorErr)
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const user = await requireCapability('inventory.catalog.manage')
    const db = getAdminFirestore()
    const docRef = db.collection('services').doc(id)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    await docRef.delete()

    await writeAuditLog({ action: 'service_delete', actorUid: user.uid, actorEmail: user.email, targetUid: id, branchId: null })

    try {
      await mirrorToNeon({
        collection: 'services',
        recordId: id,
        op: 'delete',
        write: (db) => db.delete(services).where(eq(services.id, id)).then(() => {}),
      })
    } catch (mirrorErr) {
      console.error('mirrorToNeon threw unexpectedly', mirrorErr)
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
