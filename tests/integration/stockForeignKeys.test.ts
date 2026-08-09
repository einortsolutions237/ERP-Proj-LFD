import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as transferPost } from '@/app/api/stock/transfer/route'
import { POST as movementPost } from '@/app/api/stock/movements/route'
import { resetEmulator, seedBranch, seedStaff, seedProduct } from '../setup/fixtures'

function req(body: unknown) {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('stock routes validate product & branch existence (M-10)', () => {
  let branchA: string, branchB: string, product: string, superCookie: string
  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('FK Branch A')).id
    branchB = (await seedBranch('FK Branch B')).id
    product = (await seedProduct({ name: 'FK Product', price: 100 })).id
    superCookie = (await seedStaff({ role: 'super_admin', branchId: branchA, email: 'fk-sa@test.local' })).sessionCookie
  })

  it('transfer to a nonexistent destination branch is rejected 400', async () => {
    const res = await withSession(superCookie, () =>
      transferPost(req({ productId: product, sourceBranchId: branchA, destBranchId: 'no-such-branch', quantity: 1 }))
    )
    expect(res.status).toBe(400)
  })
  it('transfer of a nonexistent product is rejected 400', async () => {
    const res = await withSession(superCookie, () =>
      transferPost(req({ productId: 'no-such-product', sourceBranchId: branchA, destBranchId: branchB, quantity: 1 }))
    )
    expect(res.status).toBe(400)
  })
  it('movement for a nonexistent branch is rejected 400', async () => {
    const res = await withSession(superCookie, () =>
      movementPost(req({ productId: product, branchId: 'no-such-branch', type: 'restock', quantityDelta: 5 }))
    )
    expect(res.status).toBe(400)
  })
  it('movement for a nonexistent product is rejected 400', async () => {
    const res = await withSession(superCookie, () =>
      movementPost(req({ productId: 'no-such-product', branchId: branchA, type: 'restock', quantityDelta: 5 }))
    )
    expect(res.status).toBe(400)
  })
  it('a valid restock still succeeds (regression)', async () => {
    const res = await withSession(superCookie, () =>
      movementPost(req({ productId: product, branchId: branchA, type: 'restock', quantityDelta: 5 }))
    )
    expect(res.status).toBe(201)
  })
  it('a valid transfer still succeeds (regression)', async () => {
    const res = await withSession(superCookie, () =>
      transferPost(req({ productId: product, sourceBranchId: branchA, destBranchId: branchB, quantity: 2 }))
    )
    expect(res.status).toBe(201)
  })
})
