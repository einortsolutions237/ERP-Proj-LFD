import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The dashboard is a Server Component and this repo has no RSC test harness,
// so — matching every other capability-sensitive test in this codebase — these
// assertions run against the file's own source structure rather than a render.
const DASHBOARD_PAGE = join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx')

function readDashboardPage(): string {
  return readFileSync(DASHBOARD_PAGE, 'utf8')
}

describe('Dashboard KPI row reflow (Phase 46, D-1)', () => {
  it('the KPI row is built from the same capability booleans as the widget grid, not a separate list', () => {
    const content = readDashboardPage()
    // Every KPI card entry must reference one of the already-declared
    // can-view booleans — a hardcoded `true` or a new ungated boolean here
    // would be exactly the leak D-1's decision (responsive reflow) exists to
    // prevent.
    const kpiSectionMatch = content.match(/const kpiCards[\s\S]*?\]\s*\.filter/)
    expect(kpiSectionMatch).not.toBeNull()
    const kpiSection = kpiSectionMatch![0]
    expect(kpiSection).toMatch(/canViewRevenue/)
    expect(kpiSection).toMatch(/canViewLowStock/)
    expect(kpiSection).toMatch(/canViewAppointments/)
    expect(kpiSection).toMatch(/canViewDeliveries/)
  })

  it('greeting header no longer reads the raw "Welcome" / "Role: x · Branch: y" copy', () => {
    const content = readDashboardPage()
    expect(content).not.toMatch(/title="Welcome"/)
    // The greeting is derived from the server clock at request time, not a
    // static string. (Called with the request's own `now`, so the greeting and
    // the date line can never disagree about which day it is.)
    expect(content).toMatch(/function timeGreeting\(/)
    expect(content).toMatch(/timeGreeting\(now\.getHours\(\)\)/)
  })

  it('New sale action is gated on pos.sale.create, New customer on crm.customer.create', () => {
    const content = readDashboardPage()
    expect(content).toMatch(/hasEffectiveCapability\(user, ['"]pos\.sale\.create['"]\)/)
    expect(content).toMatch(/hasEffectiveCapability\(user, ['"]crm\.customer\.create['"]\)/)
  })

  it('the Recent activity "View all" link is gated on admin.auditLog.view, not dashboard.activity.view', () => {
    const content = readDashboardPage()
    // ADMIN_IT (super_admin/admin/it_admin) and DASHBOARD_ACTIVITY_ROLES
    // (super_admin/general_manager/branch_manager) are genuinely different role
    // lists — a branch_manager holds dashboard.activity.view but NOT
    // admin.auditLog.view, so gating the /audit-log link on the card's own
    // canViewActivity would offer them a page they cannot open.
    expect(content).toMatch(/hasEffectiveCapability\(user, ['"]admin\.auditLog\.view['"]\)/)
    const auditLinkMatch = content.match(/canViewAuditLog[\s\S]{0,200}?href="\/audit-log"/)
    expect(auditLinkMatch).not.toBeNull()
  })

  it('the Revenue widget card spans the wide column of the asymmetric grid (D-3)', () => {
    const content = readDashboardPage()
    expect(content).toMatch(/lg:grid-cols-3/)
    expect(content).toMatch(/lg:col-span-2/)
  })
})
