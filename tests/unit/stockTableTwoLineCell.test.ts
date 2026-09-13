import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('StockTable merges Product+SKU into TwoLineCell (Phase 47, TD-19)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'stock', 'StockTable.tsx'),
    'utf8'
  )

  it('imports TwoLineCell from the DataTable primitive', () => {
    expect(content).toContain('TwoLineCell')
    expect(content).toMatch(/import \{[\s\S]*TwoLineCell[\s\S]*\} from '@\/components\/ui\/DataTable'/)
  })

  it('desktop table has one Product header cell, not a separate SKU header cell', () => {
    expect(content).toContain('<DataTableHeadCell>Product</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>SKU</DataTableHeadCell>')
  })

  it('desktop column count is reduced by one to match the merged column', () => {
    expect(content).toContain('const columnCount = (showBranch ? 5 : 4) + (showActions ? 1 : 0)')
  })

  it('renders the merged cell with productName as primary and sku as secondary', () => {
    expect(content).toContain(
      '<TwoLineCell primary={row.productName} secondary={row.sku} title={row.productName} />'
    )
  })
})
