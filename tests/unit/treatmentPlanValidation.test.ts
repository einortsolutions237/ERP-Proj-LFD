import { describe, it, expect } from 'vitest'
import { isPositiveNumber } from '@/lib/validation'

describe('isPositiveNumber', () => {
  it('accepts positive finite numbers', () => {
    expect(isPositiveNumber(1)).toBe(true)
    expect(isPositiveNumber(400000)).toBe(true)
    expect(isPositiveNumber(0.5)).toBe(true)
  })

  it('rejects zero, negatives, non-numbers, and non-finite values', () => {
    expect(isPositiveNumber(0)).toBe(false)
    expect(isPositiveNumber(-5)).toBe(false)
    expect(isPositiveNumber('100')).toBe(false)
    expect(isPositiveNumber(null)).toBe(false)
    expect(isPositiveNumber(undefined)).toBe(false)
    expect(isPositiveNumber(Infinity)).toBe(false)
    expect(isPositiveNumber(NaN)).toBe(false)
  })
})
