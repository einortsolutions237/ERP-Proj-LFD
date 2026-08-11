import { NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { isBranchLocked } from '@/lib/auth/permissions'
import { writeAuditLog } from '@/lib/audit/log'
import type { PendingDelivery } from '@/lib/types/pendingDelivery'

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const user = await requireCapability('pos.delivery.fulfill')

    const db = getAdminFirestore()
    const deliveryRef = db.collection('pendingDeliveries').doc(id)

    let delivery: PendingDelivery

    try {
      delivery = await db.runTransaction(async (tx) => {
        // READS first (Firestore transactions require all reads before any write).
        const snap = await tx.get(deliveryRef)
        if (!snap.exists) {
          throw new AuthError('Pending delivery not found', 404)
        }
        const data = snap.data() as PendingDelivery

        // Defensive re-check: a delivery whose parent sale was voided must not be fulfilled.
        const saleSnap = await tx.get(db.collection('sales').doc(data.saleId))
        const stockRef = db.collection('productStock').doc(`${data.branchId}_${data.productId}`)
        const stockSnap = await tx.get(stockRef)

        if (isBranchLocked(user.role) && data.branchId !== user.branchId) {
          throw new AuthError('Can only fulfill pending deliveries for your own branch', 403)
        }
        if (data.status === 'fulfilled') {
          throw new AuthError('This delivery has already been fulfilled', 409)
        }
        if (data.status === 'cancelled') {
          throw new AuthError('This delivery has been cancelled', 409)
        }
        if (!saleSnap.exists) {
          throw new AuthError('Parent sale not found', 409)
        }
        if (saleSnap.data()!.voidedAt) {
          throw new AuthError('Cannot fulfill a delivery for a voided sale', 409)
        }

        const currentQuantity = (stockSnap.data()?.quantity as number | undefined) ?? 0
        const resultingQuantity = currentQuantity - data.quantityOwed
        // Full-quantity-only fulfilment (Phase 18 design; partial is Phase 18.1). A partial
        // restock (< quantityOwed) must never drive productStock negative — that would break
        // the Math.min(currentQuantity, pl.quantity) invariant in api/sales/route.ts. Same
        // guard the sibling decrement paths (stock/movements, stock/transfer) already carry.
        if (resultingQuantity < 0) {
          throw new AuthError('Insufficient stock at this branch to fulfil this delivery', 409)
        }

        // WRITES: flip status, decrement the (now-replenished) stock, and record the movement.
        tx.update(deliveryRef, {
          status: 'fulfilled',
          fulfilledBy: user.uid,
          fulfilledAt: new Date(),
        })
        tx.set(
          stockRef,
          {
            branchId: data.branchId,
            productId: data.productId,
            quantity: FieldValue.increment(-data.quantityOwed),
            updatedAt: new Date(),
          },
          { merge: true }
        )
        tx.set(db.collection('stockMovements').doc(), {
          productId: data.productId,
          branchId: data.branchId,
          type: 'delivery_fulfillment',
          quantityDelta: -data.quantityOwed,
          resultingQuantity,
          reason: null,
          actorUid: user.uid,
          createdAt: new Date(),
          transferId: null,
          saleId: data.saleId,
        })

        return { ...data, id: snap.id }
      })
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    await writeAuditLog({
      action: 'pending_delivery_fulfilled',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: delivery.customerId,
      branchId: delivery.branchId,
      details: { saleId: delivery.saleId, productId: delivery.productId, quantityOwed: delivery.quantityOwed },
    })

    return NextResponse.json({ ok: true }, { status: 200 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
