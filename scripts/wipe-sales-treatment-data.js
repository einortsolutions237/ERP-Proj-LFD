// One-time "go-live reset" against real erp-lfd — wipes sales, treatment
// plans/payments, and expenses, restores productStock quantities to what
// they'd be without those sales, and resets the sales/treatment-payment
// receipt counters to start fresh. Products, services, customers, staff,
// branches, and every clinical `treatments` record (diagnosis/prescription)
// are left completely untouched — a treatment's own `linkedSaleId` is set
// to null if it pointed to a deleted sale (avoids a dangling reference),
// nothing else about that record changes.
//
// Deleted entirely: sales, saleIdempotency, pendingDeliveries,
// treatmentPlans, treatmentPayments, expenses, and every stockMovements
// doc with a saleId (type 'sale'/'delivery_fulfillment'/'void' — restock/
// transfer/adjustment movements are untouched, they aren't sales data).
// counters/salesReceiptNumber and counters/treatmentPaymentReceiptNumber
// are deleted too (a missing counter doc already behaves as "start at 1"
// in both routes, confirmed by reading their own fallback logic).
//
// Usage (always run --dry-run first and read the summary before --execute):
//   node scripts/wipe-sales-treatment-data.js --dry-run
//   node scripts/wipe-sales-treatment-data.js --execute
const fs = require('fs'); const path = require('path')
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (!m) continue
  let v = m[2]; if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1); process.env[m[1]] = v
}
const { initializeApp, cert } = require('firebase-admin/app')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const app = initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
}) })
const db = getFirestore(app, 'default')

const EXECUTE = process.argv.includes('--execute')
const DRY_RUN = !EXECUTE

// Commits every 400 ops (Firestore's limit is 500; same conservative
// margin this project's other batched admin scripts already use).
class BatchWriter {
  constructor() { this.batch = db.batch(); this.count = 0; this.totalCommitted = 0 }
  async _maybeFlush() {
    if (this.count >= 400) await this.flush()
  }
  async delete(ref) {
    if (DRY_RUN) { this.totalCommitted++; return }
    this.batch.delete(ref); this.count++; this.totalCommitted++
    await this._maybeFlush()
  }
  async update(ref, data) {
    if (DRY_RUN) { this.totalCommitted++; return }
    this.batch.update(ref, data); this.count++; this.totalCommitted++
    await this._maybeFlush()
  }
  // merge:true so a productStock doc that happens not to exist (shouldn't
  // happen once a sale ever touched it, but costs nothing to be safe)
  // doesn't throw mid-script the way batch.update() would.
  async setMerge(ref, data) {
    if (DRY_RUN) { this.totalCommitted++; return }
    this.batch.set(ref, data, { merge: true }); this.count++; this.totalCommitted++
    await this._maybeFlush()
  }
  async flush() {
    if (this.count === 0) return
    await this.batch.commit()
    this.batch = db.batch(); this.count = 0
  }
}

async function main() {
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'EXECUTE (real deletion)'}`)
  console.log('')

  const writer = new BatchWriter()

  // ---- Reads first (this is a script, not a transaction, but we still
  // gather everything before writing anything so the dry-run summary is
  // complete and the execute pass doesn't re-read mid-flight). ----
  const [salesSnap, stockMovementsSnap, pendingDeliveriesSnap, saleIdempotencySnap, treatmentPlansSnap, treatmentPaymentsSnap, expensesSnap, treatmentsSnap, salesCounterSnap, treatmentPaymentCounterSnap] =
    await Promise.all([
      db.collection('sales').get(),
      db.collection('stockMovements').get(),
      db.collection('pendingDeliveries').get(),
      db.collection('saleIdempotency').get(),
      db.collection('treatmentPlans').get(),
      db.collection('treatmentPayments').get(),
      db.collection('expenses').get(),
      db.collection('treatments').get(),
      db.collection('counters').doc('salesReceiptNumber').get(),
      db.collection('counters').doc('treatmentPaymentReceiptNumber').get(),
    ])

  const saleLinkedMovements = stockMovementsSnap.docs.filter((d) => d.data().saleId != null)
  const linkedTreatments = treatmentsSnap.docs.filter((d) => d.data().linkedSaleId != null)

  // Net stock delta per `${branchId}_${productId}` across every sale-linked
  // movement being deleted (sale/delivery_fulfillment are negative, void
  // reversals are positive) — restoring stock means adding back the
  // NEGATION of this net sum, so an already-voided sale's units (net 0)
  // are correctly left untouched.
  const netDeltaByKey = new Map()
  for (const d of saleLinkedMovements) {
    const data = d.data()
    const key = `${data.branchId}_${data.productId}`
    netDeltaByKey.set(key, (netDeltaByKey.get(key) ?? 0) + (data.quantityDelta ?? 0))
  }

  console.log('--- What will be deleted ---')
  console.log('sales:', salesSnap.size)
  console.log('stockMovements (sale-linked only; restock/transfer/adjustment untouched):', saleLinkedMovements.length, 'of', stockMovementsSnap.size, 'total')
  console.log('pendingDeliveries:', pendingDeliveriesSnap.size)
  console.log('saleIdempotency:', saleIdempotencySnap.size)
  console.log('treatmentPlans:', treatmentPlansSnap.size)
  console.log('treatmentPayments:', treatmentPaymentsSnap.size)
  console.log('expenses:', expensesSnap.size)
  console.log('counters/salesReceiptNumber exists:', salesCounterSnap.exists, salesCounterSnap.exists ? `(current: ${salesCounterSnap.data().current})` : '')
  console.log('counters/treatmentPaymentReceiptNumber exists:', treatmentPaymentCounterSnap.exists, treatmentPaymentCounterSnap.exists ? `(current: ${treatmentPaymentCounterSnap.data().current})` : '')
  console.log('')
  console.log('--- What will be adjusted (not deleted) ---')
  console.log(`productStock quantity restorations across ${netDeltaByKey.size} product+branch combinations:`)
  for (const [key, netDelta] of netDeltaByKey.entries()) {
    if (netDelta !== 0) console.log(`  ${key}: ${netDelta} net (will restore +${-netDelta})`)
  }
  console.log(`treatments.linkedSaleId cleared (field set to null, record otherwise untouched): ${linkedTreatments.length}`)
  console.log('')
  console.log('--- Explicitly NOT touched ---')
  console.log('products, services, customers, staff, branches, auditLogs, treatments (content), restock/transfer/adjustment stockMovements')
  console.log('')

  if (DRY_RUN) {
    console.log('Dry run only — nothing was written. Re-run with --execute to apply.')
    return
  }

  // ---- Writes ----
  for (const d of salesSnap.docs) await writer.delete(d.ref)
  for (const d of saleLinkedMovements) await writer.delete(d.ref)
  for (const d of pendingDeliveriesSnap.docs) await writer.delete(d.ref)
  for (const d of saleIdempotencySnap.docs) await writer.delete(d.ref)
  for (const d of treatmentPlansSnap.docs) await writer.delete(d.ref)
  for (const d of treatmentPaymentsSnap.docs) await writer.delete(d.ref)
  for (const d of expensesSnap.docs) await writer.delete(d.ref)
  for (const d of linkedTreatments) await writer.update(d.ref, { linkedSaleId: null })
  if (salesCounterSnap.exists) await writer.delete(salesCounterSnap.ref)
  if (treatmentPaymentCounterSnap.exists) await writer.delete(treatmentPaymentCounterSnap.ref)

  for (const [key, netDelta] of netDeltaByKey.entries()) {
    if (netDelta === 0) continue
    await writer.setMerge(db.collection('productStock').doc(key), { quantity: FieldValue.increment(-netDelta) })
  }

  await writer.flush()
  console.log(`Done. ${writer.totalCommitted} writes applied.`)
}

main().catch((err) => { console.error(err); process.exit(1) })
