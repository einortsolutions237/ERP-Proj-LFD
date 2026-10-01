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
}
