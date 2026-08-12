import { describe, it, expect } from 'vitest'
import {
  isNonEmptyString, isPositiveInteger, isNonNegativeNumber, isNonZeroInteger,
  isBoundedString, MAX_STRING, MAX_TEXT,
} from '@/lib/validation'

describe('validation module', () => {
  it('isNonEmptyString', () => {
    expect(isNonEmptyString('a')).toBe(true)
    expect(isNonEmptyString('  ')).toBe(false)
    expect(isNonEmptyString('')).toBe(false)
    expect(isNonEmptyString(5)).toBe(false)
    expect(isNonEmptyString(null)).toBe(false)
  })
  it('isPositiveInteger', () => {
    expect(isPositiveInteger(3)).toBe(true)
    expect(isPositiveInteger(0)).toBe(false)
    expect(isPositiveInteger(-1)).toBe(false)
    expect(isPositiveInteger(1.5)).toBe(false)
    expect(isPositiveInteger('3')).toBe(false)
  })
  it('isNonNegativeNumber', () => {
    expect(isNonNegativeNumber(0)).toBe(true)
    expect(isNonNegativeNumber(2.5)).toBe(true)
    expect(isNonNegativeNumber(-0.1)).toBe(false)
    expect(isNonNegativeNumber(NaN)).toBe(false)
    expect(isNonNegativeNumber('0')).toBe(false)
  })
  it('isNonZeroInteger', () => {
    expect(isNonZeroInteger(-2)).toBe(true)
    expect(isNonZeroInteger(0)).toBe(false)
    expect(isNonZeroInteger(1.5)).toBe(false)
  })
  it('cap constants', () => {
    expect(MAX_STRING).toBe(500)
    expect(MAX_TEXT).toBe(5000)
  })
  it('isBoundedString: default MAX_STRING', () => {
    expect(isBoundedString('a')).toBe(true)
    expect(isBoundedString('x'.repeat(500))).toBe(true)
    expect(isBoundedString('x'.repeat(501))).toBe(false)
    expect(isBoundedString('')).toBe(false)
    expect(isBoundedString('   ')).toBe(false)
    expect(isBoundedString(5)).toBe(false)
  })
  it('isBoundedString: explicit MAX_TEXT', () => {
    expect(isBoundedString('x'.repeat(5000), MAX_TEXT)).toBe(true)
    expect(isBoundedString('x'.repeat(5001), MAX_TEXT)).toBe(false)
  })
  it('isBoundedString measures trimmed length', () => {
    expect(isBoundedString('  ' + 'x'.repeat(500) + '  ')).toBe(true) // trims to 500
  })
})
