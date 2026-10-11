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
}
