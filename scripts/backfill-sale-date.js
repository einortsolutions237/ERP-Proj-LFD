// Idempotent, safe to re-run: writes saleDate = createdAt (saleDateReason: null) on every sale missing saleDate; run by Maxim against real erp-lfd after `firebase deploy --only firestore:indexes` and BEFORE this branch's code (and its saleDate-filtered report queries) goes live — see CLAUDE.md Phase 50.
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

const BATCH_LIMIT = 400 // conservative margin under Firestore's 500-ops-per-batch cap

async function main() {
  // Firestore cannot query for a missing field, so this is a full collection scan.
  const snap = await db.collection('sales').get()

  let scanned = 0, backfilled = 0, skipped = 0
  let batch = db.batch()
  let opsInBatch = 0

  for (const doc of snap.docs) {
    scanned++
    const data = doc.data()
    if (data.saleDate) { skipped++; continue }
    // Only these two fields are written — never any other field on the doc.
    batch.update(doc.ref, { saleDate: data.createdAt, saleDateReason: null })
    backfilled++
    opsInBatch++
    if (opsInBatch >= BATCH_LIMIT) {
      await batch.commit()
      batch = db.batch()
      opsInBatch = 0
    }
  }
  if (opsInBatch > 0) await batch.commit()

  console.log('Backfill complete. scanned:', scanned, '| backfilled:', backfilled, '| skipped (already had saleDate):', skipped)
  process.exit(0)
}
main().catch((e) => { console.error('BACKFILL ERROR', e); process.exit(1) })
