// Reconciliation check for Group 1 catalog/config collections: compares
// real erp-lfd Firestore doc IDs against the Neon rows the backfill script
// (scripts/backfill-neon-group1.js) is expected to have produced. Confirms
// not just that the counts match, but that every Firestore doc ID is
// actually present as a Neon primary key (two collections could coincide
// on count alone and still disagree on content).
//
// Usage: node scripts/verify-neon-group1.js
const fs = require('fs'); const path = require('path')
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (!m) continue
  let v = m[2]; if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1); process.env[m[1]] = v
}
const { initializeApp, cert } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { Pool } = require('pg')

const app = initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
}) })
const dbFirestore = getFirestore(app, 'default')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

async function verifyCollection(name, firestoreSnap, neonIds) {
  const firestoreIds = new Set(firestoreSnap.docs.map((d) => d.id))
  const neonIdSet = new Set(neonIds)
  const missingFromNeon = [...firestoreIds].filter((id) => !neonIdSet.has(id))
  const extraInNeon = [...neonIdSet].filter((id) => !firestoreIds.has(id))
  console.log(`${name}: Firestore=${firestoreIds.size} Neon=${neonIdSet.size} missingFromNeon=${missingFromNeon.length} extraInNeon=${extraInNeon.length}`)
  if (missingFromNeon.length) console.log(`  missing IDs: ${missingFromNeon.slice(0, 20).join(', ')}`)
  if (extraInNeon.length) console.log(`  extra IDs: ${extraInNeon.slice(0, 20).join(', ')}`)
}

const COLLECTIONS = [
  { name: 'branches', table: 'branches', pk: 'id' },
  { name: 'suppliers', table: 'suppliers', pk: 'id' },
  { name: 'products', table: 'products', pk: 'id' },
  { name: 'services', table: 'services', pk: 'id' },
  { name: 'settings', table: 'settings', pk: 'key' },
]

async function main() {
  const client = await pool.connect()
  try {
    for (const { name, table, pk } of COLLECTIONS) {
      const snap = await dbFirestore.collection(name).get()
      const { rows } = await client.query(`SELECT ${pk} AS id FROM ${table}`)
      await verifyCollection(name, snap, rows.map((r) => r.id))
    }
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err) => { console.error(err); process.exit(1) })
