export interface ProductStock {
  id: string
  branchId: string
  productId: string
  quantity: number
  updatedAt: FirebaseFirestore.Timestamp
}

export type StockMovementType = 'restock' | 'adjustment' | 'waste' | 'transfer_out' | 'transfer_in' | 'sale' | 'void' | 'delivery_fulfillment'

export interface StockMovement {
  id: string
  productId: string
  branchId: string
  type: StockMovementType
  quantityDelta: number
  reason: string | null
  actorUid: string
  createdAt: FirebaseFirestore.Timestamp
  transferId: string | null
  saleId: string | null   // set to the sales/{saleId} doc id for type 'sale', 'void', and 'delivery_fulfillment'; null for every other movement type
  resultingQuantity: number | undefined   // productStock.quantity after this movement; written by the four decrement/adjust paths (sale/fulfillment/movement/transfer). Absent on 'void' movements and on older pre-TD-2 docs, hence `| undefined`.
}
