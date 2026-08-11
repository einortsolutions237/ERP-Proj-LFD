import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

// Imported after mockNextHeaders() registers the vi.mock (Vitest hoists vi.mock).
import { POST as postSale } from '@/app/api/sales/route'
import { POST as postFulfill } from '@/app/api/pending-deliveries/[id]/fulfill/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedProduct, seedProductStock, seedCustomer } from '../setup/fixtures'

describe('POST /api/pending-deliveries/[id]/fulfill — decrements stock (H-3b)', () => {
  let branchId: string
  let cashierCookie: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Test Branch')
    branchId = branch.id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'cashier@test.local' })
    cashierCookie = cashier.sessionCookie
    const customer = await seedCustomer({ name: 'Backorder Customer', phone: '+000111333' })
    customerId = customer.id
  })

  function saleRequest(body: unknown) {
    return new Request('http://localhost/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  function fulfillRequest() {
    return new Request('http://localhost/api/pending-deliveries/x/fulfill', { method: 'POST' })
  }

  // Seed low stock, POST an over-quantity sale → creates a pendingDeliveries doc.
  // Returns { productId, saleId, deliveryId, quantityOwed, stockBefore } — stock is 0 after the sale.
  async function buildBackorder(input: { name: string; stock: number; quantity: number; price: number }) {
    const db = getAdminFirestore()
    const product = await seedProduct({ name: input.name, price: input.price })
    await seedProductStock({ branchId, productId: product.id, quantity: input.stock })

    const res = await withSession(cashierCookie, () =>
      postSale(
        saleRequest({
          lineItems: [{ type: 'product', itemId: product.id, quantity: input.quantity }],
          payments: [{ method: 'cash', amount: input.price * input.quantity }],
          customerId,
        })
      )
    )
    expect(res.status).toBe(201)
    const saleBody = await res.json()

    const pending = await db.collection('pendingDeliveries').where('saleId', '==', saleBody.id).get()
    expect(pending.docs).toHaveLength(1)
    const deliveryId = pending.docs[0].id
    const quantityOwed = pending.docs[0].data().quantityOwed as number

    // Stock is 0 after backordered sale; simulate replenishment before fulfilment.
    await seedProductStock({ branchId, productId: product.id, quantity: quantityOwed + 3 })
    const stockDoc = await db.collection('productStock').doc(`${branchId}_${product.id}`).get()
    const stockBefore = stockDoc.data()!.quantity as number

    return { productId: product.id, saleId: saleBody.id as string, deliveryId, quantityOwed, stockBefore }
  }

  it('fulfilling a pending delivery decrements stock by quantityOwed and writes a delivery_fulfillment movement', async () => {
    const db = getAdminFirestore()
    const { productId, saleId, deliveryId, quantityOwed, stockBefore } = await buildBackorder({
      name: 'Fulfil Widget',
      stock: 3,
      quantity: 5,
      price: 500,
    })

    const res = await withSession(cashierCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) }))
    expect(res.status).toBe(200)

    const stockAfter = await db.collection('productStock').doc(`${branchId}_${productId}`).get()
    expect(stockAfter.data()!.quantity).toBe(stockBefore - quantityOwed)

    const movements = await db
      .collection('stockMovements')
      .where('saleId', '==', saleId)
      .where('type', '==', 'delivery_fulfillment')
      .get()
    expect(movements.docs).toHaveLength(1)
    const movement = movements.docs[0].data()
    expect(movement.quantityDelta).toBe(-quantityOwed)
    expect(movement.saleId).toBe(saleId)
    expect(movement.resultingQuantity).toBe(stockBefore - quantityOwed)

    const delivery = await db.collection('pendingDeliveries').doc(deliveryId).get()
    expect(delivery.data()!.status).toBe('fulfilled')
  })

  it('fulfilling a delivery whose parent sale is voided is rejected 409 with stock untouched and delivery still pending', async () => {
    const db = getAdminFirestore()
    const { productId, saleId, deliveryId, stockBefore } = await buildBackorder({
      name: 'Voided-sale Widget',
      stock: 2,
      quantity: 4,
      price: 500,
    })

    // Void the parent sale directly (the defensive re-check must catch this).
    await db.collection('sales').doc(saleId).update({ voidedAt: new Date(), voidedBy: 'test-voider', voidReason: 'test' })

    const res = await withSession(cashierCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) }))
    expect(res.status).toBe(409)

    const stockAfter = await db.collection('productStock').doc(`${branchId}_${productId}`).get()
    expect(stockAfter.data()!.quantity).toBe(stockBefore) // untouched

    const delivery = await db.collection('pendingDeliveries').doc(deliveryId).get()
    expect(delivery.data()!.status).toBe('pending')

    const movements = await db.collection('stockMovements').where('saleId', '==', saleId).where('type', '==', 'delivery_fulfillment').get()
    expect(movements.empty).toBe(true)
  })

  it('over-fulfilment (partial restock < quantityOwed) is rejected 409 with stock/delivery untouched and no movement written', async () => {
    const db = getAdminFirestore()
    // stock 2, quantity 5 → quantityTaken 2, quantityOwed 3, stock 0 after sale.
    const { productId, saleId, deliveryId, quantityOwed } = await buildBackorder({
      name: 'Under-restock Widget',
      stock: 2,
      quantity: 5,
      price: 500,
    })

    // Replenish to LESS than quantityOwed — a partial restock. Fulfilling would drive
    // productStock negative (resultingQuantity < 0), which the FIX 1 guard must reject.
    const partial = quantityOwed - 1
    expect(partial).toBeGreaterThanOrEqual(0)
    await seedProductStock({ branchId, productId, quantity: partial })

    const res = await withSession(cashierCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) }))
    expect(res.status).toBe(409)

    // productStock is unchanged — the decrement never ran.
    const stockAfter = await db.collection('productStock').doc(`${branchId}_${productId}`).get()
    expect(stockAfter.data()!.quantity).toBe(partial)

    // The delivery stays pending.
    const delivery = await db.collection('pendingDeliveries').doc(deliveryId).get()
    expect(delivery.data()!.status).toBe('pending')

    // No delivery_fulfillment movement was written.
    const movements = await db.collection('stockMovements').where('saleId', '==', saleId).where('type', '==', 'delivery_fulfillment').get()
    expect(movements.empty).toBe(true)
  })

  it('fulfilling an already-fulfilled delivery is rejected 409', async () => {
    const { deliveryId } = await buildBackorder({ name: 'Twice Widget', stock: 1, quantity: 3, price: 500 })

    const first = await withSession(cashierCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) }))
    expect(first.status).toBe(200)

    const second = await withSession(cashierCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) }))
    expect(second.status).toBe(409)
  })
})
