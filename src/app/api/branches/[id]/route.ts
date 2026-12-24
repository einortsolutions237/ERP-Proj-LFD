import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { isNonEmptyString, isBoundedString, MAX_STRING } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { branches } from '@/lib/db/schema'

// Fields a caller is ever allowed to change via this endpoint. createdAt is
// immutable/derived server-side and must never be settable from the request
// body, no matter what the client sends. Note: unlike departments/staff,
// branches have no branchId field to scope against — a branch document IS
// the branch, so there is no cross-branch check here by design.
const EDITABLE_FIELDS = ['name', 'address', 'phone', 'active'] as const

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    await requireCapability('admin.branches.manage')
    const db = getAdminFirestore()
    const docRef = db.collection('branches').doc(id)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const body = await request.json()

    if ('name' in body && !isBoundedString(body.name)) {
      return NextResponse.json({ error: 'name must be a non-empty string of at most 500 characters' }, { status: 400 })
    }
    if ('address' in body && !isBoundedString(body.address)) {
      return NextResponse.json({ error: 'address must be a non-empty string of at most 500 characters' }, { status: 400 })
    }
    if ('phone' in body && body.phone !== null && (typeof body.phone !== 'string' || body.phone.trim().length > MAX_STRING)) {
      return NextResponse.json({ error: 'phone must be a string of at most 500 characters, or null' }, { status: 400 })
    }
    if ('active' in body && typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'active must be a boolean' }, { status: 400 })
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    for (const field of EDITABLE_FIELDS) {
      if (!(field in body)) continue
      if (field === 'name' || field === 'address') {
        updates[field] = body[field].trim()
      } else if (field === 'phone') {
        updates.phone = isNonEmptyString(body.phone) ? body.phone.trim() : null
      } else {
        updates[field] = body[field]
      }
    }
    await docRef.update(updates)

    try {
      await mirrorToNeon({
        collection: 'branches',
        recordId: id,
        op: 'update',
        write: (db) => db.update(branches).set(updates as never).where(eq(branches.id, id)).then(() => {}),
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
    await requireCapability('admin.branches.manage')
    const db = getAdminFirestore()
    const docRef = db.collection('branches').doc(id)
    const doc = await docRef.get()
    if (!doc.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const [staffSnap, departmentsSnap] = await Promise.all([
      db.collection('staff').where('branchId', '==', id).limit(1).get(),
      db.collection('departments').where('branchId', '==', id).limit(1).get(),
    ])
    if (!staffSnap.empty || !departmentsSnap.empty) {
      return NextResponse.json({ error: 'Cannot delete a branch that still has staff or departments assigned to it' }, { status: 409 })
    }

    await docRef.delete()

    try {
      await mirrorToNeon({
        collection: 'branches',
        recordId: id,
        op: 'delete',
        write: (db) => db.delete(branches).where(eq(branches.id, id)).then(() => {}),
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
