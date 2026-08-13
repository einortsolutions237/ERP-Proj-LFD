// Demo-access setup — populates config/demoAccounts with role→UID mapping.
// Idempotent: re-running overwrites with current staff roster. Never touches other data.
const fs = require('fs'); const path = require('path')
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').split('\n')) {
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

// Populates config/demoAccounts with { [role]: uid } for every
// non-super_admin role, by querying the real `staff` collection for one
// account per role — run once against real erp-lfd after this phase
// ships. Does NOT run automatically as part of any test; it's ops
// tooling, same category as scripts/demo/seed-batch1.js.
const NON_SUPER_ADMIN_ROLES = [
  'admin', 'general_manager', 'branch_manager', 'hr_admin', 'finance_admin',
  'it_admin', 'cashier', 'inventory_manager', 'doctor', 'medical_secretary',
  'nurse', 'lab_staff', 'protocol',
]

async function main() {
  const map = {}
  const missing = []
  for (const role of NON_SUPER_ADMIN_ROLES) {
    const snap = await db.collection('staff').where('role', '==', role).limit(1).get()
    if (snap.empty) {
      missing.push(role)
      continue
    }
    map[role] = snap.docs[0].id
  }
  await db.collection('config').doc('demoAccounts').set(map)
  console.log(`Wrote config/demoAccounts with ${Object.keys(map).length}/${NON_SUPER_ADMIN_ROLES.length} roles.`)
  if (missing.length) {
    console.warn(`No staff account found for: ${missing.join(', ')} — these roles will 500 from /api/auth/demo-view until an account exists and this script is re-run.`)
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1) })
