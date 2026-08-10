import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

// Imported after mockNextHeaders() registers the vi.mock — Vitest hoists
// vi.mock calls automatically, but the import is kept below the call for
// readability of intent.
import { POST as postSale } from '@/app/api/sales/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { saleIdempotencyDocId } from '@/lib/idempotency'
import { resetEmulator, seedBranch, seedStaff, seedProduct, seedProductStock } from '../setup/fixtures'

describe('POST /api/sales — atomic idempotency via saleIdempotency companion doc (M-1)', () => {
  let branchId: string
  let cashierCookie: string
  let productId: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Idempotency Branch')
    branchId = branch.id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'idem-cashier@test.local' })
    cashierCookie = cashier.sessionCookie
    const product = await seedProduct({ name: 'Idem Widget', price: 1000 })
    productId = product.id
    await seedProductStock({ branchId, productId, quantity: 100 })
  })

  function saleRequest(body: unknown) {
    return new Request('http://localhost/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  function saleBody(clientIdempotencyKey?: string) {
    return {
      lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
      payments: [{ method: 'cash', amount: 1000 }],
      ...(clientIdempotencyKey ? { clientIdempotencyKey } : {}),
    }
  }

  it('replaying the same clientIdempotencyKey returns 200 with the same id and writes exactly one sale + one saleIdempotency doc', async () => {
    const key = 'k1'

    const first = await withSession(cashierCookie, () => postSale(saleRequest(saleBody(key))))
    expect(first.status).toBe(201)
    const firstBody = await first.json()

    const second = await withSession(cashierCookie, () => postSale(saleRequest(saleBody(key))))
    expect(second.status).toBe(200)
    const secondBody = await second.json()
    expect(secondBody.id).toBe(firstBody.id)

    // Exactly one sale carries this key.
    const salesForKey = await getAdminFirestore().collection('sales').where('clientIdempotencyKey', '==', key).get()
    expect(salesForKey.docs).toHaveLength(1)
    expect(salesForKey.docs[0].id).toBe(firstBody.id)

    // Exactly one companion doc exists, at the hashed id, pointing back at the sale.
    const companionId = saleIdempotencyDocId(key)
    const companion = await getAdminFirestore().collection('saleIdempotency').doc(companionId).get()
    expect(companion.exists).toBe(true)
    expect(companion.data()!.saleId).toBe(firstBody.id)
    expect(companion.data()!.clientIdempotencyKey).toBe(key)

    const allCompanions = await getAdminFirestore().collection('saleIdempotency').get()
    const forThisKey = allCompanions.docs.filter((d) => d.data().clientIdempotencyKey === key)
    expect(forThisKey).toHaveLength(1)
  })

  it('a different clientIdempotencyKey creates a new, distinct sale', async () => {
    const firstBodyRes = await withSession(cashierCookie, () => postSale(saleRequest(saleBody('k1-again-existing'))))
    expect(firstBodyRes.status).toBe(201)
    const firstJson = await firstBodyRes.json()

    const res = await withSession(cashierCookie, () => postSale(saleRequest(saleBody('k2'))))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.id).not.toBe(firstJson.id)

    const companion = await getAdminFirestore().collection('saleIdempotency').doc(saleIdempotencyDocId('k2')).get()
    expect(companion.exists).toBe(true)
    expect(companion.data()!.saleId).toBe(body.id)
  })

  it('a sale without a clientIdempotencyKey succeeds (201) and writes no saleIdempotency doc', async () => {
    const companionsBefore = (await getAdminFirestore().collection('saleIdempotency').get()).size

    const res = await withSession(cashierCookie, () => postSale(saleRequest(saleBody())))
    expect(res.status).toBe(201)
    const body = await res.json()

    const saleDoc = await getAdminFirestore().collection('sales').doc(body.id).get()
    expect(saleDoc.exists).toBe(true)
    expect(saleDoc.data()!.clientIdempotencyKey).toBeNull()

    const companionsAfter = (await getAdminFirestore().collection('saleIdempotency').get()).size
    expect(companionsAfter).toBe(companionsBefore)
  })
})
