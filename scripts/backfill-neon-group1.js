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
  // settings.value is jsonb but can hold a bare string/number/boolean, not
  // always an object — pg only auto-encodes plain objects/arrays as JSON
  // for a parameterized query, so a bare string like "hello" would be sent
  // unquoted and rejected by Postgres as invalid JSON (and a numeric
  // string would silently lose its quotes, becoming the number instead).
  // Explicit JSON.stringify makes every value shape correct.
  return [d.key, JSON.stringify(d.value), d.branchId ?? null, toJsDate(d.updatedAt), d.updatedBy]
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

  // A product referencing a supplierId with no matching supplier doc would
  // violate products' FK constraint and abort the ENTIRE multi-row insert
  // (Postgres rejects the whole statement, not just the bad row) — report
  // it up front so it's visible in the dry run, not discovered as a fully
  // failed --execute.
  const supplierIds = new Set(suppliersSnap.docs.map((d) => d.id))
  const danglingSupplierRefs = productsSnap.docs.filter((d) => {
    const supplierId = d.data().supplierId
    return supplierId != null && !supplierIds.has(supplierId)
  })
  if (danglingSupplierRefs.length > 0) {
    console.log(`WARNING: ${danglingSupplierRefs.length} product(s) reference a supplierId with no matching supplier doc — these will be skipped on --execute, not inserted with a broken reference:`)
    for (const d of danglingSupplierRefs) console.log(`  product ${d.id} -> supplierId ${d.data().supplierId}`)
  }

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
    const insertableProducts = productsSnap.docs.filter((d) => !danglingSupplierRefs.includes(d))
    const productCount = await bulkInsert(
      client, 'products',
      ['id', 'name', 'sku', 'category', 'unit_cost', 'price', 'supplier_id', 'reorder_threshold', 'active', 'created_at', 'updated_at'],
      'id',
      insertableProducts.map(mapProduct)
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
    console.log('products inserted:', productCount, danglingSupplierRefs.length > 0 ? `(${danglingSupplierRefs.length} skipped — dangling supplierId)` : '')
    console.log('services inserted:', serviceCount)
    console.log('settings inserted:', settingCount)
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err) => { console.error(err); process.exit(1) })
