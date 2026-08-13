import { describe, it, expect } from 'vitest'
import { formatCurrency } from '@/lib/format'

// Intl.NumberFormat output for XAF varies by Node/ICU version: the currency
// symbol may render as "FCFA", "F CFA", or "XAF"; its position varies; and
// grouping/space characters are frequently NBSP (U+00A0) or narrow-NBSP
// (U+202F) rather than ASCII spaces. So these assertions never match an exact
// string — they check meaningful, ICU-stable properties instead.

// Strip everything except digits and a leading sign to recover the numeric core.
const digitsOnly = (s: string) => s.replace(/[^\d]/g, '')

describe('formatCurrency', () => {
  it('renders XAF with no fractional part (integer currency)', () => {
    const out = formatCurrency(1234.56)
    // No decimal fraction should survive: neither ".56" nor ",56".
    expect(out).not.toMatch(/[.,]\d/)
    // Rounds 1234.56 -> 1235; the numeric core is exactly those digits.
    expect(digitsOnly(out)).toBe('1235')
  })

  it('rounds half-up-ish per ICU (100.6 -> 101)', () => {
    const out = formatCurrency(100.6)
    expect(digitsOnly(out)).toBe('101')
    expect(out).not.toMatch(/[.,]\d/)
  })

  it('preserves all significant digits with thousands grouping', () => {
    const out = formatCurrency(1234567)
    // Whatever grouping character ICU used, the digits appear in order.
    expect(digitsOnly(out)).toBe('1234567')
    // Grouping means the raw string is longer than the bare digit run.
    expect(out.length).toBeGreaterThan('1234567'.length)
  })

  it('handles zero sanely', () => {
    const out = formatCurrency(0)
    expect(digitsOnly(out)).toBe('0')
    expect(out).not.toMatch(/[.,]\d/)
  })

  it('handles negative values with a sign', () => {
    const out = formatCurrency(-500)
    expect(digitsOnly(out)).toBe('500')
    // A minus sign is present in some form (ASCII '-' or Unicode U+2212).
    expect(out).toMatch(/[-−]/)
  })
})
