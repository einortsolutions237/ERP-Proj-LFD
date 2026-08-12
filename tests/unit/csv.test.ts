import { describe, it, expect } from 'vitest'
import { toCsv } from '@/lib/csv'

describe('toCsv formula-injection guard', () => {
  it("prefixes string cells starting with a formula trigger", () => {
    for (const trigger of ['=', '+', '-', '@', '\t', '\r']) {
      const out = toCsv(['h'], [[`${trigger}cmd`]])
      // second line is the data row; it must start the value with a quote
      const dataCell = out.split('\n')[1]
      expect(dataCell.startsWith("'") || dataCell.startsWith('"\'')).toBe(true)
    }
  })
  it('leaves a normal string cell unchanged', () => {
    expect(toCsv(['h'], [['hello']])).toBe('h\nhello')
  })
  it('never modifies numeric cells, including negatives', () => {
    expect(toCsv(['h'], [[-5]])).toBe('h\n-5')
    expect(toCsv(['h'], [[42]])).toBe('h\n42')
  })
  it('still escapes quotes/commas/newlines after prefixing', () => {
    const out = toCsv(['h'], [['=a,b']])
    // comma forces quoting; the leading quote-prefix is inside the quotes
    expect(out.split('\n')[1]).toBe('"\'=a,b"')
  })
})
