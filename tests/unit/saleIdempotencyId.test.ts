import { describe, it, expect } from 'vitest'
import { saleIdempotencyDocId } from '@/lib/idempotency'

describe('saleIdempotencyDocId', () => {
  it('is deterministic for the same key', () => {
    expect(saleIdempotencyDocId('abc-123')).toBe(saleIdempotencyDocId('abc-123'))
  })
  it('differs for different keys', () => {
    expect(saleIdempotencyDocId('abc-123')).not.toBe(saleIdempotencyDocId('abc-124'))
  })
  it('produces a Firestore-safe id (64 hex chars, no slashes)', () => {
    const id = saleIdempotencyDocId('any/key:with weird\\chars')
    expect(id).toMatch(/^[0-9a-f]{64}$/)
  })
})
