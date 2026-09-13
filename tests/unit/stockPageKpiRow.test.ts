import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Stock page shows a KPI row (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'stock', 'page.tsx'),
    'utf8'
  )

  it('imports Card and StatSummary', () => {
    expect(content).toContain("import Card from '@/components/ui/Card'")
    expect(content).toContain("import StatSummary from '@/components/ui/StatSummary'")
  })

  it('computes total tracked products (distinct by productId) and critical (low-stock) count from the existing rows array', () => {
    expect(content).toContain('new Set(rows.map((r) => r.productId)).size')
    expect(content).toMatch(/rows\.filter\(\(r\) => r\.lowStock\)\.length/)
  })

  it('renders both StatSummary cards with the danger tone on the critical count', () => {
    expect(content).toContain('label="Total products tracked"')
    expect(content).toContain('label="Critical stock"')
    expect(content).toContain('tone="danger"')
  })
})
