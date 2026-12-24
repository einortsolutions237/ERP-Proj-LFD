// Reconciliation check for Group 1 catalog/config collections: compares
// real erp-lfd Firestore docs against the Neon rows the backfill script
// (scripts/backfill-neon-group1.js) is expected to have produced. Checks
// three things, not just doc-ID presence: every Firestore ID exists in
// Neon, Neon has no extra IDs Firestore doesn't, and — since two docs could
// coincide on ID while actually disagreeing on content, for example a
// pre-cutover edit that updated Firestore but whose Neon mirror failed —
// the content of every row present in both sides actually matches.
// Exits non-zero if any collection has a mismatch, so this can gate a
// deploy step rather than only being read by a human.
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

// Builds a plain object of only the content fields worth comparing — never
// createdAt/updatedAt, which this script's COLLECTIONS config deliberately
// omits from every contentFields list, since Firestore Timestamp vs
// Postgres timestamp sub-millisecond rounding isn't real content drift.
function firestoreContent(data, fields) {
  const out = {}
  for (const field of fields) out[field] = data[field] ?? null
  return out
}
function neonContent(row, fields, numericFields = []) {
  const out = {}
  for (const field of fields) {
    const value = row[field]
    out[field] = numericFields.includes(field) && value != null ? Number(value) : value
  }
  return out
}

// A plain JSON.stringify is key-order-sensitive, so a nested object like
// contact built with different field orders on the Firestore side vs the
// Neon side (e.g. {phone, email} vs {email, phone}) would compare as a
// false mismatch despite identical content. Recursively sorting object
// keys before stringifying makes the comparison order-independent.
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

const COLLECTIONS = [
  {
    name: 'branches', table: 'branches', pk: 'id',
    contentFields: ['name', 'address', 'phone', 'active'],
  },
  {
    name: 'suppliers', table: 'suppliers', pk: 'id',
    contentFields: ['name', 'contact', 'notes'],
  },
  {
    name: 'products', table: 'products', pk: 'id',
    contentFields: ['name', 'sku', 'category', 'unitCost', 'price', 'supplierId', 'reorderThreshold', 'active'],
    numericFields: ['unitCost', 'price', 'reorderThreshold'],
    neonColumnMap: { unitCost: 'unit_cost', supplierId: 'supplier_id', reorderThreshold: 'reorder_threshold' },
  },
  {
    name: 'services', table: 'services', pk: 'id',
    contentFields: ['name', 'category', 'price', 'durationMinutes', 'description', 'active'],
    numericFields: ['price'],
    neonColumnMap: { durationMinutes: 'duration_minutes' },
  },
  {
    name: 'settings', table: 'settings', pk: 'key',
    contentFields: ['value', 'branchId', 'updatedBy'],
    neonColumnMap: { branchId: 'branch_id', updatedBy: 'updated_by' },
  },
]

async function verifyCollection(client, { name, table, pk, contentFields, numericFields = [], neonColumnMap = {} }, firestoreSnap) {
  // Column aliases are double-quoted so Postgres preserves their case —
  // an unquoted alias is folded to lowercase, which would silently break
  // every camelCase lookup (row.unitCost) below.
  const { rows } = await client.query(`SELECT ${pk} AS id_or_key, ${contentFields.map((f) => `${neonColumnMap[f] ?? f.toLowerCase()} AS "${f}"`).join(', ')} FROM ${table}`)
  const neonById = new Map(rows.map((r) => [r.id_or_key, r]))
  const firestoreIds = new Set(firestoreSnap.docs.map((d) => d.id))
  const neonIdSet = new Set(neonById.keys())

  const missingFromNeon = [...firestoreIds].filter((id) => !neonIdSet.has(id))
  const extraInNeon = [...neonIdSet].filter((id) => !firestoreIds.has(id))

  const contentMismatches = []
  for (const doc of firestoreSnap.docs) {
    if (!neonById.has(doc.id)) continue // already reported as missingFromNeon
    const fsContent = firestoreContent(doc.data(), contentFields)
    const neonRow = neonContent(neonById.get(doc.id), contentFields, numericFields)
    // settings.value round-trips through JSON.stringify on the way into
    // Neon's jsonb column but comes back already parsed — compare both
    // sides as their JSON string form so a string/number/boolean/object
    // value all compare correctly regardless of shape.
    const fsJson = stableStringify(fsContent)
    const neonJson = stableStringify(neonRow)
    if (fsJson !== neonJson) contentMismatches.push({ id: doc.id, firestore: fsContent, neon: neonRow })
  }

  console.log(`${name}: Firestore=${firestoreIds.size} Neon=${neonIdSet.size} missingFromNeon=${missingFromNeon.length} extraInNeon=${extraInNeon.length} contentMismatches=${contentMismatches.length}`)
  if (missingFromNeon.length) console.log(`  missing IDs: ${missingFromNeon.slice(0, 20).join(', ')}`)
  if (extraInNeon.length) console.log(`  extra IDs: ${extraInNeon.slice(0, 20).join(', ')}`)
  for (const mismatch of contentMismatches.slice(0, 10)) {
    console.log(`  content mismatch on ${mismatch.id}:`)
    console.log(`    firestore: ${JSON.stringify(mismatch.firestore)}`)
    console.log(`    neon:      ${JSON.stringify(mismatch.neon)}`)
  }

  return missingFromNeon.length > 0 || extraInNeon.length > 0 || contentMismatches.length > 0
}

async function main() {
  const client = await pool.connect()
  let anyMismatch = false
  try {
    for (const collection of COLLECTIONS) {
      const snap = await dbFirestore.collection(collection.name).get()
      const mismatch = await verifyCollection(client, collection, snap)
      anyMismatch = anyMismatch || mismatch
    }
  } finally {
    client.release()
    await pool.end()
  }
  if (anyMismatch) {
    console.error('Reconciliation found at least one mismatch — see above.')
    process.exit(1)
  }
  console.log('All Group 1 collections reconciled cleanly.')
}

main().catch((err) => { console.error(err); process.exit(1) })
