export interface TreatmentPlan {
  id: string
  customerId: string
  treatmentId: string | null
  branchId: string
  totalCost: number
  amountPaid: number
  firstPaymentAt: FirebaseFirestore.Timestamp | null
  status: 'active' | 'completed'
  createdBy: string
  createdAt: FirebaseFirestore.Timestamp
  updatedAt: FirebaseFirestore.Timestamp
}

export interface TreatmentPayment {
  id: string
  planId: string
  customerId: string
  branchId: string
  amount: number
  method: 'cash' | 'mtn_momo' | 'orange_money'
  reference: string | null
  recordedBy: string
  createdAt: FirebaseFirestore.Timestamp
  // Sequential, own counter (counters/treatmentPaymentReceiptNumber) — a
  // separate sequence from the sales receipt counter (Phase 48), since a
  // treatment-plan installment is not a sale. `number | null` (not just
  // `number`) because any payment recorded before this field existed has
  // none — same honest typing Sale.receiptNumber already uses for the
  // identical reason.
  receiptNumber: number | null
  // Snapshotted inside the SAME transaction that writes this payment, from
  // values already computed there (plan.totalCost, plan.amountPaid,
  // newAmountPaid) — zero extra reads. A printed/reprinted receipt must
  // show what was true AT THE TIME of this payment, immutably, the same
  // way a sale snapshots its line items' name/price rather than pointing
  // at the live catalog — editing totalCost later (an explicitly supported,
  // audited action) must never silently rewrite what an already-issued
  // receipt says. Optional because any payment recorded before this field
  // existed has none; getTreatmentPaymentDetail falls back to recomputing
  // from the plan's current totalCost and its other payments' amounts for
  // those only.
  totalCostAtPayment?: number
  amountPaidBeforeThisPayment?: number
  amountPaidAfterThisPayment?: number
}
