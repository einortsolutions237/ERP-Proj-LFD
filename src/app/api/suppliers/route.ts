import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { isNonEmptyString, isBoundedString, MAX_TEXT } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { mapSupplierToRow } from '@/lib/db/mappers'
import { suppliers } from '@/lib/db/schema'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Never trust a client-sent `contact` object wholesale — pull each sub-field
// out and validate it independently, same defensive posture as branches'
// flat fields.
function extractContactSource(body: Record<string, unknown>): Record<string, unknown> {
  if (!('contact' in body) || body.contact === null) return {}
  if (!isPlainObject(body.contact)) throw new Error('contact must be an object')
  return body.contact
}

function validateContactField(source: Record<string, unknown>, field: 'phone' | 'email' | 'address'): string | null {
  if (!(field in source) || source[field] === null || source[field] === undefined) return null
  if (!isBoundedString(source[field])) throw new Error(`contact.${field} must be a non-empty string of at most 500 characters, or null`)
  return (source[field] as string).trim()
}

export async function GET() {
  try {
    await requireCapability('inventory.suppliers.manage')
    // Unfiltered on purpose: suppliers are an org-wide catalog collection,
    // not branch-scoped (same reasoning as branches).
    const snap = await getAdminFirestore().collection('suppliers').get()
    return NextResponse.json(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCapability('inventory.suppliers.manage')
    const body = await request.json()

    if (!isBoundedString(body.name)) {
      return NextResponse.json({ error: 'name is required and must be at most 500 characters' }, { status: 400 })
    }

    let contact: { phone: string | null; email: string | null; address: string | null }
    try {
      const source = extractContactSource(body)
      contact = {
        phone: validateContactField(source, 'phone'),
        email: validateContactField(source, 'email'),
        address: validateContactField(source, 'address'),
      }
    } catch (validationErr) {
      return NextResponse.json({ error: (validationErr as Error).message }, { status: 400 })
    }

    if ('notes' in body && body.notes !== null && (typeof body.notes !== 'string' || body.notes.trim().length > MAX_TEXT)) {
      return NextResponse.json({ error: 'notes must be a string of at most 5000 characters, or null' }, { status: 400 })
    }
    const notes = isNonEmptyString(body.notes) ? body.notes.trim() : null

    const supplierData = {
      name: body.name.trim(),
      contact,
      notes,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const docRef = await getAdminFirestore().collection('suppliers').add(supplierData)

    await writeAuditLog({ action: 'supplier_create', actorUid: user.uid, actorEmail: user.email, targetUid: docRef.id, branchId: null })

    try {
      await mirrorToNeon({
        collection: 'suppliers',
        recordId: docRef.id,
        op: 'insert',
        write: (db) => db.insert(suppliers).values(mapSupplierToRow(docRef.id, supplierData as never)).then(() => {}),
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
