import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { GET as getTreatments, POST as postTreatment } from '@/app/api/treatments/route'
import { POST as postLabOrder } from '@/app/api/lab-orders/route'
import { POST as postLabResult } from '@/app/api/lab-results/route'
import { POST as postIntakeVisit } from '@/app/api/patient-intake/visits/route'
import { resetEmulator, seedBranch, seedStaff, seedCustomer } from '../setup/fixtures'
import { getAdminFirestore } from '@/lib/firebase/admin'

function req(url: string, body?: unknown) {
  return new Request(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('clinical wall — capability boundaries', () => {
  let branchId: string
  let nurseCookie: string
  let labStaffCookie: string
  let cashierCookie: string
  let doctorCookie: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Clinical Test Branch')
    branchId = branch.id
    nurseCookie = (await seedStaff({ role: 'nurse', branchId, email: 'nurse-cw@test.local' })).sessionCookie
    labStaffCookie = (await seedStaff({ role: 'lab_staff', branchId, email: 'lab-cw@test.local' })).sessionCookie
    cashierCookie = (await seedStaff({ role: 'cashier', branchId, email: 'cashier-cw@test.local' })).sessionCookie
    doctorCookie = (await seedStaff({ role: 'doctor', branchId, email: 'doctor-cw@test.local' })).sessionCookie
    customerId = (await seedCustomer({ name: 'Patient Test', phone: '+000999888' })).id
  })

  it('nurse can record intake (clinical.intake.record) but gets 403 on POST /api/treatments (clinical.record.create)', async () => {
    const intakeRes = await withSession(nurseCookie, () =>
      postIntakeVisit(req('http://localhost/api/patient-intake/visits', { customerId, vitals: { heightCm: 170, weightKg: 70, bloodPressure: '120/80' }, answers: [] }))
    )
    expect(intakeRes.status).not.toBe(403)
    expect(intakeRes.status).not.toBe(401)

    const treatmentRes = await withSession(nurseCookie, () => postTreatment(req('http://localhost/api/treatments', { customerId, date: new Date().toISOString() })))
    expect(treatmentRes.status).toBe(403)
  })

  it('lab_staff can enter results (clinical.lab.results.enter) but gets 403 ordering (clinical.lab.order)', async () => {
    const orderRes = await withSession(labStaffCookie, () =>
      postLabOrder(req('http://localhost/api/lab-orders', { customerId, testName: 'CBC' }))
    )
    expect(orderRes.status).toBe(403)

    const resultRes = await withSession(labStaffCookie, () =>
      postLabResult(req('http://localhost/api/lab-results', { customerId, testName: 'CBC', values: [] }))
    )
    expect(resultRes.status).not.toBe(403)
    expect(resultRes.status).not.toBe(401)
  })

  it('doctor holds both clinical.lab.order and clinical.record.create — the fallback/authoring roles remain unaffected', async () => {
    const orderRes = await withSession(doctorCookie, () => postLabOrder(req('http://localhost/api/lab-orders', { customerId, testName: 'CBC' })))
    expect(orderRes.status).not.toBe(403)
    expect(orderRes.status).not.toBe(401)
  })

  it('cashier gets 403 on clinical routes NOT touched by Phase 53 (lab order/results, intake)', async () => {
    const postOrderRes = await withSession(cashierCookie, () => postLabOrder(req('http://localhost/api/lab-orders', { customerId, testName: 'CBC' })))
    expect(postOrderRes.status).toBe(403)

    const postResultRes = await withSession(cashierCookie, () => postLabResult(req('http://localhost/api/lab-results', { customerId, testName: 'CBC', values: [] })))
    expect(postResultRes.status).toBe(403)

    const postIntakeRes = await withSession(cashierCookie, () =>
      postIntakeVisit(req('http://localhost/api/patient-intake/visits', { customerId, vitals: {}, answers: [] }))
    )
    expect(postIntakeRes.status).toBe(403)
  })

  it('cashier can now view clinical records (Phase 53, clinical.record.view) but never self-attributes one', async () => {
    const getRes = await withSession(cashierCookie, () => getTreatments(req(`http://localhost/api/treatments?customerId=${customerId}`)))
    expect(getRes.status).toBe(200)

    // No doctorUid at all — cashier holds clinical.record.createOnBehalf, not
    // clinical.record.create, so the capability gate passes (not 403) but
    // validation rejects the missing attribution (400, not a silent self-attribution).
    const noDoctorRes = await withSession(cashierCookie, () =>
      postTreatment(req('http://localhost/api/treatments', { customerId, date: new Date().toISOString(), diagnosis: 'Flu' }))
    )
    expect(noDoctorRes.status).toBe(400)
  })
})

describe('clinical.record.createOnBehalf — cashier records a treatment attributed to a real doctor', () => {
  let branchAId: string
  let branchBId: string
  let cashierCookie: string
  let doctorUid: string
  let otherBranchDoctorUid: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    branchAId = (await seedBranch('On-Behalf Branch A')).id
    branchBId = (await seedBranch('On-Behalf Branch B')).id
    cashierCookie = (await seedStaff({ role: 'cashier', branchId: branchAId, email: 'cashier-onbehalf@test.local' })).sessionCookie
    doctorUid = (await seedStaff({ role: 'doctor', branchId: branchAId, email: 'doctor-onbehalf@test.local' })).uid
    otherBranchDoctorUid = (await seedStaff({ role: 'doctor', branchId: branchBId, email: 'doctor-other-branch@test.local' })).uid
    customerId = (await seedCustomer({ name: 'On-Behalf Patient', phone: '+000111222' })).id
  })

  it('rejects a doctorUid that does not reference a real doctor', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatment(req('http://localhost/api/treatments', { customerId, date: new Date().toISOString(), diagnosis: 'Flu', doctorUid: 'does-not-exist' }))
    )
    expect(res.status).toBe(400)
  })

  it("rejects a real doctor's uid from a different branch (cashier is branch-locked)", async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatment(req('http://localhost/api/treatments', { customerId, date: new Date().toISOString(), diagnosis: 'Flu', doctorUid: otherBranchDoctorUid }))
    )
    expect(res.status).toBe(400)
  })

  it('accepts a real, same-branch doctor — attributes doctorUid to them, recordedBy to the cashier, and audit-logs both', async () => {
    const res = await withSession(cashierCookie, () =>
      postTreatment(
        req('http://localhost/api/treatments', {
          customerId,
          date: new Date().toISOString(),
          diagnosis: 'Hypertension',
          prescription: 'Lisinopril 10mg',
          doctorUid,
        })
      )
    )
    expect(res.status).toBe(201)
    const body = await res.json()

    const doc = await getAdminFirestore().collection('treatments').doc(body.id).get()
    expect(doc.data()!.doctorUid).toBe(doctorUid)
    expect(doc.data()!.recordedBy).not.toBe(doctorUid)

    const auditSnap = await getAdminFirestore()
      .collection('auditLogs')
      .where('action', '==', 'clinical_record_create')
      .where('targetUid', '==', customerId)
      .get()
    const entry = auditSnap.docs.find((d) => d.data().details?.doctorUid === doctorUid)
    expect(entry).toBeDefined()
    expect(entry!.data().details.recordedBy).toBe(entry!.data().actorUid)
  })
})
