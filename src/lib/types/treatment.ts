export interface Treatment {
  id: string
  customerId: string
  // The clinically-responsible doctor — always a real staff member with
  // role 'doctor' (or the actor themselves, if they authored this directly
  // via clinical.record.create). Never the on-behalf recorder's own uid.
  doctorUid: string
  branchId: string
  date: FirebaseFirestore.Timestamp
  diagnosis: string
  notes: string | null
  prescription: string | null
  linkedSaleId: string | null
  createdAt: FirebaseFirestore.Timestamp
  updatedAt: FirebaseFirestore.Timestamp
  // Phase 53 — who actually submitted this record. Equal to doctorUid for a
  // doctor's own direct entry; the recorder's own uid when entered on a
  // doctor's behalf (clinical.record.createOnBehalf). Optional because any
  // treatment recorded before this field existed has none — same honest
  // optionality this project already uses for Sale.receiptNumber and
  // TreatmentPayment's snapshot fields, for the identical reason.
  recordedBy?: string
}
