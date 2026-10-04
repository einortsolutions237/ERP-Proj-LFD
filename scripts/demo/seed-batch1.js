// Demo-data seed — BATCH 1 (catalog, customers, sales+movements+stock, accounting/HR).
// Idempotent: deterministic `demo-*` doc IDs, absolute sets (no FieldValue.increment).
// Every doc tagged `_demo: true`. Re-running overwrites cleanly. Never touches non-demo data.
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
const BRANCHES = [DOUALA, YAOUNDE]
const CASHIER = { [DOUALA]: 'f73vKqgZjTN4kRJsNgokcgAE0N02', [YAOUNDE]: 'SBPUowfdkyPCxOp7UGPUYTNYil83' }
const FINANCE = 'AWzV9Uu1ueReI7tOjwGJqSg0aQ13'
// staff for HR data: [uid, branchId, name]
const HR_STAFF = [
  ['VAVQbSXVg5N8RGMwTFb9YMTBp7M2', DOUALA, 'Amina Nkeng'],
  ['f73vKqgZjTN4kRJsNgokcgAE0N02', DOUALA, 'Blaise Fotso'],
  ['SBPUowfdkyPCxOp7UGPUYTNYil83', YAOUNDE, 'Clarisse Mballa'],
  ['xwp0m0jcJQhkxI77dVDoq7zyT0a2', DOUALA, 'Dr. Etienne Ngu'],
  ['AnjdNBVljEgvFveBzskXr4lGjVg2', YAOUNDE, 'Franck Abena'],
  ['rpXajbKlJ7QlwKPRD5bgsxiMUmq1', DOUALA, 'Grace Tabi'],
]
const daysAgo = (d) => new Date(Date.now() - d * 86400000)
const D = (n) => Math.round(n)

async function main() {
  let writes = 0
  const w = () => { writes++ }

  // ---- Suppliers (4) ----
  const suppliers = [
    ['demo-sup-01', 'Douala Electronics Wholesale', '+237677000101', 'sales@dew.cm', 'Akwa, Douala'],
    ['demo-sup-02', 'CamHealth Medical Supplies', '+237677000102', 'orders@camhealth.cm', 'Bastos, Yaoundé'],
    ['demo-sup-03', 'MTN Accessories Depot', '+237677000103', null, 'Bonabéri, Douala'],
    ['demo-sup-04', 'Nkolbisson Pharma Distributors', '+237677000104', 'info@nkpharma.cm', 'Nkolbisson, Yaoundé'],
  ]
  for (const [id, name, phone, email, address] of suppliers) {
    await db.collection('suppliers').doc(id).set({ name, contact: { phone, email, address }, notes: null, createdAt: daysAgo(120), updatedAt: daysAgo(120), _demo: true }); w()
  }

  // ---- Products (15) ----  [id, name, category, price, unitCost, reorderThreshold, supplierId]
  const products = [
    ['demo-prod-01', 'USB-C Charging Cable 2m', 'Accessories', 3500, 1500, 10, 'demo-sup-03'],
    ['demo-prod-02', 'Fast Charger 25W', 'Accessories', 9000, 4500, 8, 'demo-sup-03'],
    ['demo-prod-03', 'Wireless Earbuds Pro', 'Electronics', 22000, 12000, 6, 'demo-sup-01'],
    ['demo-prod-04', 'Power Bank 20000mAh', 'Electronics', 15000, 8000, 6, 'demo-sup-01'],
    ['demo-prod-05', 'Tempered Glass Screen Protector', 'Accessories', 2500, 800, 15, 'demo-sup-03'],
    ['demo-prod-06', 'Phone Case (Universal)', 'Accessories', 3000, 1000, 15, 'demo-sup-03'],
    ['demo-prod-07', 'Bluetooth Speaker Mini', 'Electronics', 18000, 9500, 5, 'demo-sup-01'],
    ['demo-prod-08', 'Smartwatch Fit Band', 'Electronics', 28000, 16000, 4, 'demo-sup-01'],
    ['demo-prod-09', 'Memory Card 128GB', 'Accessories', 12000, 6500, 8, 'demo-sup-03'],
    ['demo-prod-10', 'Digital Blood Pressure Monitor', 'Health', 32000, 19000, 4, 'demo-sup-02'],
    ['demo-prod-11', 'Infrared Thermometer', 'Health', 14000, 7000, 6, 'demo-sup-02'],
    ['demo-prod-12', 'Pulse Oximeter', 'Health', 11000, 5500, 6, 'demo-sup-02'],
    ['demo-prod-13', 'Vitamin C Supplement (60ct)', 'Health', 6500, 3000, 12, 'demo-sup-04'],
    ['demo-prod-14', 'Re-Youth Beverage', 'Health', 8500, 4000, 10, 'demo-sup-04'],
    ['demo-prod-15', 'First-Aid Kit Standard', 'Health', 9500, 4800, 5, 'demo-sup-02'],
  ]
  for (const [id, name, category, price, unitCost, reorderThreshold, supplierId] of products) {
    await db.collection('products').doc(id).set({ name, category, price, unitCost, reorderThreshold, sku: id.toUpperCase(), supplierId, active: true, createdAt: daysAgo(120), updatedAt: daysAgo(120), _demo: true }); w()
  }

  // ---- Services (9) ----  [id, name, category, price, durationMinutes, description]
  const services = [
    ['demo-svc-01', 'Device Repair — Basic', 'Repair', 5000, 30, 'Screen/port cleaning and minor fixes.'],
    ['demo-svc-02', 'Device Repair — Advanced', 'Repair', 15000, 90, 'Board-level diagnostics and component replacement.'],
    ['demo-svc-03', 'Screen Replacement', 'Repair', 25000, 60, 'Full display assembly replacement.'],
    ['demo-svc-04', 'Software Reinstall & Setup', 'Repair', 4000, 45, 'OS reinstall, data migration, configuration.'],
    ['demo-svc-05', 'Doctor Consultation', 'Clinical', 10000, 30, 'General medical consultation.'],
    ['demo-svc-06', 'Nursing Vitals & Intake', 'Clinical', 3000, 20, 'Vitals check and intake questionnaire.'],
    ['demo-svc-07', 'Wellness Massage', 'Spa', 12000, 60, 'Full-body relaxation massage.'],
    ['demo-svc-08', 'Facial Treatment', 'Spa', 9000, 45, 'Deep-cleanse facial.'],
    ['demo-svc-09', 'Health Screening Package', 'Clinical', 20000, 90, 'BP, glucose, oximetry and review.'],
  ]
  for (const [id, name, category, price, durationMinutes, description] of services) {
    await db.collection('services').doc(id).set({ name, category, price, durationMinutes, description, active: true, createdAt: daysAgo(120), updatedAt: daysAgo(120), _demo: true }); w()
  }

  // ---- Customers (16) ----  [id, name, phone, email, address, notes]
  const custNames = [
    'Achille Mvondo', 'Bernadette Ekwalla', 'Cédric Tchoumi', 'Delphine Nana', 'Emmanuel Biya Jr',
    'Florence Atangana', 'Georges Moukoko', 'Henriette Ngo Bell', 'Ismael Sadou', 'Josiane Kamga',
    'Kevin Ndongo', 'Lucie Beko', 'Martin Owona', 'Nadège Fouda', 'Olivier Essomba', 'Prisca Manga',
  ]
  const customers = custNames.map((name, i) => `demo-cust-${String(i + 1).padStart(2, '0')}`)
  for (let i = 0; i < custNames.length; i++) {
    const id = customers[i]
    await db.collection('customers').doc(id).set({
      name: custNames[i], phone: `+2376770${String(2000 + i).padStart(4, '0')}`,
      email: i % 3 === 0 ? `${custNames[i].split(' ')[0].toLowerCase()}@example.cm` : null,
      address: i % 2 === 0 ? ['Bonapriso, Douala', 'Mvog-Ada, Yaoundé', 'Deido, Douala', 'Essos, Yaoundé'][i % 4] : null,
      notes: i % 5 === 0 ? 'Loyal customer — prefers MTN MoMo.' : null,
      createdAt: daysAgo(100 - i), updatedAt: daysAgo(100 - i), _demo: true,
    }); w()
  }

  // ---- Stock + sales + movements (kept consistent) ----
  // Starting stock per product per branch; a few end up low for realistic low-stock alerts.
  const stock = {} // key `${branch}_${prodId}` -> running qty
  for (const [id] of products) for (const b of BRANCHES) stock[`${b}_${id}`] = 60
  // make some products scarce in one branch
  stock[`${DOUALA}_demo-prod-08`] = 5; stock[`${YAOUNDE}_demo-prod-10`] = 3; stock[`${DOUALA}_demo-prod-07`] = 6

  const PAY = ['cash', 'mtn_momo', 'orange_money']
  let saleCount = 0, moveCount = 0
  // 30 sales spread over 58 days
  for (let i = 0; i < 30; i++) {
    const branch = BRANCHES[i % 2]
    const when = daysAgo(58 - Math.floor(i * 1.9))
    const nItems = (i % 3) + 1
    const lineItems = []
    for (let k = 0; k < nItems; k++) {
      const useService = (i + k) % 4 === 3
      if (useService) {
        const s = services[(i + k) % services.length]
        const qty = 1
        lineItems.push({ type: 'service', itemId: s[0], name: s[1], unitPrice: s[3], quantity: qty, lineTotal: s[3] * qty })
      } else {
        const p = products[(i * 2 + k) % products.length]
        const qty = ((i + k) % 3) + 1
        lineItems.push({ type: 'product', itemId: p[0], name: p[1], unitPrice: p[3], quantity: qty, lineTotal: p[3] * qty })
      }
    }
    const subtotal = lineItems.reduce((s, l) => s + l.lineTotal, 0)
    const total = subtotal
    // payments: some split
    let payments
    if (i % 5 === 0) {
      const half = D(total / 2)
      payments = [{ method: 'cash', amount: half, reference: null }, { method: 'mtn_momo', amount: total - half, reference: `MP${240000 + i}` }]
    } else {
      const method = PAY[i % 3]
      payments = [{ method, amount: total, reference: method === 'cash' ? null : `${method === 'mtn_momo' ? 'MP' : 'OM'}${250000 + i}` }]
    }
    const voided = i % 11 === 10 // ~3 voided
    const customerId = i % 3 === 0 ? customers[i % customers.length] : null
    const saleId = `demo-sale-${String(i + 1).padStart(3, '0')}`
    await db.collection('sales').doc(saleId).set({
      branchId: branch, lineItems, subtotal, discountAmount: 0, taxAmount: 0, total, payments,
      cashierUid: CASHIER[branch], customerId, clientIdempotencyKey: null,
      voidedAt: voided ? daysAgo(58 - Math.floor(i * 1.9) - 1) : null,
      voidedBy: voided ? miladVoider(branch) : null, voidReason: voided ? 'Customer changed mind' : null,
      createdAt: when, saleDate: when, saleDateReason: null, _demo: true,
    }); saleCount++; w()
    // stock movements for product lines
    for (const l of lineItems) {
      if (l.type !== 'product') continue
      const key = `${branch}_${l.itemId}`
      stock[key] = Math.max(0, stock[key] - l.quantity)
      const mvId = `demo-mv-${saleId}-${l.itemId}`
      await db.collection('stockMovements').doc(mvId).set({
        productId: l.itemId, branchId: branch, type: 'sale', quantityDelta: -l.quantity,
        resultingQuantity: stock[key], reason: null, actorUid: CASHIER[branch], createdAt: when, transferId: null, saleId, _demo: true,
      }); moveCount++; w()
      if (voided) {
        stock[key] = stock[key] + l.quantity
        await db.collection('stockMovements').doc(`demo-mv-void-${saleId}-${l.itemId}`).set({
          productId: l.itemId, branchId: branch, type: 'void', quantityDelta: l.quantity,
          reason: null, actorUid: CASHIER[branch], createdAt: when, transferId: null, saleId, _demo: true,
        }); moveCount++; w()
      }
    }
  }
  function miladVoider(branch) { return branch === DOUALA ? 'miLAESfyqkcaFzxUa8FSkHVFxLv2' : 'AnjdNBVljEgvFveBzskXr4lGjVg2' }

  // a few restock movements (older) for a richer stock ledger
  for (let i = 0; i < 6; i++) {
    const [pid] = products[i]
    const b = BRANCHES[i % 2]
    await db.collection('stockMovements').doc(`demo-mv-restock-${i}`).set({
      productId: pid, branchId: b, type: 'restock', quantityDelta: 40, resultingQuantity: stock[`${b}_${pid}`] + 40,
      reason: 'Initial demo restock', actorUid: 'GI41PeIxDhb5wiWFZJnGx8hHM2x1', createdAt: daysAgo(70), transferId: null, _demo: true,
    }); moveCount++; w()
  }

  // final productStock (absolute) per product per branch
  for (const [id] of products) for (const b of BRANCHES) {
    await db.collection('productStock').doc(`${b}_${id}`).set({ branchId: b, productId: id, quantity: stock[`${b}_${id}`], updatedAt: daysAgo(1), _demo: true }); w()
  }

  // ---- Expenses (12) ----
  const expCats = ['Rent', 'Utilities', 'Supplies', 'Marketing', 'Maintenance', 'Transport']
  for (let i = 0; i < 12; i++) {
    const b = BRANCHES[i % 2]
    await db.collection('expenses').doc(`demo-exp-${String(i + 1).padStart(2, '0')}`).set({
      date: daysAgo(55 - i * 4), category: expCats[i % expCats.length],
      amount: [45000, 30000, 18000, 25000, 12000, 8000][i % 6], description: `${expCats[i % expCats.length]} — ${b === DOUALA ? 'Douala' : 'Yaoundé'} branch`,
      branchId: b, recordedBy: FINANCE, createdAt: daysAgo(55 - i * 4), _demo: true,
    }); w()
  }

  // ---- Payroll (6, one per HR staff) ----
  for (let i = 0; i < HR_STAFF.length; i++) {
    const [uid, b] = HR_STAFF[i]
    await db.collection('payrollRecords').doc(`demo-pay-${String(i + 1).padStart(2, '0')}`).set({
      staffId: uid, payPeriodStart: daysAgo(30), payPeriodEnd: daysAgo(1),
      grossAmount: [180000, 150000, 150000, 350000, 220000, 160000][i], branchId: b, recordedBy: FINANCE,
      notes: i === 0 ? 'Includes overtime.' : null, createdAt: daysAgo(2), _demo: true,
    }); w()
  }

  // ---- Leave requests (8, varied status) ----
  const leaveTypes = ['annual', 'sick', 'unpaid', 'other']
  const leaveStatus = ['pending', 'approved', 'rejected']
  for (let i = 0; i < 8; i++) {
    const [uid, b] = HR_STAFF[i % HR_STAFF.length]
    const start = daysAgo(20 - i * 2), end = new Date(start.getTime() + (1 + (i % 3)) * 86400000)
    const status = leaveStatus[i % 3]
    await db.collection('leaveRequests').doc(`demo-leave-${String(i + 1).padStart(2, '0')}`).set({
      staffId: uid, branchId: b, type: leaveTypes[i % 4], startDate: start, endDate: end,
      reason: i % 2 === 0 ? 'Family matters' : null, status,
      reviewedBy: status === 'pending' ? null : 'yIYolBfQpwRqZpqNzmajLPbNpR82',
      reviewedAt: status === 'pending' ? null : daysAgo(19 - i * 2),
      reviewNote: status === 'rejected' ? 'Insufficient coverage that week.' : null,
      createdAt: daysAgo(21 - i * 2), _demo: true,
    }); w()
  }

  // ---- Attendance (last 5 working days, each HR staff) ----
  for (let d = 1; d <= 5; d++) {
    const day = daysAgo(d)
    const dateStr = day.toISOString().slice(0, 10)
    for (const [uid, b] of HR_STAFF) {
      const checkIn = new Date(day); checkIn.setHours(8, (uid.charCodeAt(0) % 30), 0, 0)
      const checkOut = new Date(day); checkOut.setHours(17, (uid.charCodeAt(1) % 30), 0, 0)
      await db.collection('attendance').doc(`demo-att-${dateStr}-${uid}`).set({
        staffId: uid, branchId: b, date: dateStr, status: 'checked_out',
        checkInAt: checkIn, checkOutAt: checkOut, createdAt: checkIn, _demo: true,
      }); w()
    }
  }

  console.log('BATCH 1 seeded. total writes:', writes, '| sales:', saleCount, '| movements:', moveCount)
  process.exit(0)
}
main().catch((e) => { console.error('SEED ERROR', e); process.exit(1) })
