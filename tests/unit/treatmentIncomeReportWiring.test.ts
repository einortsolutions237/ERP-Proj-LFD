import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NAV_GROUPS } from '@/components/layout/Sidebar'

describe('Treatment Income report page', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'reports', 'treatment-income', 'page.tsx'),
    'utf8'
  )

  it('is gated by reports.treatmentIncome.view', () => {
    expect(content).toContain("requireCapability('reports.treatmentIncome.view')")
  })

  it('offers CSV export via the shared DownloadCsvButton/toCsv pattern', () => {
    expect(content).toContain('DownloadCsvButton')
    expect(content).toContain('toCsv(')
  })

  it('is not wired into P&L anywhere — it reads from buildTreatmentIncomeReport only', () => {
    expect(content).toContain('buildTreatmentIncomeReport')
    expect(content).not.toContain('buildPnlReport')
  })
})

describe('Sidebar nav', () => {
  it('has a Treatment Income link in the COMMERCE group, gated by reports.treatmentIncome.view', () => {
    const commerce = NAV_GROUPS.find((g) => g.group === 'COMMERCE')!
    const link = commerce.links.find((l) => l.href === '/reports/treatment-income')
    expect(link).toBeDefined()
    expect(link!.capability).toBe('reports.treatmentIncome.view')
  })
})
