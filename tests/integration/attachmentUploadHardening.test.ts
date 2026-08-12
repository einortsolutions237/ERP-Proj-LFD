import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as postAttachment } from '@/app/api/attachments/route'
import { POST as postExpense } from '@/app/api/expenses/route'
import { POST as postLabOrder } from '@/app/api/lab-orders/route'
import { POST as postLabResult } from '@/app/api/lab-results/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedCustomer } from '../setup/fixtures'

// Phase 44a: upload-side hardening for the attachments route.
//  - H-2: POST /api/attachments must apply the same branch guard the GET
//    (download) route already has, so a branch-locked user can't attach a
//    file to another branch's record.
//  - M-5: the stored fileName and the storage path must not carry raw,
//    unsanitised user input (path separators, control chars, unbounded length).
//
// Same technique as attachmentBranchScoping.test.ts: no branch-locked role
// holds an attachment `manage` capability by default, so to exercise the
// upload guard against a real branch-locked role we grant branch_manager the
// two `manage` capabilities via the Phase 39 roleCapabilityOverrides mechanism
// (complete-replacement). Test-only use of that mechanism; not a claim about
// real-world default role capabilities.
describe('POST /api/attachments upload hardening (H-2 + M-5)', () => {
  let branchA: string
  let branchB: string
  let financeAdminCookie: string
  let branchManagerACookie: string
  let branchManagerBCookie: string
  let doctorCookie: string
  let expenseId: string
  let labResultId: string

  function jsonRequest(url: string, body: unknown) {
    return new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  }

  function uploadRequest(relatedCollection: string, relatedDocId: string, file: File) {
    const form = new FormData()
    form.set('relatedCollection', relatedCollection)
    form.set('relatedDocId', relatedDocId)
    form.set('file', file)
    return new Request('http://localhost/api/attachments', { method: 'POST', body: form })
  }

  const pdf = (name: string) => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], name, { type: 'application/pdf' })
  const jpg = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' })

  beforeAll(async () => {
    await resetEmulator()

    // Grant branch_manager both `manage` capabilities (complete-replacement).
    await getAdminFirestore()
      .collection('roleCapabilityOverrides')
      .doc('branch_manager')
      .set({ capabilities: ['accounting.expense.create', 'clinical.lab.results.enter'] })

    branchA = (await seedBranch('Upload Hardening Branch A')).id
    branchB = (await seedBranch('Upload Hardening Branch B')).id

    financeAdminCookie = (await seedStaff({ role: 'finance_admin', branchId: branchA, email: 'fa-uh@test.local' })).sessionCookie
    branchManagerACookie = (await seedStaff({ role: 'branch_manager', branchId: branchA, email: 'bm-a-uh@test.local' })).sessionCookie
    branchManagerBCookie = (await seedStaff({ role: 'branch_manager', branchId: branchB, email: 'bm-b-uh@test.local' })).sessionCookie
    doctorCookie = (await seedStaff({ role: 'doctor', branchId: branchA, email: 'doc-uh@test.local' })).sessionCookie

    // Expense in branch A (branchId derives from the recording finance_admin).
    const expenseRes = await withSession(financeAdminCookie, () =>
      postExpense(jsonRequest('http://localhost/api/expenses', { date: '2026-08-12', category: 'Supplies', amount: 60, description: 'Upload hardening expense' }))
    )
    expenseId = (await expenseRes.json()).id

    // labResults has no branchId field -> attachments get branchId: null.
    const customer = await seedCustomer({ name: 'Upload Hardening Customer', phone: '+1000000077' })
    const orderRes = await withSession(doctorCookie, () => postLabOrder(jsonRequest('http://localhost/api/lab-orders', { customerId: customer.id, testName: 'CBC' })))
    const labOrderId = (await orderRes.json()).id
    const resultRes = await withSession(doctorCookie, () =>
      postLabResult(jsonRequest('http://localhost/api/lab-results', { labOrderId, values: [{ parameter: 'WBC', value: '6.2', unit: 'K/uL' }] }))
    )
    labResultId = (await resultRes.json()).id
  })

  afterAll(async () => {
    await getAdminFirestore().collection('roleCapabilityOverrides').doc('branch_manager').delete()
  })

  // ---- H-2 ----
  it("rejects a branch-locked user attaching to another branch's record (same response as a non-existent doc)", async () => {
    const res = await withSession(branchManagerBCookie, () => postAttachment(uploadRequest('expenses', expenseId, pdf('receipt.pdf'))))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('relatedDocId does not reference an existing document')
    // And nothing was written.
    const created = await getAdminFirestore().collection('attachments').where('relatedDocId', '==', expenseId).get()
    expect(created.empty).toBe(true)
  })

  it('allows a branch-locked user to attach to their own branch record (positive control)', async () => {
    const res = await withSession(branchManagerACookie, () => postAttachment(uploadRequest('expenses', expenseId, pdf('own.pdf'))))
    expect(res.status).toBe(201)
  })

  it('allows a branch-locked user to attach to a null-branch record (labResults)', async () => {
    const res = await withSession(branchManagerBCookie, () => postAttachment(uploadRequest('labResults', labResultId, jpg('scan.jpg'))))
    expect(res.status).toBe(201)
  })

  // ---- M-5 ----
  it('strips path separators from the stored fileName and keeps them out of the storage path', async () => {
    const res = await withSession(branchManagerACookie, () => postAttachment(uploadRequest('expenses', expenseId, pdf('a/b/../evil.pdf'))))
    expect(res.status).toBe(201)
    const id = (await res.json()).id
    const doc = (await getAdminFirestore().collection('attachments').doc(id).get()).data()!
    // Storage path is server-generated: fixed prefix + attachmentRef.id, no filename.
    expect(doc.storagePath).toBe(`attachments/expenses/${expenseId}/${id}`)
    expect(doc.storagePath).not.toContain('evil')
    // Stored display name has no path separators or control chars.
    expect(doc.fileName).not.toContain('/')
    expect(doc.fileName).toBe('ab..evil.pdf')
  })

  it('caps an over-long fileName at 255 chars', async () => {
    const longName = 'x'.repeat(300) + '.pdf'
    const res = await withSession(branchManagerACookie, () => postAttachment(uploadRequest('expenses', expenseId, pdf(longName))))
    expect(res.status).toBe(201)
    const id = (await res.json()).id
    const doc = (await getAdminFirestore().collection('attachments').doc(id).get()).data()!
    expect(doc.fileName.length).toBeLessThanOrEqual(255)
  })
})
