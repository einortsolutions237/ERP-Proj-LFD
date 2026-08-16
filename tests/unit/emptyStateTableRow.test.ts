import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('EmptyStateRow table-aware variant (Phase 46, D-18)', () => {
  it('DataTable.tsx exports EmptyStateRow', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'ui', 'DataTable.tsx'),
      'utf8'
    )
    expect(content).toMatch(/export function EmptyStateRow/)
  })
})
