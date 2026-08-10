import { createHash } from 'node:crypto'

// A client-supplied idempotency key can contain any string (including '/'),
// which is not a legal Firestore document ID. Hashing it to fixed-length hex
// guarantees a valid, collision-resistant doc ID for the saleIdempotency
// companion collection.
export function saleIdempotencyDocId(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}
