import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Dashboard card grid keeps the revenue chart card first in DOM order (Phase 46.1, Spec §3.2)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx'),
    'utf8'
  )

  it('renders the revenue-trend DashboardCard before every other conditional card', () => {
    const revenueIndex = content.indexOf('Revenue — last 30 days')
    const otherTitles = [
      'Upcoming appointments',
      'title="Low stock"',
      'Pending deliveries',
      'Recent activity',
      'Pending lab orders',
      'Pending leave approvals',
    ]
    expect(revenueIndex).toBeGreaterThan(-1)
    for (const title of otherTitles) {
      const idx = content.indexOf(title)
      expect(idx).toBeGreaterThan(-1)
      expect(revenueIndex).toBeLessThan(idx)
    }
  })
})
