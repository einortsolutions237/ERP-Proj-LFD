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
  let serviceId: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Idempotency Branch')
    branchId = branch.id
    const cashier = await seedStaff({ role: 'cashier', branchId, email: 'idem-cashier@test.local' })
    cashierCookie = cashier.sessionCookie
    const product = await seedProduct({ name: 'Idem Widget', price: 1000 })
    productId = product.id
    await seedProductStock({ branchId, productId, quantity: 1000 })
    // A service line has no stock ledger, so a sale of it writes only the sale
    // doc + the idempotency companion doc — no productStock / stockMovements.
    // The concurrency test uses it to race the two replays purely on the
    // idemRef lock (the M-1 mechanism), without the incidental contention a
    // shared productStock increment would add.
    const serviceRef = getAdminFirestore().collection('services').doc()
    await serviceRef.set({ name: 'Idem Service', price: 1000, active: true, createdAt: new Date() })
    serviceId = serviceRef.id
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

  function serviceSaleBody(clientIdempotencyKey: string) {
    return {
      lineItems: [{ type: 'service', itemId: serviceId, quantity: 1 }],
      payments: [{ method: 'cash', amount: 1000 }],
      clientIdempotencyKey,
    }
  }

  // NOTE ON RUNTIME: this test is deliberately slow (tens of seconds). Two
  // truly-concurrent transactions racing to claim the same idemRef make the
  // Firestore emulator return ABORTED to the loser, and the Admin SDK resolves
  // it via exponential-backoff retries (bounded at ~5 attempts, so it always
  // terminates — never hangs). Against production Firestore this is fast; the
  // emulator's contention handling is what's slow. The generous timeout below
  // absorbs that backoff. See task-2-report.md for the full write-up.
  it('two concurrent identical keyed POSTs commit exactly one sale and one saleIdempotency doc', async () => {
    const key = 'k-concurrent'

    const [resA, resB] = await Promise.all([
      withSession(cashierCookie, () => postSale(saleRequest(serviceSaleBody(key)))),
      withSession(cashierCookie, () => postSale(saleRequest(serviceSaleBody(key)))),
    ])
    const [bodyA, bodyB] = await Promise.all([resA.json(), resB.json()])

    // The M-1 invariant is what matters under true concurrency: no matter how
    // the two transactions interleave/retry, exactly ONE sale and ONE companion
    // doc exist for the key — never a duplicate (double-charge). One request
    // creates (201); the other either short-circuits to the existing sale (200)
    // after its read-lock forces an abort-retry that then sees the now-existing
    // companion doc, or — if the SDK exhausts its transaction retries — surfaces
    // a 500 (still fail-safe: no second sale is written). Both accepted; the
    // invariant below is the real assertion.
    const salesForKey = await getAdminFirestore().collection('sales').where('clientIdempotencyKey', '==', key).get()
    expect(salesForKey.docs).toHaveLength(1)
    const theSaleId = salesForKey.docs[0].id

    const companion = await getAdminFirestore().collection('saleIdempotency').doc(saleIdempotencyDocId(key)).get()
    expect(companion.exists).toBe(true)
    expect(companion.data()!.saleId).toBe(theSaleId)

    // Any request that returned a 2xx must point at that one sale.
    for (const [res, body] of [[resA, bodyA], [resB, bodyB]] as const) {
      if (res.status < 300) expect(body.id).toBe(theSaleId)
    }
    // The Admin SDK's transaction retries are bounded (~5 attempts), so this test
    // terminates deterministically — the timeout is a hang-guard, NOT a performance
    // budget. Observed runtime is 51-77s under emulator contention; sizing this near
    // that actual runtime is exactly what would cause a spurious CI flake, so it is
    // set well above (300000ms) with deliberate headroom.
  }, 300000)

  it('legacy fallback: a replay of a pre-cutover key (sale exists, no companion doc) returns 200 same id with no duplicate', async () => {
    // Simulate a sale created before saleIdempotency existed: a sales doc that
    // carries a clientIdempotencyKey but has NO companion doc.
    const key = 'legacy-key-pre-cutover'
    const legacyRef = getAdminFirestore().collection('sales').doc()
    await legacyRef.set({
      branchId,
      lineItems: [{ type: 'product', itemId: productId, name: 'Idem Widget', unitPrice: 1000, quantity: 1, lineTotal: 1000 }],
      subtotal: 1000,
      discountAmount: 0,
      taxAmount: 0,
      total: 1000,
      payments: [{ method: 'cash', amount: 1000, reference: null }],
      cashierUid: 'legacy-cashier',
      customerId: null,
      clientIdempotencyKey: key,
      voidedAt: null,
      voidedBy: null,
      voidReason: null,
      createdAt: new Date(),
    })

    // No companion doc exists for this key yet.
    const companionBefore = await getAdminFirestore().collection('saleIdempotency').doc(saleIdempotencyDocId(key)).get()
    expect(companionBefore.exists).toBe(false)

    const res = await withSession(cashierCookie, () => postSale(saleRequest(saleBody(key))))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.id).toBe(legacyRef.id)

    // No duplicate sale was created for the key.
    const salesForKey = await getAdminFirestore().collection('sales').where('clientIdempotencyKey', '==', key).get()
    expect(salesForKey.docs).toHaveLength(1)
    expect(salesForKey.docs[0].id).toBe(legacyRef.id)
  })

  it('a different clientIdempotencyKey creates a new, distinct sale with its own companion doc', async () => {
    const resA = await withSession(cashierCookie, () => postSale(saleRequest(saleBody('distinct-a'))))
    expect(resA.status).toBe(201)
    const bodyA = await resA.json()

    const resB = await withSession(cashierCookie, () => postSale(saleRequest(saleBody('distinct-b'))))
    expect(resB.status).toBe(201)
    const bodyB = await resB.json()

    expect(bodyB.id).not.toBe(bodyA.id)

    const companionB = await getAdminFirestore().collection('saleIdempotency').doc(saleIdempotencyDocId('distinct-b')).get()
    expect(companionB.exists).toBe(true)
    expect(companionB.data()!.saleId).toBe(bodyB.id)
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
