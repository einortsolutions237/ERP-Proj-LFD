import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

// Imported after mockNextHeaders() registers the vi.mock (Vitest hoists vi.mock).
import { POST as postSale } from '@/app/api/sales/route'
import { POST as postFulfill } from '@/app/api/pending-deliveries/[id]/fulfill/route'
import { POST as postVoid } from '@/app/api/sales/[id]/void/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedProduct, seedProductStock, seedCustomer } from '../setup/fixtures'

describe('POST /api/sales/[id]/void — cancels pending deliveries + reverses fulfilment (H-3a)', () => {
  let branchId: string
  let adminCookie: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Test Branch')
    branchId = branch.id
    const admin = await seedStaff({ role: 'super_admin', branchId, email: 'sa@test.local' })
    adminCookie = admin.sessionCookie
    const customer = await seedCustomer({ name: 'Backorder Customer', phone: '+000222444' })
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

  function voidRequest(reason: string) {
    return new Request('http://localhost/api/sales/x/void', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    })
  }

  // Seed low stock, POST an over-quantity sale → creates a pendingDeliveries doc.
  async function buildBackorder(input: { name: string; stock: number; quantity: number; price: number }) {
    const db = getAdminFirestore()
    const product = await seedProduct({ name: input.name, price: input.price })
    await seedProductStock({ branchId, productId: product.id, quantity: input.stock })

    const res = await withSession(adminCookie, () =>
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

    return { productId: product.id, saleId: saleBody.id as string, deliveryId, quantityOwed }
  }

  it('voiding a sale with a still-pending delivery cancels that delivery', async () => {
    const db = getAdminFirestore()
    const { saleId, deliveryId } = await buildBackorder({ name: 'Pending Widget', stock: 3, quantity: 5, price: 500 })

    const res = await withSession(adminCookie, () =>
      postVoid(voidRequest('voiding a backorder'), { params: Promise.resolve({ id: saleId }) })
    )
    expect(res.status).toBe(200)

    const delivery = await db.collection('pendingDeliveries').doc(deliveryId).get()
    expect(delivery.data()!.status).toBe('cancelled')
  })

  it('fulfil-then-void restores stock by BOTH the sale and delivery_fulfillment quantities and writes a void movement per decrement', async () => {
    const db = getAdminFirestore()
    // Trace (all one product, so both decrements target the SAME productStock doc —
    // this is the per-doc aggregation case):
    //   seed stock 3, sale quantity 5 → quantityTaken 3 ('sale' delta -3), quantityOwed 2, stock 0.
    //   replenish to quantityOwed+3 = 5.
    //   fulfil → decrements by 2 ('delivery_fulfillment' delta -2), stock 3.
    //   void → restores 3 + 2 = 5 (the FULL original sale quantity), stock 3 + 5 = 8.
    const { productId, saleId, deliveryId, quantityOwed } = await buildBackorder({
      name: 'Fulfil-Void Widget',
      stock: 3,
      quantity: 5,
      price: 500,
    })

    // Replenish enough to fulfil, then fulfil (decrements stock by quantityOwed,
    // writes a delivery_fulfillment movement).
    await seedProductStock({ branchId, productId, quantity: quantityOwed + 3 })
    const fulfilRes = await withSession(adminCookie, () =>
      postFulfill(fulfillRequest(), { params: Promise.resolve({ id: deliveryId }) })
    )
    expect(fulfilRes.status).toBe(200)

    const stockBeforeVoid = (await db.collection('productStock').doc(`${branchId}_${productId}`).get()).data()!.quantity as number
    expect(stockBeforeVoid).toBe(3)

    const res = await withSession(adminCookie, () =>
      postVoid(voidRequest('void after fulfilment'), { params: Promise.resolve({ id: saleId }) })
    )
    expect(res.status).toBe(200)

    // Full original sale quantity (5) restored — proves both decrements were reversed AND
    // that two increments to the same productStock doc composed (per-doc aggregation).
    const stockAfterVoid = (await db.collection('productStock').doc(`${branchId}_${productId}`).get()).data()!.quantity as number
    expect(stockAfterVoid).toBe(8) // stockBeforeVoid 3 + full original quantity 5

    // A 'void' movement was written for each reversed decrement (sale + delivery_fulfillment = 2).
    const voidMovements = await db.collection('stockMovements').where('saleId', '==', saleId).where('type', '==', 'void').get()
    expect(voidMovements.docs).toHaveLength(2)
    for (const v of voidMovements.docs) {
      expect((v.data().quantityDelta as number)).toBeGreaterThan(0)
    }

    // The fulfilled delivery is left alone (only still-'pending' deliveries are cancelled).
    const delivery = await db.collection('pendingDeliveries').doc(deliveryId).get()
    expect(delivery.data()!.status).toBe('fulfilled')
  })

  it('multi-product: a single sale backordering TWO products, both fulfilled then voided, restores BOTH to full original quantities', async () => {
    const db = getAdminFirestore()
    // Exercises the different-`${branchId}_${productId}`-key path of the void route's
    // per-doc aggregation Map (the single-product same-key path is covered above).
    // Multi-branch is unreachable for one sale, so only multi-product needs coverage.
    //   Product A: stock 3, qty 5 → taken 3 ('sale' -3), owed 2. Replenish to 5, fulfil → -2, stock 3. Void restores full 5 → 8.
    //   Product B: stock 1, qty 4 → taken 1 ('sale' -1), owed 3. Replenish to 6, fulfil → -3, stock 3. Void restores full 4 → 7.
    const productA = await seedProduct({ name: 'Multi-void A', price: 500 })
    const productB = await seedProduct({ name: 'Multi-void B', price: 300 })
    await seedProductStock({ branchId, productId: productA.id, quantity: 3 })
    await seedProductStock({ branchId, productId: productB.id, quantity: 1 })

    const saleRes = await withSession(adminCookie, () =>
      postSale(
        saleRequest({
          lineItems: [
            { type: 'product', itemId: productA.id, quantity: 5 },
            { type: 'product', itemId: productB.id, quantity: 4 },
          ],
          payments: [{ method: 'cash', amount: 5 * 500 + 4 * 300 }],
          customerId,
        })
      )
    )
    expect(saleRes.status).toBe(201)
    const saleId = (await saleRes.json()).id as string

    // Two pending deliveries — one per product. Map each to its product.
    const pending = await db.collection('pendingDeliveries').where('saleId', '==', saleId).get()
    expect(pending.docs).toHaveLength(2)
    const byProduct = new Map(pending.docs.map((d) => [d.data().productId as string, d.id]))
    const deliveryA = byProduct.get(productA.id)!
    const deliveryB = byProduct.get(productB.id)!
    expect(deliveryA).toBeTruthy()
    expect(deliveryB).toBeTruthy()

    // Replenish both above their owed amount, then fulfil both.
    await seedProductStock({ branchId, productId: productA.id, quantity: 5 })
    await seedProductStock({ branchId, productId: productB.id, quantity: 6 })
    for (const id of [deliveryA, deliveryB]) {
      const r = await withSession(adminCookie, () => postFulfill(fulfillRequest(), { params: Promise.resolve({ id }) }))
      expect(r.status).toBe(200)
    }

    const stockA_beforeVoid = (await db.collection('productStock').doc(`${branchId}_${productA.id}`).get()).data()!.quantity as number
    const stockB_beforeVoid = (await db.collection('productStock').doc(`${branchId}_${productB.id}`).get()).data()!.quantity as number
    expect(stockA_beforeVoid).toBe(3) // 5 - owed 2
    expect(stockB_beforeVoid).toBe(3) // 6 - owed 3

    const res = await withSession(adminCookie, () =>
      postVoid(voidRequest('void multi-product backorder'), { params: Promise.resolve({ id: saleId }) })
    )
    expect(res.status).toBe(200)

    // Each product restored by its FULL original sale quantity (A: +5, B: +4) — proves
    // the per-doc aggregation keyed both distinct productStock docs independently.
    const stockA_afterVoid = (await db.collection('productStock').doc(`${branchId}_${productA.id}`).get()).data()!.quantity as number
    const stockB_afterVoid = (await db.collection('productStock').doc(`${branchId}_${productB.id}`).get()).data()!.quantity as number
    expect(stockA_afterVoid).toBe(8) // 3 + full original 5
    expect(stockB_afterVoid).toBe(7) // 3 + full original 4
  })

  it('regression: voiding a normal fully-stocked sale restores stock by the sale movement only, no pending rows', async () => {
    const db = getAdminFirestore()
    const product = await seedProduct({ name: 'Stocked Widget', price: 1000 })
    await seedProductStock({ branchId, productId: product.id, quantity: 10 })

    const saleRes = await withSession(adminCookie, () =>
      postSale(
        saleRequest({ lineItems: [{ type: 'product', itemId: product.id, quantity: 2 }], payments: [{ method: 'cash', amount: 2000 }] })
      )
    )
    expect(saleRes.status).toBe(201)
    const saleBody = await saleRes.json()

    const stockAfterSale = (await db.collection('productStock').doc(`${branchId}_${product.id}`).get()).data()!.quantity as number
    expect(stockAfterSale).toBe(8)

    const res = await withSession(adminCookie, () =>
      postVoid(voidRequest('void normal sale'), { params: Promise.resolve({ id: saleBody.id }) })
    )
    expect(res.status).toBe(200)

    const stockAfterVoid = (await db.collection('productStock').doc(`${branchId}_${product.id}`).get()).data()!.quantity as number
    expect(stockAfterVoid).toBe(10)

    const pending = await db.collection('pendingDeliveries').where('saleId', '==', saleBody.id).get()
    expect(pending.empty).toBe(true)

    const voidMovements = await db.collection('stockMovements').where('saleId', '==', saleBody.id).where('type', '==', 'void').get()
    expect(voidMovements.docs).toHaveLength(1)
  })
})
