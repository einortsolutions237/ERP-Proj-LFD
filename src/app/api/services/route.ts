import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { isNonEmptyString, isNonNegativeNumber, isPositiveInteger, isBoundedString, MAX_TEXT } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { mapServiceToRow } from '@/lib/db/mappers'
import { services } from '@/lib/db/schema'

export async function GET() {
  try {
    await requireCapability('inventory.catalog.manage')
    // Unfiltered on purpose: services are an org-wide catalog collection,
    // not branch-scoped (same reasoning as products/suppliers/branches).
    const snap = await getAdminFirestore().collection('services').get()
    return NextResponse.json(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCapability('inventory.catalog.manage')
    const body = await request.json()

    if (!isBoundedString(body.name)) {
      return NextResponse.json({ error: 'name is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isBoundedString(body.category)) {
      return NextResponse.json({ error: 'category is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isNonNegativeNumber(body.price)) {
      return NextResponse.json({ error: 'price must be a non-negative number' }, { status: 400 })
    }
    if (!isPositiveInteger(body.durationMinutes)) {
      return NextResponse.json({ error: 'durationMinutes must be an integer of at least 1' }, { status: 400 })
    }
    if ('description' in body && body.description !== null && (typeof body.description !== 'string' || body.description.trim().length > MAX_TEXT)) {
      return NextResponse.json({ error: 'description must be a string of at most 5000 characters, or null' }, { status: 400 })
    }

    const db = getAdminFirestore()

    const trimmedDescription = isNonEmptyString(body.description) ? body.description.trim() : null

    const serviceData = {
      name: body.name.trim(),
      category: body.category.trim(),
      price: body.price,
      durationMinutes: body.durationMinutes,
      description: trimmedDescription,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const docRef = await db.collection('services').add(serviceData)

    await writeAuditLog({ action: 'service_create', actorUid: user.uid, actorEmail: user.email, targetUid: docRef.id, branchId: null })

    try {
      await mirrorToNeon({
        collection: 'services',
        recordId: docRef.id,
        op: 'insert',
        write: (dbNeon) => dbNeon.insert(services).values(mapServiceToRow(docRef.id, serviceData as never)).then(() => {}),
      })
    } catch (mirrorErr) {
      console.error('mirrorToNeon threw unexpectedly', mirrorErr)
    }

    return NextResponse.json({ id: docRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
