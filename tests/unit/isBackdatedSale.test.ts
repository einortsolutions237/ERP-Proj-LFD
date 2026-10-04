import { describe, it, expect } from 'vitest'
import { isBackdatedSale } from '@/lib/pos/isBackdatedSale'

describe('isBackdatedSale', () => {
  it('is false when saleDate and createdAt fall on the same UTC calendar day', () => {
    const createdAt = new Date('2026-10-04T14:32:00.000Z')
    const saleDate = new Date('2026-10-04T00:00:00.000Z')
    expect(isBackdatedSale(saleDate, createdAt)).toBe(false)
  })

  it('is true when saleDate is an earlier calendar day than createdAt', () => {
    const createdAt = new Date('2026-10-04T14:32:00.000Z')
    const saleDate = new Date('2026-09-20T00:00:00.000Z')
    expect(isBackdatedSale(saleDate, createdAt)).toBe(true)
  })

  it('is false when saleDate and createdAt are the exact same instant', () => {
    const now = new Date('2026-10-04T14:32:00.000Z')
    expect(isBackdatedSale(now, now)).toBe(false)
  })
})
