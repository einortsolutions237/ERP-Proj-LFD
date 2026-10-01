import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { GET as getTreatmentPlans, POST as postTreatmentPlan } from '@/app/api/treatment-plans/route'
import { PATCH as patchTreatmentPlan } from '@/app/api/treatment-plans/[planId]/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff, seedCustomer, seedTreatment } from '../setup/fixtures'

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
})
