import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { isBranchLocked } from '@/lib/auth/permissions'
import { writeAuditLog } from '@/lib/audit/log'
import { isNonEmptyString, isNonNegativeNumber, isNonNegativeInteger, isBoundedString } from '@/lib/validation'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { mapProductToRow } from '@/lib/db/mappers'
import { products } from '@/lib/db/schema'

export async function GET() {
  try {
    await requireCapability('inventory.catalog.manage')
    // Unfiltered on purpose: products are an org-wide catalog collection,
    // not branch-scoped (same reasoning as branches/suppliers).
    const snap = await getAdminFirestore().collection('products').get()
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
    if (!isBoundedString(body.sku)) {
      return NextResponse.json({ error: 'sku is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isBoundedString(body.category)) {
      return NextResponse.json({ error: 'category is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isNonNegativeNumber(body.unitCost)) {
      return NextResponse.json({ error: 'unitCost must be a non-negative number' }, { status: 400 })
    }
    if (!isNonNegativeNumber(body.price)) {
      return NextResponse.json({ error: 'price must be a non-negative number' }, { status: 400 })
    }
    if (!isNonNegativeNumber(body.reorderThreshold)) {
      return NextResponse.json({ error: 'reorderThreshold must be a non-negative number' }, { status: 400 })
    }
    if ('supplierId' in body && body.supplierId !== null && !isBoundedString(body.supplierId)) {
      return NextResponse.json({ error: 'supplierId must be a non-empty string of at most 500 characters, or null' }, { status: 400 })
    }
    // Branch + initial quantity: every product needs a real productStock row
    // to actually show up anywhere in Stock, so both are required at creation
    // (quantity may legitimately be 0 — "tracked here, none on hand yet" —
    // but the branch it's tracked at is not optional). This mirrors, and
    // deliberately does not replace, api/stock/movements/route.ts's own
    // restock path — that route stays the only way to add quantity to an
    // EXISTING product; this is only reachable once, at creation.
    if (!isBoundedString(body.branchId)) {
      return NextResponse.json({ error: 'branchId is required and must be at most 500 characters' }, { status: 400 })
    }
    if (!isNonNegativeInteger(body.quantity)) {
      return NextResponse.json({ error: 'quantity must be a non-negative integer' }, { status: 400 })
    }

    const db = getAdminFirestore()
    const sku = body.sku.trim()
    const branchId = body.branchId.trim()
    const quantity = body.quantity as number

    if (isBranchLocked(user.role) && branchId !== user.branchId) {
      return NextResponse.json({ error: 'Can only set initial stock for your own branch' }, { status: 403 })
    }
    const newProductRef = db.collection('products').doc()
    const stockRef = db.collection('productStock').doc(`${branchId}_${newProductRef.id}`)
    const movementRef = db.collection('stockMovements').doc()
    const productData = {
      name: body.name.trim(),
      sku,
      category: body.category.trim(),
      unitCost: body.unitCost,
      price: body.price,
      supplierId: isNonEmptyString(body.supplierId) ? body.supplierId : null,
      reorderThreshold: body.reorderThreshold,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    try {
      await db.runTransaction(async (tx) => {
        // Both reads before any write, per this project's standing Firestore
        // transaction rule.
        const skuSnap = await tx.get(db.collection('products').where('sku', '==', sku).limit(1))
        const branchSnap = await tx.get(db.collection('branches').doc(branchId))
        if (!skuSnap.empty) {
          throw new AuthError('A product with this SKU already exists', 409)
        }
        if (!branchSnap.exists) {
          throw new AuthError('branchId does not reference an existing branch', 400)
        }

        tx.set(newProductRef, productData)
        tx.set(stockRef, { branchId, productId: newProductRef.id, quantity, updatedAt: new Date() })
        // A zero-quantity creation still gets its productStock row (so the
        // product shows up in Stock at 0, not invisible until someone
        // restocks it) but writes no ledger entry — a delta of 0 is not a
        // real movement, and the immutable stockMovements log should only
        // ever record something that actually happened.
        if (quantity > 0) {
          tx.set(movementRef, {
            productId: newProductRef.id,
            branchId,
            type: 'restock',
            quantityDelta: quantity,
            resultingQuantity: quantity,
            reason: 'Initial stock at product creation',
            actorUid: user.uid,
            createdAt: new Date(),
            transferId: null,
          })
        }
      })
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    await writeAuditLog({ action: 'product_create', actorUid: user.uid, actorEmail: user.email, targetUid: newProductRef.id, branchId: null })
    if (quantity > 0) {
      await writeAuditLog({
        action: 'stock_adjust',
        actorUid: user.uid,
        actorEmail: user.email,
        targetUid: newProductRef.id,
        branchId,
        details: { type: 'restock', quantityDelta: quantity, reason: 'Initial stock at product creation' },
      })
    }

    try {
      await mirrorToNeon({
        collection: 'products',
        recordId: newProductRef.id,
        op: 'insert',
        write: (dbNeon) => dbNeon.insert(products).values(mapProductToRow(newProductRef.id, productData as never)).then(() => {}),
      })
    } catch (mirrorErr) {
      console.error('mirrorToNeon threw unexpectedly', mirrorErr)
    }

    return NextResponse.json({ id: newProductRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
