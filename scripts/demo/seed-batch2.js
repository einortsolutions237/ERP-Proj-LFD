// Demo-data seed — BATCH 2 (clinical, seminars, messaging, notifications).
// Idempotent deterministic `demo-*` IDs; every doc tagged `_demo: true`
// (except the shared intakeQuestionnaire 'default', seeded only if absent).
const fs = require('fs'); const path = require('path')
for (const line of fs.readFileSync(path.join(__dirname, '..', '..', '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (!m) continue
  let v = m[2]; if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1); process.env[m[1]] = v
}
const { initializeApp, cert } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const app = initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
}) })
const db = getFirestore(app, 'default')

const DOUALA = 'H5Rn9e7PsVYrYG6gqdJy', YAOUNDE = 'TZ4Pqp4Iqpxib6GnXHv0'
const DOCTOR = 'xwp0m0jcJQhkxI77dVDoq7zyT0a2', NURSE = 'VAVQbSXVg5N8RGMwTFb9YMTBp7M2'
const LAB = 'rpXajbKlJ7QlwKPRD5bgsxiMUmq1', MEDSEC = '1OwH0GGwLzfgArUBzWPHRKCWtAA3'
const PROTOCOL = 'oOttASLYOsdRHPp0b9zV3AhhOOv1', GM = 'yIYolBfQpwRqZpqNzmajLPbNpR82'
const CASHIER_D = 'f73vKqgZjTN4kRJsNgokcgAE0N02', BM_D = 'miLAESfyqkcaFzxUa8FSkHVFxLv2'
const ITADMIN = '0LGudtgFo0ORDXuIeWLOi6l4zAv2'
const PATIENTS = Array.from({ length: 8 }, (_, i) => `demo-cust-${String(i + 1).padStart(2, '0')}`)
const ago = (d) => new Date(Date.now() - d * 86400000)
const soon = (d) => new Date(Date.now() + d * 86400000)

async function main() {
  let w = 0; const inc = () => w++

  // ---- Intake questionnaire (shared 'default' — seed only if absent) ----
  const qRef = db.collection('intakeQuestionnaire').doc('default')
  if (!(await qRef.get()).exists) {
    await qRef.set({ questions: [
      'Do you have any known allergies?', 'Are you currently taking any medication?',
      'Any chronic conditions (diabetes, hypertension)?', 'Reason for today\'s visit?',
      'Have you had surgery in the past year?',
    ], updatedBy: NURSE, updatedAt: ago(90), _demo: true }); inc()
  }

  // ---- Patient demographics (doc id = customerId) ----
  const occ = ['Teacher', 'Trader', 'Engineer', 'Nurse', 'Farmer', 'Student', 'Driver', 'Accountant']
  const marital = ['single', 'married', 'married', 'single', 'widowed', 'single', 'married', 'divorced']
  const relig = ['Christian', 'Muslim', 'Christian', 'Christian', 'Muslim', 'Christian', 'Christian', 'Muslim']
  for (let i = 0; i < PATIENTS.length; i++) {
    await db.collection('patientDemographics').doc(PATIENTS[i]).set({
      customerId: PATIENTS[i], maritalStatus: marital[i], religion: relig[i], occupation: occ[i],
      referralName: i % 3 === 0 ? 'Dr. Referral Clinic' : null, recordedBy: NURSE, recordedAt: ago(40 - i), updatedAt: ago(40 - i), _demo: true,
    }); inc()
  }

  // ---- Treatments (8) ----
  const dx = [
    ['Upper respiratory infection', 'Rest, fluids, review in 5 days.', 'Amoxicillin 500mg TID x7d'],
    ['Hypertension — stage 1', 'Lifestyle counselling; monitor BP weekly.', 'Amlodipine 5mg OD'],
    ['Type 2 diabetes follow-up', 'Diet review; HbA1c improving.', 'Metformin 850mg BD'],
    ['Malaria (uncomplicated)', 'RDT positive; complete course.', 'Artemether-Lumefantrine per weight'],
    ['Gastritis', 'Avoid NSAIDs and spicy foods.', 'Omeprazole 20mg OD x14d'],
    ['Lower back pain', 'Physiotherapy referral; ergonomic advice.', 'Ibuprofen 400mg PRN'],
    ['Anaemia — mild', 'Dietary iron; recheck FBC in 1 month.', 'Ferrous sulfate 200mg OD'],
    ['Routine wellness review', 'All parameters within normal range.', null],
  ]
  for (let i = 0; i < dx.length; i++) {
    await db.collection('treatments').doc(`demo-treat-${String(i + 1).padStart(2, '0')}`).set({
      customerId: PATIENTS[i], doctorUid: DOCTOR, branchId: DOUALA, date: ago(35 - i * 3),
      diagnosis: dx[i][0], notes: dx[i][1], prescription: dx[i][2], linkedSaleId: null,
      createdAt: ago(35 - i * 3), updatedAt: ago(35 - i * 3), _demo: true,
    }); inc()
  }

  // ---- Appointments (10: upcoming / completed / cancelled) ----
  for (let i = 0; i < 10; i++) {
    let status, scheduledAt, cancelledAt = null, cancelledBy = null, cancellationReason = null
    if (i < 4) { status = 'scheduled'; scheduledAt = soon(1 + i * 2) } // upcoming
    else if (i < 8) { status = 'completed'; scheduledAt = ago(3 + (i - 4) * 4) }
    else { status = 'cancelled'; scheduledAt = ago(2); cancelledAt = ago(3); cancelledBy = MEDSEC; cancellationReason = 'Patient rescheduled' }
    await db.collection('appointments').doc(`demo-appt-${String(i + 1).padStart(2, '0')}`).set({
      customerId: PATIENTS[i % PATIENTS.length], doctorUid: DOCTOR, branchId: DOUALA, scheduledAt,
      durationMinutes: 30, status, reason: ['Consultation', 'Follow-up', 'Lab review', 'Wellness check'][i % 4],
      cancelledAt, cancelledBy, cancellationReason, createdBy: MEDSEC,
      createdAt: ago(10), updatedAt: ago(5), _demo: true,
    }); inc()
  }

  // ---- Lab orders (8: 4 completed, 4 ordered) + results for completed ----
  const tests = ['Complete Blood Count', 'Fasting Blood Glucose', 'Malaria RDT', 'Lipid Profile', 'Liver Function Test', 'Urinalysis', 'HbA1c', 'Thyroid Panel']
  for (let i = 0; i < 8; i++) {
    const completed = i < 4
    const orderId = `demo-lab-${String(i + 1).padStart(2, '0')}`
    await db.collection('labOrders').doc(orderId).set({
      customerId: PATIENTS[i], doctorUid: DOCTOR, branchId: DOUALA, testName: tests[i],
      instructions: i % 2 === 0 ? 'Fasting sample required.' : null,
      treatmentId: i < 3 ? `demo-treat-${String(i + 1).padStart(2, '0')}` : null,
      status: completed ? 'completed' : 'ordered', orderedAt: ago(20 - i), createdAt: ago(20 - i), updatedAt: ago(completed ? 18 - i : 20 - i), _demo: true,
    }); inc()
    if (completed) {
      const valueSets = [
        [{ parameter: 'WBC', value: '6.4', unit: 'x10^9/L', referenceRange: '4.0-11.0', flag: 'normal' }, { parameter: 'Hb', value: '11.2', unit: 'g/dL', referenceRange: '12.0-16.0', flag: 'low' }],
        [{ parameter: 'Glucose', value: '5.6', unit: 'mmol/L', referenceRange: '3.9-5.5', flag: 'high' }],
        [{ parameter: 'Malaria', value: 'Positive', unit: null, referenceRange: 'Negative', flag: 'high' }],
        [{ parameter: 'Total Cholesterol', value: '4.8', unit: 'mmol/L', referenceRange: '<5.2', flag: 'normal' }, { parameter: 'LDL', value: '3.4', unit: 'mmol/L', referenceRange: '<3.0', flag: 'high' }],
      ]
      await db.collection('labResults').doc(`demo-labres-${String(i + 1).padStart(2, '0')}`).set({
        labOrderId: orderId, values: valueSets[i], notes: i === 1 ? 'Recommend dietary review.' : null,
        enteredBy: LAB, enteredAt: ago(17 - i), _demo: true,
      }); inc()
    }
  }

  // ---- Nursing visits (5) ----
  for (let i = 0; i < 5; i++) {
    await db.collection('nursingVisits').doc(`demo-nv-${String(i + 1).padStart(2, '0')}`).set({
      customerId: PATIENTS[i], appointmentId: null, branchId: DOUALA,
      vitals: { height: `${165 + i * 3} cm`, weight: `${62 + i * 4} kg`, bloodPressure: `${118 + i * 3}/${76 + i}` },
      answers: [
        { question: 'Do you have any known allergies?', answer: i % 2 === 0 ? 'None' : 'Penicillin' },
        { question: 'Reason for today\'s visit?', answer: ['Consultation', 'Follow-up', 'Lab review', 'Wellness check', 'Vitals'][i] },
      ], recordedBy: NURSE, recordedAt: ago(30 - i * 3), _demo: true,
    }); inc()
  }

  // ---- Seminars (3) + attendance ----
  const seminars = [
    ['demo-sem-01', 'Managing Hypertension Naturally', 'Diet, exercise and monitoring for better BP control.', ago(15), 'physical', DOUALA],
    ['demo-sem-02', 'Diabetes Awareness Workshop', 'Recognising early signs and staying healthy.', soon(9), 'hybrid', YAOUNDE],
    ['demo-sem-03', 'Wellness & Preventive Care', 'Screenings everyone should do yearly.', soon(21), 'online', null],
  ]
  for (const [id, title, description, scheduledAt, format, branchId] of seminars) {
    await db.collection('seminars').doc(id).set({ title, description, scheduledAt, format, branchId, createdBy: GM, createdAt: ago(30), updatedAt: ago(30), _demo: true }); inc()
  }
  // attendance for the past seminar (demo-sem-01)
  for (let i = 0; i < 8; i++) {
    await db.collection('seminarAttendance').doc(`demo-satt-${String(i + 1).padStart(2, '0')}`).set({
      seminarId: 'demo-sem-01', customerId: PATIENTS[i], method: i % 3 === 0 ? 'online' : 'physical',
      recordedBy: PROTOCOL, recordedAt: ago(15), _demo: true,
    }); inc()
  }

  // ---- Messaging: conversations + messages ----
  const convId = (a, b) => [a, b].sort().join('_')
  const threads = [
    { a: CASHIER_D, b: BM_D, roles: { [CASHIER_D]: 'cashier', [BM_D]: 'branch_manager' }, names: { [CASHIER_D]: 'Blaise Fotso', [BM_D]: 'Downtown Manager' },
      msgs: [[CASHIER_D, 'Good morning, we are low on the 25W chargers at the front desk.'], [BM_D, 'Noted — I will request a restock from Douala Electronics today.'], [CASHIER_D, 'Thank you!']] },
    { a: BM_D, b: GM, roles: { [BM_D]: 'branch_manager', [GM]: 'general_manager' }, names: { [BM_D]: 'Downtown Manager', [GM]: 'General Manager' },
      msgs: [[BM_D, 'Weekly sales are up ~12% at Douala.'], [GM, 'Great work. Let\'s discuss staffing for the seminar next week.']] },
    { a: CASHIER_D, b: ITADMIN, roles: { [CASHIER_D]: 'cashier', [ITADMIN]: 'it_admin' }, names: { [CASHIER_D]: 'Blaise Fotso', [ITADMIN]: 'IT Support' },
      msgs: [[CASHIER_D, 'The receipt printer is not responding.'], [ITADMIN, 'Restarting the print service now — try again in 5 minutes.']] },
  ]
  for (let t = 0; t < threads.length; t++) {
    const th = threads[t]; const cid = convId(th.a, th.b)
    const last = ago(2 - t)
    await db.collection('conversations').doc(cid).set({
      participantUids: [th.a, th.b].sort(), participantRoles: th.roles, participantNames: th.names,
      lastMessageAt: last, createdAt: ago(6), _demo: true,
    }); inc()
    for (let m = 0; m < th.msgs.length; m++) {
      await db.collection('messages').doc(`demo-msg-${t}-${m}`).set({
        conversationId: cid, senderUid: th.msgs[m][0], body: th.msgs[m][1], createdAt: ago(3 - t - m * 0.01), read: m < th.msgs.length - 1, _demo: true,
      }); inc()
    }
  }

  // ---- Notifications (6, some unread) ----
  const notifs = [
    [BM_D, 'low_stock', 'Low stock alert', 'Smartwatch Fit Band is below reorder threshold at Douala.', 'demo-prod-08', false],
    [GM, 'leave_request_submitted', 'New leave request', 'Amina Nkeng submitted an annual leave request.', 'demo-leave-01', false],
    [DOCTOR, 'appointment_scheduled', 'Appointment scheduled', 'A consultation was booked for tomorrow.', 'demo-appt-01', false],
    [DOCTOR, 'lab_result_entered', 'Lab result ready', 'Results for Complete Blood Count are available.', 'demo-lab-01', true],
    [CASHIER_D, 'pending_delivery', 'Delivery ready to fulfil', 'A backordered item can now be handed over.', 'demo-sale-003', false],
    [ITADMIN, 'message_received', 'New message', 'You have a new support message.', 'demo-msg-2-0', false],
  ]
  for (let i = 0; i < notifs.length; i++) {
    const [uid, type, title, body, relatedId, read] = notifs[i]
    await db.collection('notifications').doc(`demo-notif-${String(i + 1).padStart(2, '0')}`).set({
      recipientUid: uid, type, title, body, relatedId, read, createdAt: ago(1 + i * 0.2), _demo: true,
    }); inc()
  }

  console.log('BATCH 2 seeded. total writes:', w)
  process.exit(0)
}
main().catch((e) => { console.error('SEED ERROR', e); process.exit(1) })
