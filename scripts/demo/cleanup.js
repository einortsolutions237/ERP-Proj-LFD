// Demo-data CLEANUP — deletes every `_demo: true` doc across all seeded
// collections. Admin-SDK direct deletes (bypass the API delete-guards), so
// dependency order does not matter — the whole demo set is removed together.
// Restores erp-lfd to its pre-seed state. Safe to run repeatedly.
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

const COLLECTIONS = [
  'products', 'services', 'suppliers', 'customers', 'productStock', 'stockMovements', 'sales',
  'expenses', 'payrollRecords', 'leaveRequests', 'attendance', 'treatments', 'appointments',
  'labOrders', 'labResults', 'nursingVisits', 'patientDemographics', 'seminars', 'seminarAttendance',
  'conversations', 'messages', 'notifications', 'intakeQuestionnaire', 'pendingDeliveries',
]

async function main() {
  let total = 0
  for (const c of COLLECTIONS) {
    const snap = await db.collection(c).where('_demo', '==', true).get()
    let n = 0
    // delete in batches of 400
    const docs = snap.docs
    for (let i = 0; i < docs.length; i += 400) {
      const batch = db.batch()
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
      await batch.commit(); n += Math.min(400, docs.length - i)
    }
    if (n) console.log('deleted', n, 'from', c)
    total += n
  }
  console.log('TOTAL demo docs deleted:', total)
  process.exit(0)
}
main().catch((e) => { console.error('CLEANUP ERROR', e); process.exit(1) })
