import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('LowStockWidget adopts TwoLineCell + progress bar (Phase 46, D-16)', () => {
  it('imports TwoLineCell from the DataTable primitive', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'LowStockWidget.tsx'),
      'utf8'
    )
    expect(content).toMatch(/TwoLineCell.*from ['"]@\/components\/ui\/DataTable['"]/)
  })

  it('no longer renders the raw mono "quantity / reorderThreshold" fraction as the sole indicator', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'LowStockWidget.tsx'),
      'utf8'
    )
    // A progress-bar element must be present alongside the numeric readout.
    expect(content).toContain('role="progressbar"')
  })
})
