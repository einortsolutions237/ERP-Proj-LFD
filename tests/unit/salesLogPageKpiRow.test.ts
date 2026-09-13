import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Sales log page shows a KPI row (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'pos', 'sales', 'page.tsx'),
    'utf8'
  )

  it('imports Card, StatSummary, and formatCurrency', () => {
    expect(content).toContain("import Card from '@/components/ui/Card'")
    expect(content).toContain("import StatSummary from '@/components/ui/StatSummary'")
    expect(content).toContain("import { formatCurrency } from '@/lib/format'")
  })

  it('computes a same-calendar-day subset of sales', () => {
    expect(content).toContain('isSameDay')
  })

  it('excludes voided sales from the revenue total but counts all of today\'s transactions', () => {
    expect(content).toMatch(/todaySales\.filter\(\(s\) => !s\.voided\)/)
    expect(content).toContain('todaySales.length')
  })

  it('surfaces the voided count as a delta rather than hiding it', () => {
    expect(content).toContain('todayVoidedCount')
    expect(content).toContain('delta=')
  })

  it('renders both KPI cards', () => {
    expect(content).toContain('label="Revenue today"')
    expect(content).toContain('label="Transactions today"')
  })
})
