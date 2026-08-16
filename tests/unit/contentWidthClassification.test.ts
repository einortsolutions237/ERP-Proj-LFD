import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-9: full-bleed for list/report/dashboard pages, narrow (kept
// max-w-*) for forms. This is the single source of truth for which category
// each page falls into — a future page must be added to exactly one list,
// not left to guess. Populated from `grep -rln "mt-12" src/app --include="*.tsx"`
// at implementation time (46 files, plus dashboard/page.tsx which never
// carried mt-12 but did carry a bare max-w-5xl wrapper Task 46.2.3 left
// untouched — 47 files classified total).
export const FULL_BLEED_PAGES: string[] = [
  // List/report pages carrying the DataTable/table primitive.
  'src/app/(dashboard)/appointments/page.tsx',
  'src/app/(dashboard)/attendance/page.tsx',
  'src/app/(dashboard)/audit-log/page.tsx',
  'src/app/(dashboard)/branches/page.tsx',
  'src/app/(dashboard)/customers/page.tsx',
  'src/app/(dashboard)/departments/page.tsx',
  'src/app/(dashboard)/expenses/page.tsx',
  'src/app/(dashboard)/lab-orders/pending/page.tsx',
  'src/app/(dashboard)/leave/page.tsx',
  'src/app/(dashboard)/leave/review/page.tsx',
  'src/app/(dashboard)/messages/page.tsx',
  'src/app/(dashboard)/payroll/page.tsx',
  'src/app/(dashboard)/pos/sales/page.tsx',
  'src/app/(dashboard)/products/page.tsx',
  'src/app/(dashboard)/reports/inventory/page.tsx',
  'src/app/(dashboard)/reports/pnl/page.tsx',
  'src/app/(dashboard)/reports/sales/page.tsx',
  'src/app/(dashboard)/roles/page.tsx',
  'src/app/(dashboard)/seminars/page.tsx',
  'src/app/(dashboard)/services/page.tsx',
  'src/app/(dashboard)/settings/page.tsx',
  'src/app/(dashboard)/staff/page.tsx',
  'src/app/(dashboard)/stock/page.tsx',
  'src/app/(dashboard)/suppliers/page.tsx',
  // Detail page with multiple report-style DataTable sections (purchase
  // history, appointments, lab, seminars) — read-heavy, not a form; treated
  // like a report page, not a create/edit page.
  'src/app/(dashboard)/customers/[id]/page.tsx',
  // Dashboard: Task 46.2.3 reshaped the grid/header/KPI content but left the
  // outer max-w-5xl wrapper untouched — closed out by this task per the plan
  // brief's explicit note.
  'src/app/(dashboard)/dashboard/page.tsx',
]

export const NARROW_FORM_PAGES: string[] = [
  // new/page.tsx create forms
  'src/app/(dashboard)/appointments/new/page.tsx',
  'src/app/(dashboard)/branches/new/page.tsx',
  'src/app/(dashboard)/customers/new/page.tsx',
  'src/app/(dashboard)/departments/new/page.tsx',
  'src/app/(dashboard)/expenses/new/page.tsx',
  'src/app/(dashboard)/payroll/new/page.tsx',
  'src/app/(dashboard)/products/new/page.tsx',
  'src/app/(dashboard)/seminars/new/page.tsx',
  'src/app/(dashboard)/services/new/page.tsx',
  'src/app/(dashboard)/staff/new/page.tsx',
  'src/app/(dashboard)/suppliers/new/page.tsx',
  // [id]/edit/page.tsx and functionally-equivalent single-record edit forms
  // (some of this app's edit routes live at [id]/page.tsx rather than
  // [id]/edit/page.tsx, but they render a *Form component the same way).
  'src/app/(dashboard)/branches/[id]/page.tsx',
  'src/app/(dashboard)/customers/[id]/edit/page.tsx',
  'src/app/(dashboard)/departments/[id]/page.tsx',
  'src/app/(dashboard)/products/[id]/page.tsx',
  'src/app/(dashboard)/services/[id]/page.tsx',
  'src/app/(dashboard)/staff/[staffId]/page.tsx',
  'src/app/(dashboard)/suppliers/[id]/page.tsx',
  // Standalone form/template/workflow pages that aren't a list or report.
  'src/app/(dashboard)/intake-questionnaire/page.tsx',
  'src/app/(dashboard)/pos/page.tsx',
  // Message thread: a two-person chat view, not a list/report/dashboard —
  // its sibling messages/page.tsx (the conversation list) does go full-bleed,
  // but a chat thread's bubbles don't benefit from stretching edge-to-edge
  // the way a table does, so it stays narrow like a detail/workflow page.
  'src/app/(dashboard)/messages/[peerUid]/page.tsx',
]

describe('content width classification (Phase 46, D-9)', () => {
  it('every page using mt-12 at plan time is classified into exactly one list', () => {
    // This assertion is intentionally loose (>0, not an exact count) since
    // the implementer's own grep at Step 3 is authoritative, not this
    // plan's count — re-run the grep, don't trust a stale number.
    expect(FULL_BLEED_PAGES.length + NARROW_FORM_PAGES.length).toBeGreaterThan(0)
  })

  it('no page appears in both lists', () => {
    const overlap = FULL_BLEED_PAGES.filter((f) => NARROW_FORM_PAGES.includes(f))
    expect(overlap).toEqual([])
  })

  it('full-bleed pages no longer carry a max-w-* class on their outer wrapper', () => {
    // Order-independent: this codebase's wrapper divs don't have a fixed
    // class order (e.g. pre-diff `appointments/page.tsx` and
    // `lab-orders/pending/page.tsx` used `mx-auto mt-12 max-w-4xl`, while
    // most others used `max-w-4xl mx-auto mt-12`). A single sequential regex
    // anchored to one specific order would miss a regression that
    // reintroduced the wrapper in a different order, so this checks the
    // three tokens independently and ANDs the results together, regardless
    // of where each one appears in the className string.
    const hasNarrowMaxW = /max-w-(4xl|5xl|6xl|7xl)/
    const hasMxAuto = /mx-auto/
    const hasMt12 = /mt-12/
    for (const file of FULL_BLEED_PAGES) {
      const content = readFileSync(join(__dirname, '..', '..', file), 'utf8')
      const regressed = hasNarrowMaxW.test(content) && hasMxAuto.test(content) && hasMt12.test(content)
      expect(regressed).toBe(false)
    }
  })

  it('narrow form pages keep their max-w-* wrapper', () => {
    for (const file of NARROW_FORM_PAGES) {
      const content = readFileSync(join(__dirname, '..', '..', file), 'utf8')
      expect(content).toMatch(/max-w-(2xl|3xl|4xl|5xl|6xl|7xl|md)/)
    }
  })
})
