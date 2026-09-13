import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('CustomerTable merges Name+Phone into TwoLineCell (Phase 47, TD-19)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'customers', 'CustomerTable.tsx'),
    'utf8'
  )

  it('imports TwoLineCell from the DataTable primitive', () => {
    expect(content).toMatch(/import \{[\s\S]*TwoLineCell[\s\S]*\} from '@\/components\/ui\/DataTable'/)
  })

  it('desktop table has one Customer header cell, not separate Name and Phone cells', () => {
    expect(content).toContain('<DataTableHeadCell>Customer</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>Name</DataTableHeadCell>')
    expect(content).not.toContain('<DataTableHeadCell>Phone</DataTableHeadCell>')
  })

  it('renders the merged cell with name as primary and phone as secondary', () => {
    expect(content).toContain(
      '<TwoLineCell primary={row.name} secondary={row.phone} title={row.name} />'
    )
  })

  it('both EmptyStateRow colSpans are reduced by one to 3', () => {
    const matches = content.match(/colSpan=\{3\}/g) ?? []
    expect(matches.length).toBe(2)
    expect(content).not.toContain('colSpan={4}')
  })
})
