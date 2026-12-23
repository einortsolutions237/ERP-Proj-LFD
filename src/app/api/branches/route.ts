import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { isNonEmptyString, isBoundedString, MAX_STRING } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { mapBranchToRow } from '@/lib/db/mappers'
import { branches } from '@/lib/db/schema'

export async function GET() {
  try {
    await requireCapability('admin.branches.manage')
    // Unfiltered on purpose: branches don't carry a branchId field (a branch
    // document IS the branch), and branch admins need to see/manage every
    // branch, not just their own.
    const snap = await getAdminFirestore().collection('branches').get()
    return NextResponse.json(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}

export async function POST(request: Request) {
  try {
    await requireCapability('admin.branches.manage')
    const body = await request.json()

    if (!isBoundedString(body.name)) {
      return NextResponse.json({ error: 'name is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isBoundedString(body.address)) {
      return NextResponse.json({ error: 'address is required and must be at most 500 characters' }, { status: 400 })
    }
    if ('phone' in body && body.phone !== null && (typeof body.phone !== 'string' || body.phone.trim().length > MAX_STRING)) {
      return NextResponse.json({ error: 'phone must be a string of at most 500 characters, or null' }, { status: 400 })
    }

    const branchData = {
      name: body.name.trim(),
      address: body.address.trim(),
      phone: isNonEmptyString(body.phone) ? body.phone.trim() : null,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const docRef = await getAdminFirestore().collection('branches').add(branchData)

    try {
      await mirrorToNeon({
        collection: 'branches',
        recordId: docRef.id,
        op: 'insert',
        write: (db) => db.insert(branches).values(mapBranchToRow(docRef.id, branchData as never)).then(() => {}),
      })
    } catch (mirrorErr) {
      // mirrorToNeon's own contract is to never throw — this is defense in
      // depth only, so a regression there can never turn a successful
      // Firestore write into a failed response.
      console.error('mirrorToNeon threw unexpectedly', mirrorErr)
    }

    return NextResponse.json({ id: docRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
