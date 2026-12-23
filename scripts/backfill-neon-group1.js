// One-time backfill of Group 1 catalog/config collections from real
// erp-lfd Firestore into Neon Postgres: branches, suppliers, products,
// services, settings. Meant to run once per collection, before dual-write
// (the route-level mirrorToNeon wiring) starts carrying new writes for it,
// but is safe to re-run — every insert uses onConflictDoNothing on the
// primary key, so a second run against rows already backfilled is a no-op
// for those rows rather than a duplicate or an error.
//
// Usage (always run a dry run first and read the summary before --execute):
//   node scripts/backfill-neon-group1.js
//   node scripts/backfill-neon-group1.js --execute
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

const EXECUTE = process.argv.includes('--execute')
const DRY_RUN = !EXECUTE

function toJsDate(value) {
  return value instanceof Date ? value : value.toDate()
}
function toNumericString(value) {
  return String(value)
}

function mapBranch(doc) {
  const d = doc.data()
  return [doc.id, d.name, d.address, d.phone, d.active, toJsDate(d.createdAt), toJsDate(d.updatedAt)]
}
function mapSupplier(doc) {
  const d = doc.data()
  return [doc.id, d.name, d.contact, d.notes ?? null, toJsDate(d.createdAt), toJsDate(d.updatedAt)]
}
function mapProduct(doc) {
  const d = doc.data()
  return [
    doc.id, d.name, d.sku, d.category, toNumericString(d.unitCost), toNumericString(d.price),
    d.supplierId ?? null, toNumericString(d.reorderThreshold), d.active, toJsDate(d.createdAt), toJsDate(d.updatedAt),
  ]
}
function mapService(doc) {
  const d = doc.data()
  return [doc.id, d.name, d.category, toNumericString(d.price), d.durationMinutes, d.description ?? null, d.active, toJsDate(d.createdAt), toJsDate(d.updatedAt)]
}
function mapSetting(doc) {
  const d = doc.data()
  return [d.key, d.value, d.branchId ?? null, toJsDate(d.updatedAt), d.updatedBy]
}

async function bulkInsert(client, table, columns, conflictTarget, rows) {
  if (rows.length === 0) return 0
  const placeholders = rows
    .map((row, i) => `(${row.map((_, j) => `$${i * row.length + j + 1}`).join(', ')})`)
    .join(', ')
  const values = rows.flat()
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders} ON CONFLICT (${conflictTarget}) DO NOTHING`
  const result = await client.query(sql, values)
  return result.rowCount
}

async function main() {
  const [branchesSnap, suppliersSnap, productsSnap, servicesSnap, settingsSnap] = await Promise.all([
    dbFirestore.collection('branches').get(),
    dbFirestore.collection('suppliers').get(),
    dbFirestore.collection('products').get(),
    dbFirestore.collection('services').get(),
    dbFirestore.collection('settings').get(),
  ])

  console.log('--- Rows to backfill ---')
  console.log('branches:', branchesSnap.size)
  console.log('suppliers:', suppliersSnap.size)
  console.log('products:', productsSnap.size)
  console.log('services:', servicesSnap.size)
  console.log('settings:', settingsSnap.size)

  if (DRY_RUN) {
    console.log('Dry run only — nothing was written. Re-run with --execute to apply.')
    return
  }

  const client = await pool.connect()
  try {
    const branchCount = await bulkInsert(
      client, 'branches', ['id', 'name', 'address', 'phone', 'active', 'created_at', 'updated_at'], 'id',
      branchesSnap.docs.map(mapBranch)
    )
    const supplierCount = await bulkInsert(
      client, 'suppliers', ['id', 'name', 'contact', 'notes', 'created_at', 'updated_at'], 'id',
      suppliersSnap.docs.map(mapSupplier)
    )
    const productCount = await bulkInsert(
      client, 'products',
      ['id', 'name', 'sku', 'category', 'unit_cost', 'price', 'supplier_id', 'reorder_threshold', 'active', 'created_at', 'updated_at'],
      'id',
      productsSnap.docs.map(mapProduct)
    )
    const serviceCount = await bulkInsert(
      client, 'services',
      ['id', 'name', 'category', 'price', 'duration_minutes', 'description', 'active', 'created_at', 'updated_at'],
      'id',
      servicesSnap.docs.map(mapService)
    )
    const settingCount = await bulkInsert(
      client, 'settings', ['key', 'value', 'branch_id', 'updated_at', 'updated_by'], 'key',
      settingsSnap.docs.map(mapSetting)
    )
    console.log('--- Done ---')
    console.log('branches inserted:', branchCount)
    console.log('suppliers inserted:', supplierCount)
    console.log('products inserted:', productCount)
    console.log('services inserted:', serviceCount)
    console.log('settings inserted:', settingCount)
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err) => { console.error(err); process.exit(1) })
