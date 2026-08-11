import { NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { isBranchLocked } from '@/lib/auth/permissions'
import { writeAuditLog } from '@/lib/audit/log'
import type { Sale } from '@/lib/types/sale'

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const user = await requireCapability('pos.sale.void')
    const body = await request.json()

    if (!isNonEmptyString(body.reason)) {
      return NextResponse.json({ error: 'reason is required' }, { status: 400 })
    }
    const reason = body.reason.trim()

    const db = getAdminFirestore()
    const saleRef = db.collection('sales').doc(id)

    let result: { sale: Sale; reversalMovements: { productId: string; branchId: string; quantityDelta: number }[] }

    try {
      result = await db.runTransaction(async (tx) => {
        // ---- READS (must all happen before any writes) ----
        const saleSnap = await tx.get(saleRef)
        // Read ALL of this sale's stock movements (not just type:'sale') so the reversal
        // restores the full decrement footprint — including any delivery_fulfillment
        // movement a later backorder fulfilment wrote. Single-field where('saleId') needs
        // no composite index. The 'void' movements themselves are filtered out in code.
        const saleMovementsSnap = await tx.get(db.collection('stockMovements').where('saleId', '==', id))
        // Read the sale's pending deliveries so still-pending ones can be cancelled below.
        const pendingSnap = await tx.get(db.collection('pendingDeliveries').where('saleId', '==', id))

        if (!saleSnap.exists) {
          throw new AuthError('Sale not found', 404)
        }
        const sale = saleSnap.data() as Sale

        if (sale.voidedAt) {
          throw new AuthError('Sale has already been voided', 409)
        }

        if (isBranchLocked(user.role) && sale.branchId !== user.branchId) {
          throw new AuthError('Can only void sales for your own branch', 403)
        }

        // ---- WRITES ----
        tx.update(saleRef, {
          voidedAt: new Date(),
          voidedBy: user.uid,
          voidReason: reason,
        })

        // A backordered product has BOTH a 'sale' and a 'delivery_fulfillment' decrement
        // for the SAME {branchId, productId}. Aggregate the restore delta per productStock
        // doc and issue exactly one increment per doc after the loop — never rely on two
        // FieldValue.increment writes to the same doc in one transaction composing.
        const reversalMovements: { productId: string; branchId: string; quantityDelta: number }[] = []
        const stockRestores = new Map<string, { branchId: string; productId: string; delta: number }>()
        for (const movementDoc of saleMovementsSnap.docs) {
          const movement = movementDoc.data()
          // Reverse only the decrement movements this sale created (its original 'sale'
          // decrement plus any 'delivery_fulfillment' decrement); never re-reverse a prior
          // 'void' movement. (A once-void guarantee means none exist yet, but filter defensively.)
          if (movement.type !== 'sale' && movement.type !== 'delivery_fulfillment') continue
          const productId = movement.productId as string
          const branchId = movement.branchId as string
          const restoreQuantity = -(movement.quantityDelta as number) // original delta is negative; negate to restore

          const key = `${branchId}_${productId}`
          const prev = stockRestores.get(key)
          stockRestores.set(key, { branchId, productId, delta: (prev?.delta ?? 0) + restoreQuantity })

          // No resultingQuantity on a void movement — a void's always-positive delta can
          // never trip the low-stock crossing (TD-2's reasoning); onLowStock falls back
          // gracefully when the field is absent. One void movement per original decrement.
          const voidMovementRef = db.collection('stockMovements').doc()
          tx.set(voidMovementRef, {
            productId,
            branchId,
            type: 'void',
            quantityDelta: restoreQuantity,
            reason: null,
            actorUid: user.uid,
            createdAt: new Date(),
            transferId: null,
            saleId: id,
          })

          reversalMovements.push({ productId, branchId, quantityDelta: restoreQuantity })
        }

        // Exactly one increment per unique productStock doc (aggregated above).
        for (const { branchId, productId, delta } of stockRestores.values()) {
          tx.set(
            db.collection('productStock').doc(`${branchId}_${productId}`),
            { branchId, productId, quantity: FieldValue.increment(delta), updatedAt: new Date() },
            { merge: true }
          )
        }

        // Cancel any still-pending deliveries for this sale. A fulfilled delivery's stock
        // was already reversed above via its delivery_fulfillment movement, so leave its
        // status untouched.
        for (const dDoc of pendingSnap.docs) {
          if (dDoc.data().status === 'pending') tx.update(dDoc.ref, { status: 'cancelled' })
        }

        return { sale, reversalMovements }
      })
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    await writeAuditLog({
      action: 'sale_void',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: id,
      branchId: result.sale.branchId,
      details: {
        originalTotal: result.sale.total,
        originalLineItems: result.sale.lineItems,
        reason,
        reversalMovements: result.reversalMovements,
      },
    })

    return NextResponse.json({ ok: true }, { status: 200 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
