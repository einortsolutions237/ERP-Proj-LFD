import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { GET as getTreatmentPlans, POST as postTreatmentPlan } from '@/app/api/treatment-plans/route'
import { PATCH as patchTreatmentPlan } from '@/app/api/treatment-plans/[planId]/route'
import { POST as postTreatmentPayment } from '@/app/api/treatment-plans/[planId]/payments/route'
import { DELETE as deleteCustomer } from '@/app/api/customers/[id]/route'
import { POST as postSale } from '@/app/api/sales/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedCustomer, seedTreatment, seedProduct, seedProductStock } from '../setup/fixtures'

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

describe('POST /api/treatment-plans — create', () => {
  let branchId: string
  let customerId: string
  let treatmentId: string
  let doctorCookie: string
  let cashierCookie: string
  let branchManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Plan Branch')).id
    customerId = (await seedCustomer({ name: 'Jane Patient', phone: '555-0100' })).id
    const doctor = await seedStaff({ role: 'doctor', branchId, email: 'doctor-plans@test.local' })
    doctorCookie = doctor.sessionCookie
    treatmentId = (await seedTreatment({ customerId, doctorUid: doctor.uid, branchId })).id
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-plans@test.local' })).sessionCookie
    branchManagerCookie = (await seedStaff({ role: 'branch_manager', branchId, email: 'bm-plans@test.local' })).sessionCookie
  })

  it('a doctor can create a plan with a positive totalCost', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 400000 }))
    )
    expect(res.status).toBe(201)
    const body = await res.json()

    const planDoc = await getAdminFirestore().collection('treatmentPlans').doc(body.id).get()
    expect(planDoc.exists).toBe(true)
    const plan = planDoc.data()!
    expect(plan.totalCost).toBe(400000)
    expect(plan.amountPaid).toBe(0)
    expect(plan.firstPaymentAt).toBeNull()
    expect(plan.status).toBe('active')
    expect(plan.customerId).toBe(customerId)
  })

  it('a cashier can also create a plan, and can optionally link a treatmentId', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 150000, treatmentId }))
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(body.id).get()).data()!
    expect(plan.treatmentId).toBe(treatmentId)
  })

  it('rejects a role without clinical.treatmentPlan.manage (branch_manager)', async () => {
    const res = await withSession(branchManagerCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 100000 }))
    )
    expect(res.status).toBe(403)
  })

  it('rejects a non-positive totalCost', async () => {
    for (const badCost of [0, -5, 'a lot']) {
      const res = await withSession(doctorCookie, () =>
        postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: badCost }))
      )
      expect(res.status).toBe(400)
    }
  })

  it('rejects a customerId that does not reference an existing customer', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId: 'does-not-exist', totalCost: 100000 }))
    )
    expect(res.status).toBe(400)
  })

  it('rejects a treatmentId that does not belong to the given customer', async () => {
    const otherCustomerId = (await seedCustomer({ name: 'Other Patient', phone: '555-0199' })).id
    const res = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId: otherCustomerId, totalCost: 100000, treatmentId }))
    )
    expect(res.status).toBe(400)
  })
})

describe('GET /api/treatment-plans — list', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let branchManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('List Branch')).id
    customerId = (await seedCustomer({ name: 'List Patient', phone: '555-0200' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-list@test.local' })).sessionCookie
    branchManagerCookie = (await seedStaff({ role: 'branch_manager', branchId, email: 'bm-list@test.local' })).sessionCookie
    await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 200000 }))
    )
  })

  it('a viewer with clinical.treatmentPlan.view sees the created plan', async () => {
    const res = await withSession(doctorCookie, () =>
      getTreatmentPlans(new Request(`http://localhost?customerId=${customerId}`))
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveLength(1)
    expect(body[0].totalCost).toBe(200000)
    expect(body[0].installments).toHaveLength(3)
  })

  it('writes a treatment_plan_view audit entry on a successful view', async () => {
    await withSession(doctorCookie, () =>
      getTreatmentPlans(new Request(`http://localhost?customerId=${customerId}`))
    )
    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'treatment_plan_view')
      .where('targetUid', '==', customerId)
      .get()
    expect(auditSnap.empty).toBe(false)
  })

  it('rejects a role without clinical.treatmentPlan.view (branch_manager)', async () => {
    const res = await withSession(branchManagerCookie, () =>
      getTreatmentPlans(new Request(`http://localhost?customerId=${customerId}`))
    )
    expect(res.status).toBe(403)
  })
})

describe('PATCH /api/treatment-plans/[planId] — edit cost', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let cashierCookie: string
  let planId: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Edit Branch')).id
    customerId = (await seedCustomer({ name: 'Edit Patient', phone: '555-0300' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-edit@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-edit@test.local' })).sessionCookie
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 300000 }))
    )
    planId = (await createRes.json()).id
  })

  it('a doctor can revise the total cost, and it writes a before/after audit entry', async () => {
    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${planId}`, 'PATCH', { totalCost: 350000 }), {
        params: Promise.resolve({ planId }),
      })
    )
    expect(res.status).toBe(200)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.totalCost).toBe(350000)

    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'treatment_plan_cost_change')
      .get()
    expect(auditSnap.docs.some((d) => d.data().details.from === 300000 && d.data().details.to === 350000)).toBe(true)
  })

  it('rejects a non-positive totalCost', async () => {
    const res = await withSession(cashierCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${planId}`, 'PATCH', { totalCost: -1 }), {
        params: Promise.resolve({ planId }),
      })
    )
    expect(res.status).toBe(400)
  })

  it('404s for a plan that does not exist', async () => {
    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest('http://localhost/api/treatment-plans/does-not-exist', 'PATCH', { totalCost: 100000 }), {
        params: Promise.resolve({ planId: 'does-not-exist' }),
      })
    )
    expect(res.status).toBe(404)
  })

  it('lowering the cost to at or below amountPaid flips status to completed', async () => {
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 200000 }))
    )
    const lowerPlanId = (await createRes.json()).id
    const payRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${lowerPlanId}/payments`, 'POST', { amount: 120000, method: 'cash' }),
        { params: Promise.resolve({ planId: lowerPlanId }) }
      )
    )
    expect(payRes.status).toBe(201)

    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${lowerPlanId}`, 'PATCH', { totalCost: 100000 }), {
        params: Promise.resolve({ planId: lowerPlanId }),
      })
    )
    expect(res.status).toBe(200)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(lowerPlanId).get()).data()!
    expect(plan.totalCost).toBe(100000)
    expect(plan.amountPaid).toBe(120000)
    expect(plan.status).toBe('completed')
  })

  it('rejects a cost edit against an already-completed plan with 409', async () => {
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 50000 }))
    )
    const completedPlanId = (await createRes.json()).id
    const payRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${completedPlanId}/payments`, 'POST', { amount: 50000, method: 'cash' }),
        { params: Promise.resolve({ planId: completedPlanId }) }
      )
    )
    expect(payRes.status).toBe(201)

    const res = await withSession(doctorCookie, () =>
      patchTreatmentPlan(jsonRequest(`http://localhost/api/treatment-plans/${completedPlanId}`, 'PATCH', { totalCost: 80000 }), {
        params: Promise.resolve({ planId: completedPlanId }),
      })
    )
    expect(res.status).toBe(409)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(completedPlanId).get()).data()!
    expect(plan.totalCost).toBe(50000)
    expect(plan.status).toBe('completed')
  })
})

describe('DELETE /api/customers/[id] — blocked by a treatment plan (TD-3)', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let branchManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Delete Branch')).id
    customerId = (await seedCustomer({ name: 'Plan Holder', phone: '555-0500' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-del@test.local' })).sessionCookie
    branchManagerCookie = (await seedStaff({ role: 'branch_manager', branchId, email: 'bm-del@test.local' })).sessionCookie
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 100000 }))
    )
    expect(createRes.status).toBe(201)
  })

  it('refuses to delete a customer still referenced by a treatment plan, with 409', async () => {
    const res = await withSession(branchManagerCookie, () =>
      deleteCustomer(new Request(`http://localhost/api/customers/${customerId}`, { method: 'DELETE' }), {
        params: Promise.resolve({ id: customerId }),
      })
    )
    expect(res.status).toBe(409)
    const customerDoc = await getAdminFirestore().collection('customers').doc(customerId).get()
    expect(customerDoc.exists).toBe(true)
  })
})

describe('POST /api/treatment-plans/[planId]/payments — record payment', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let cashierCookie: string
  let planId: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Payment Branch')).id
    customerId = (await seedCustomer({ name: 'Payment Patient', phone: '555-0400' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-pay@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-pay@test.local' })).sessionCookie
    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 400000 }))
    )
    planId = (await createRes.json()).id
  })

  it('a doctor cannot record a payment (only cashier/super_admin can)', async () => {
    const res = await withSession(doctorCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 100000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(403)
  })

  it('the first payment sets firstPaymentAt and increments amountPaid', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 100000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.amountPaid).toBe(100000)
    expect(plan.firstPaymentAt).not.toBeNull()
    expect(plan.status).toBe('active')
  })

  it('a second payment does not reset firstPaymentAt, and method/reference are recorded on the ledger', async () => {
    const planBefore = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', {
          amount: 50000,
          method: 'mtn_momo',
          reference: 'MOMO-123',
        }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    const planAfter = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(planAfter.amountPaid).toBe(150000)
    expect(planAfter.firstPaymentAt.toMillis()).toBe(planBefore.firstPaymentAt.toMillis())

    const payment = (await getAdminFirestore().collection('treatmentPayments').doc(body.id).get()).data()!
    expect(payment.method).toBe('mtn_momo')
    expect(payment.reference).toBe('MOMO-123')
  })

  it('a payment that reaches the total cost flips status to completed', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 250000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(201)
    const plan = (await getAdminFirestore().collection('treatmentPlans').doc(planId).get()).data()!
    expect(plan.amountPaid).toBe(400000)
    expect(plan.status).toBe('completed')
  })

  it('rejects a further payment against a completed plan with 409', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 1000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(res.status).toBe(409)
  })

  it('rejects a non-positive amount and an invalid method', async () => {
    const freshPlanRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 100000 }))
    )
    const freshPlanId = (await freshPlanRes.json()).id

    const badAmountRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 0, method: 'cash' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(badAmountRes.status).toBe(400)

    const badMethodRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 1000, method: 'bitcoin' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(badMethodRes.status).toBe(400)
  })
})

describe('POST /api/treatment-plans/[planId]/payments — receipt numbers', () => {
  let branchId: string
  let customerId: string
  let doctorCookie: string
  let cashierCookie: string
  let planId: string
  let otherPlanId: string
  let productId: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Receipt Number Branch')).id
    customerId = (await seedCustomer({ name: 'Receipt Number Patient', phone: '555-0700' })).id
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-receipt@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-receipt@test.local' })).sessionCookie
    productId = (await seedProduct({ name: 'Receipt Number Widget', price: 1000 })).id
    await seedProductStock({ branchId, productId, quantity: 10 })

    const createRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 1000000 }))
    )
    planId = (await createRes.json()).id
    const createOtherRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 1000000 }))
    )
    otherPlanId = (await createOtherRes.json()).id
  })

  it('assigns sequential receipt numbers, 1 then 2, across two different plans for the same patient', async () => {
    const firstRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${planId}/payments`, 'POST', { amount: 10000, method: 'cash' }),
        { params: Promise.resolve({ planId }) }
      )
    )
    expect(firstRes.status).toBe(201)
    const firstBody = await firstRes.json()
    expect(firstBody.receiptNumber).toBe(1)
    const firstPaymentDoc = await getAdminFirestore().collection('treatmentPayments').doc(firstBody.id).get()
    expect(firstPaymentDoc.data()!.receiptNumber).toBe(1)

    // A different plan — the counter is global across all treatment
    // payments, not per-plan, so this is 2, not reset to 1.
    const secondRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${otherPlanId}/payments`, 'POST', { amount: 20000, method: 'cash' }),
        { params: Promise.resolve({ planId: otherPlanId }) }
      )
    )
    expect(secondRes.status).toBe(201)
    const secondBody = await secondRes.json()
    expect(secondBody.receiptNumber).toBe(2)
  })

  it('a sale\'s own receipt number counter is entirely separate — selling a product first does not affect the treatment-payment sequence', async () => {
    const saleRes = await withSession(cashierCookie, () =>
      postSale(
        jsonRequest('http://localhost/api/sales', 'POST', {
          lineItems: [{ type: 'product', itemId: productId, quantity: 1 }],
          payments: [{ method: 'cash', amount: 1000 }],
        })
      )
    )
    expect(saleRes.status).toBe(201)

    const freshPlanRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 50000 }))
    )
    const freshPlanId = (await freshPlanRes.json()).id

    const paymentRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 5000, method: 'cash' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(paymentRes.status).toBe(201)
    const paymentBody = await paymentRes.json()
    // Continues this describe block's own treatment-payment sequence (1,
    // 2 already assigned above) — 3, not influenced by the sale's own
    // receipt number (which started its own count at 1, from
    // counters/salesReceiptNumber, a completely different document).
    expect(paymentBody.receiptNumber).toBe(3)
  })

  it('a rejected payment (completed plan, 409) never consumes a receipt number', async () => {
    const freshPlanRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 1000 }))
    )
    const freshPlanId = (await freshPlanRes.json()).id
    const completeRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 1000, method: 'cash' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    const completeBody = await completeRes.json()
    const numberBeforeRejection = completeBody.receiptNumber

    const rejectedRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${freshPlanId}/payments`, 'POST', { amount: 500, method: 'cash' }),
        { params: Promise.resolve({ planId: freshPlanId }) }
      )
    )
    expect(rejectedRes.status).toBe(409)

    const nextPlanRes = await withSession(doctorCookie, () =>
      postTreatmentPlan(jsonRequest('http://localhost', 'POST', { customerId, totalCost: 1000 }))
    )
    const nextPlanId = (await nextPlanRes.json()).id
    const nextPaymentRes = await withSession(cashierCookie, () =>
      postTreatmentPayment(
        jsonRequest(`http://localhost/api/treatment-plans/${nextPlanId}/payments`, 'POST', { amount: 1000, method: 'cash' }),
        { params: Promise.resolve({ planId: nextPlanId }) }
      )
    )
    const nextBody = await nextPaymentRes.json()
    expect(nextBody.receiptNumber).toBe(numberBeforeRejection + 1)
  })
})
