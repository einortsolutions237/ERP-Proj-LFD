# Phase 46 — Page Composition & Polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the remaining visual distance between the live, post-Phase-45 ERP and the design
prototype at the page-composition layer — dashboard layout, shell (header/sidebar) polish, content
width, and the last 11 tables Phase 45 never reached — without touching POS/CheckoutForm structure or
any capability-gating logic.

**Architecture:** Presentation-only, same discipline Phase 45 held: every task swaps chrome/layout, not
data-fetching, capability checks, or business logic. Tasks are grouped into five sub-phases (46.0
mechanical consistency → 46.1 shell polish → 46.2 dashboard composition → 46.3 layout width → 46.4
remaining polish), matching the design doc's sequencing. Each sub-phase is independently shippable.

**Tech Stack:** Next.js App Router, TypeScript, Tailwind, `class-variance-authority` (cva), existing
`DataTable`/`StatSummary`/`EmptyState`/`Card`/`Button` primitives from Phase 45. `lucide-react` for
icons (already a dependency). Vitest for tests.

**Spec:** `docs/superpowers/plans/2026-08-16-phase-46-page-composition-design.md` — read it first. It
carries the 6 locked decisions, the full standing constraints, the skills-to-invoke mapping, and the
explicit out-of-scope list. This plan assumes that spec, doesn't restate its rationale.

## Global Constraints

*(Copied verbatim from the spec's "Standing constraints" — every task below implicitly includes these.)*

- Capability gating is load-bearing — `navCapabilityGating.test.ts` must keep passing; never render a
  control the acting role cannot use.
- Density: `min-h-11` at every breakpoint on POS/clinical/attendance; `min-h-11 md:h-8` (or
  `md:min-h-0 md:py-*`) elsewhere. Never strip `size="touch"`. `text-xs` (12px) is the absolute floor —
  never `text-[10px]`.
- Contrast: `colorContrast.test.ts` enforces 4.5:1 against `globals.css` tokens. Use `-light`/
  `-light-foreground` pairs together, never mixed.
- No external assets (no `firebasestorage` URLs — Phase 42 CSP blocks them).
- Preserve `Button`'s `loading`/`aria-busy`/spinner and its `success` variant.
- Add a regression test for every invariant introduced.
- Verify every task with `npx tsc --noEmit`, `npx eslint src` (see design doc's note on the unscoped
  `eslint .` false-positive count), `npm test`, and — at minimum once at the end of each sub-phase —
  `npm run build`.
- Screenshots are the acceptance artefact; check whether `mcp__claude-in-chrome__*` tools actually work
  in this environment before assuming they do (5+ consecutive prior failures). If blocked, deliver a
  written per-route manual-check checklist instead and say so plainly.

---

## Sub-phase 46.0 — Mechanical consistency

### Task 46.0.1: DataTable migration regression test + eleven page-level table migrations (D-17)

**Files:**
- Create: `tests/unit/pageTableChrome.test.ts`
- Modify: `src/app/(dashboard)/reports/sales/page.tsx`
- Modify: `src/app/(dashboard)/reports/pnl/page.tsx`
- Modify: `src/app/(dashboard)/reports/inventory/page.tsx`
- Modify: `src/app/(dashboard)/expenses/page.tsx`
- Modify: `src/app/(dashboard)/payroll/page.tsx`
- Modify: `src/app/(dashboard)/leave/page.tsx`
- Modify: `src/app/(dashboard)/leave/review/page.tsx`
- Modify: `src/app/(dashboard)/attendance/page.tsx`
- Modify: `src/app/(dashboard)/seminars/page.tsx`
- Modify: `src/app/(dashboard)/lab-orders/pending/page.tsx`
- Modify: `src/app/(dashboard)/customers/[id]/page.tsx` (contains **two** separate tables — Purchase
  History and a second inline table; both migrate in this file)

**Interfaces:**
- Consumes: `DataTable`, `DataTableHead`, `DataTableHeadCell`, `DataTableBody`, `DataTableRow`,
  `DataTableCell` from `@/components/ui/DataTable` (all already exported, used by the 18 component
  tables since Phase 45 Task 6 — no new primitive code needed).
- Produces: nothing new consumed by later tasks. This task is a leaf.

**Skill note:** mechanical chrome swap — `ui-ux-pro-max:ui-styling`/`ui-ux-pro-max:design-system` is
optional background reading, not required for this task (no new visual decisions are made here).

- [ ] **Step 1: Write the failing regression test**

This test greps the eleven target files (checked directly, not via a build artifact) and fails if any
still contains the pre-migration raw chrome class. It mirrors this project's own established pattern of
locking in a mechanical invariant via a grep-based test (the same shape as the `no-restricted-syntax`
raw-`<button>` ESLint rule, just as a Vitest assertion instead of a lint rule, since this is a Tailwind
class string, not a JSX element type).

```typescript
// tests/unit/pageTableChrome.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-17: these eleven page-level tables were never migrated onto the
// DataTable primitive during Phase 45 (whose scope was literally "the 18 table
// *components*" — tables rendered inline in a page file were out of scope).
// This test locks in that the migration actually happened and can't silently
// regress if a future page edit reintroduces the raw chrome.
const MIGRATED_FILES = [
  'src/app/(dashboard)/reports/sales/page.tsx',
  'src/app/(dashboard)/reports/pnl/page.tsx',
  'src/app/(dashboard)/reports/inventory/page.tsx',
  'src/app/(dashboard)/expenses/page.tsx',
  'src/app/(dashboard)/payroll/page.tsx',
  'src/app/(dashboard)/leave/page.tsx',
  'src/app/(dashboard)/leave/review/page.tsx',
  'src/app/(dashboard)/attendance/page.tsx',
  'src/app/(dashboard)/seminars/page.tsx',
  'src/app/(dashboard)/lab-orders/pending/page.tsx',
  'src/app/(dashboard)/customers/[id]/page.tsx',
]

function readSrcFile(relPath: string): string {
  return readFileSync(join(__dirname, '..', '..', relPath), 'utf8')
}

describe('page-level table chrome migration (Phase 46, D-17)', () => {
  for (const file of MIGRATED_FILES) {
    it(`${file} no longer uses raw bg-mist/40 table chrome`, () => {
      const content = readSrcFile(file)
      expect(content).not.toContain('bg-mist/40')
    })

    it(`${file} imports the DataTable primitive`, () => {
      const content = readSrcFile(file)
      expect(content).toMatch(/from ['"]@\/components\/ui\/DataTable['"]/)
    })
  }
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/pageTableChrome.test.ts`
Expected: FAIL — every file still contains `bg-mist/40` and none imports `DataTable` yet.

- [ ] **Step 3: Migrate `reports/sales/page.tsx` (the fully-worked example — read the file first, it has drifted since this plan was written; the diff below is against the version read at plan time)**

Add the import:

```typescript
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'
```

This file has three `md:block` desktop tables (By branch, By payment method, Top sellers). Each follows
the identical shape — replace:

```tsx
<div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
  <table className="w-full text-sm">
    <thead>
      <tr className="bg-mist/40">
        <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Branch</th>
        {/* ...more <th> */}
      </tr>
    </thead>
    <tbody className="divide-y divide-mist">
      {report.byBranch.map((row) => (
        <tr key={row.branchId} className="hover:bg-mist/40 transition-colors duration-200">
          <td className="px-3 py-2 text-ink">{row.branchName}</td>
          {/* ...more <td> */}
        </tr>
      ))}
    </tbody>
  </table>
</div>
```

with:

```tsx
<div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
  <DataTable>
    <DataTableHead>
      <DataTableHeadCell>Branch</DataTableHeadCell>
      {/* ...more DataTableHeadCell, align="right" on numeric columns to match the old text-right */}
    </DataTableHead>
    <DataTableBody>
      {report.byBranch.map((row) => (
        <DataTableRow key={row.branchId}>
          <DataTableCell>{row.branchName}</DataTableCell>
          {/* ...more DataTableCell, align="right" + className="font-mono" on numeric columns
              (DataTableCell doesn't apply font-mono itself — pass it explicitly per cell,
              matching the raw markup's own `font-mono text-right` on numeric <td>s) */}
        </DataTableRow>
      ))}
    </DataTableBody>
  </DataTable>
</div>
```

Apply the identical substitution to the "By payment method" and "Top sellers" tables in the same file —
column content, `key`, and conditional rendering (`report.byBranch.length === 0 ? ... : ...`) stay
byte-identical; only the chrome tags change. The outer wrapping `div`
(`hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block`)
and the `md:hidden` mobile-card block above each table are untouched — `DataTable` only replaces what
was inside the `<table>` tag itself, matching exactly how the 18 already-migrated component tables kept
their own outer wrapper.

- [ ] **Step 4: Migrate the remaining ten files using the identical recipe**

For each of `reports/pnl/page.tsx`, `reports/inventory/page.tsx`, `expenses/page.tsx`,
`payroll/page.tsx`, `leave/page.tsx`, `leave/review/page.tsx`, `attendance/page.tsx`,
`seminars/page.tsx`, `lab-orders/pending/page.tsx`, `customers/[id]/page.tsx`:

1. Read the file.
2. Find every `<table className="w-full text-sm">...</table>` block (there may be more than one per
   file — `customers/[id]/page.tsx` has two, confirmed at plan time via `grep -n "bg-mist/40\|<table"`).
3. Add the same `DataTable` import (adjust the relative import if the file already imports something
   from `@/components/ui/DataTable` — none do yet, confirmed by Step 2's failing test).
4. Apply the exact tag substitution from Step 3: `<table className="w-full text-sm">` → `<DataTable>`,
   `<thead><tr className="bg-mist/40">` → `<DataTableHead>`, each `<th className="px-3 py-2 text-left
   text-xs font-medium uppercase tracking-wide text-slate">` → `<DataTableHeadCell>` (add
   `align="right"` only where the original `<th>` was visually right-aligned for a numeric column —
   check the sibling `<td>`'s own class for `text-right` to decide), `<tbody className="divide-y
   divide-mist">` → `<DataTableBody>`, `<tr className="hover:bg-mist/40 transition-colors
   duration-200">` → `<DataTableRow>`, each `<td className="px-3 py-2 ...">` → `<DataTableCell>` (carry
   over `align="right"` + any extra classes like `font-mono` via `className` on the cell).
5. Do not touch anything outside the `<table>` tag — no column reordering, no content changes, no
   changes to the `md:hidden` mobile-card sibling block, no changes to capability gates or data-fetching
   above the JSX.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run tests/unit/pageTableChrome.test.ts`
Expected: PASS — all 22 assertions (2 per file × 11 files) green.

- [ ] **Step 6: Full verification**

Run: `npx tsc --noEmit` — expect clean.
Run: `npx eslint src` — expect 0 problems.
Run: `npm test` — expect the full suite green (previous count + the new 22 assertions).

- [ ] **Step 7: Commit**

```bash
git add tests/unit/pageTableChrome.test.ts "src/app/(dashboard)/reports/sales/page.tsx" "src/app/(dashboard)/reports/pnl/page.tsx" "src/app/(dashboard)/reports/inventory/page.tsx" "src/app/(dashboard)/expenses/page.tsx" "src/app/(dashboard)/payroll/page.tsx" "src/app/(dashboard)/leave/page.tsx" "src/app/(dashboard)/leave/review/page.tsx" "src/app/(dashboard)/attendance/page.tsx" "src/app/(dashboard)/seminars/page.tsx" "src/app/(dashboard)/lab-orders/pending/page.tsx" "src/app/(dashboard)/customers/[id]/page.tsx"
git commit -m "feat(phase-46): migrate eleven page-level tables onto the DataTable primitive (D-17)"
```

---

### Task 46.0.2: Fix `NavShell.tsx` role-truncation bug (D-6, bug-fix half only)

**Files:**
- Modify: `src/components/layout/NavShell.tsx:115-118`
- Test: `tests/unit/navShellRoleLabel.test.ts`

**Interfaces:**
- Consumes: `humanizeRole` (local function in `NavShell.tsx`, unchanged).
- Produces: nothing consumed by later tasks — the avatar/dropdown rebuild in Task 46.1.1 replaces this
  whole block anyway, but this bug fix ships independently first since it's a real, currently-live bug
  (`super_admin` renders as "Sup…"), not blocked on any decision.

- [ ] **Step 1: Write the failing test**

The bug: `max-w-[16rem] truncate` on the `<span>` wrapping BOTH the email and the humanized role means
long emails eat the width budget before the role text renders, so `humanizeRole('super_admin')` →
"Super Admin" gets clipped to "Sup…" by the browser's CSS truncation. The fix separates truncation
scope: the email gets its own `truncate` treatment, the role label doesn't need truncation at all — it's
at most two words ("General Manager", "Medical Secretary") and DOM order already puts it last.

```typescript
// tests/unit/navShellRoleLabel.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// D-6 bug: NavShell.tsx wrapped BOTH the user's email and their humanized role
// in one `max-w-[16rem] truncate` span, so a long email left no width budget
// for the role text and it rendered clipped ("Sup…" for super_admin). The fix
// gives the role label its own non-truncated span. This test can't render the
// component (no DOM test setup in this repo — every other UI check in this
// codebase is source-level, matching navCapabilityGating.test.ts's own
// approach), so it asserts on source structure: the role-label span must not
// share a truncate/max-w wrapper with the email.
describe('NavShell role label (Phase 46, D-6)', () => {
  it('the humanizeRole(user.role) span is not inside the truncating email wrapper', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    // Find the block rendering the identity summary and confirm the role span
    // has its own element, not sharing the outer truncate/max-w span with the
    // email text node.
    const identityBlockMatch = content.match(
      /<span className="hidden ([^"]*)">\s*\{user\.email\}[\s\S]*?humanizeRole\(user\.role\)[\s\S]*?<\/span>\s*<\/span>/
    )
    expect(identityBlockMatch).not.toBeNull()
    const outerWrapperClasses = identityBlockMatch![1]
    expect(outerWrapperClasses).not.toContain('truncate')
    expect(outerWrapperClasses).not.toMatch(/max-w-\[/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/navShellRoleLabel.test.ts`
Expected: FAIL — the current markup has `truncate` and `max-w-[16rem]` on the shared outer span.

- [ ] **Step 3: Fix `NavShell.tsx`**

Replace (current lines 115-118):

```tsx
<span className="hidden max-w-[16rem] truncate text-sm text-slate lg:block">
  {user.email} <span className="text-mist">&middot;</span>{' '}
  <span className="font-medium text-ink">{humanizeRole(user.role)}</span>
</span>
```

with:

```tsx
<span className="hidden items-center gap-1 text-sm text-slate lg:flex">
  <span className="max-w-[12rem] truncate">{user.email}</span>
  <span className="text-mist">&middot;</span>
  <span className="shrink-0 font-medium text-ink">{humanizeRole(user.role)}</span>
</span>
```

The email keeps its own truncation (now scoped to `max-w-[12rem]`, its own span); the role label is
`shrink-0` so flexbox never compresses it, and it's outside any `truncate`/`max-w` ancestor.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/navShellRoleLabel.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/NavShell.tsx tests/unit/navShellRoleLabel.test.ts
git commit -m "fix(phase-46): stop NavShell truncating the role label to 'Sup…' (D-6 bug)"
```

---

### Task 46.0.3: Shorten `StatSummary` micro-label copy (D-19)

**Files:**
- Modify: `src/components/dashboard/LowStockWidget.tsx:14`
- Modify: `src/components/dashboard/PendingDeliveriesWidget.tsx` (read before editing — not yet inspected at plan time; find its `StatSummary label=` prop)
- Test: `tests/unit/dashboardWidgetLabels.test.ts`

**Interfaces:**
- Consumes: `StatSummary` (unchanged — `label` prop already accepts any string, no signature change).
- Produces: nothing consumed by later tasks. Task 46.2's D-16 rework of `LowStockWidget.tsx` happens
  in a later sub-phase and will read this task's already-shortened label as its starting point.

**Skill note:** invoke `dataviz` before finalizing label wording — it covers stat-tile micro-label
conventions directly.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/dashboardWidgetLabels.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-19: StatSummary's uppercase micro-label treatment reads full
// sentences ("PRODUCTS AT OR BELOW REORDER THRESHOLD") as a long wrapping
// all-caps block. This locks labels at a short word count going forward.
const MAX_LABEL_WORDS = 3

function readSrcFile(relPath: string): string {
  return readFileSync(join(__dirname, '..', '..', relPath), 'utf8')
}

describe('dashboard widget StatSummary labels stay short (Phase 46, D-19)', () => {
  it('LowStockWidget label is 3 words or fewer, not a full sentence', () => {
    const content = readSrcFile('src/components/dashboard/LowStockWidget.tsx')
    // The old sentence-style label used a template literal with " at or below ".
    expect(content).not.toContain('at or below reorder threshold')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/dashboardWidgetLabels.test.ts`
Expected: FAIL.

- [ ] **Step 3: Shorten the label in `LowStockWidget.tsx`**

Replace:

```tsx
<StatSummary
  count={summary.totalCount}
  tone="danger"
  label={`product${summary.totalCount === 1 ? '' : 's'} at or below reorder threshold`}
/>
```

with:

```tsx
<StatSummary count={summary.totalCount} tone="danger" label="Low stock" />
```

(The per-count singular/plural logic is dropped — "Low stock" reads correctly regardless of count,
matching the prototype's "LOW STOCK" convention. If a reviewer wants the count context preserved, it's
still visible as the large numeric value directly below the label — that's what `StatSummary`'s layout
is for.)

- [ ] **Step 4: Read `PendingDeliveriesWidget.tsx`, find its `StatSummary` `label` prop, and apply the same shortening (e.g. "products owed to customers" style copy → "Receivables" or "Owed", matching the prototype's "RECEIVABLES" convention for this exact widget per D-19's own example list).**

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/dashboardWidgetLabels.test.ts`
Expected: PASS.

- [ ] **Step 6: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/dashboard/LowStockWidget.tsx src/components/dashboard/PendingDeliveriesWidget.tsx tests/unit/dashboardWidgetLabels.test.ts
git commit -m "fix(phase-46): shorten StatSummary micro-label copy on dashboard widgets (D-19)"
```

---

## Sub-phase 46.1 — Shell polish

### Task 46.1.1: `NavShell.tsx` — avatar + name + Sign-out dropdown (D-6 remainder)

**Files:**
- Modify: `src/components/layout/NavShell.tsx`
- Test: `tests/unit/navShellIdentityDropdown.test.ts`

**Interfaces:**
- Consumes: `Button` (`@/components/ui/Button`), `humanizeRole` (local), `user.email`/`user.role` from
  `SessionUser` (`@/lib/auth/server-guard`, unchanged shape).
- Produces: nothing new consumed by later tasks — this replaces the Task 46.0.2 fix's markup entirely
  (46.0.2 ships first as an independent bug fix; this task supersedes that block's structure while
  keeping its underlying fix — the role label still gets its own non-truncated element).

**Skill note:** invoke `frontend-design` and `impeccable:impeccable` before finalizing the avatar/
dropdown visual treatment — this is the phase's actual point (closing a visual-distinctiveness gap), not
a mechanical swap.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/navShellIdentityDropdown.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NavShell identity dropdown (Phase 46, D-6)', () => {
  it('renders an avatar-style initial chip instead of a bare Sign out button in the header', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    expect(content).toContain('aria-label="Account menu"')
  })

  it('Sign out is inside the dropdown, not a permanently-visible header button', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    // The old markup rendered Sign out as a direct header child with this
    // exact className. Its presence there (outside any conditional dropdown
    // render) would mean the redesign didn't move it.
    const oldAlwaysVisibleSignOut =
      /<Button[^>]*onClick=\{handleLogout\}[^>]*className="min-h-11 shrink-0 rounded-lg px-3 text-sm hover:bg-marine hover:text-paper md:h-8 md:min-h-0"/
    expect(content).not.toMatch(oldAlwaysVisibleSignOut)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/navShellIdentityDropdown.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the avatar + dropdown**

Add local state and a dropdown, replacing the identity `<span>` + `Sign out` `Button` block (the same
region Task 46.0.2 touched) with:

```tsx
'use client'
// (existing imports, plus:)
import { useEffect, useRef, useState } from 'react'

// inside NavShell, alongside the existing mobileNavOpen state:
const [accountMenuOpen, setAccountMenuOpen] = useState(false)
const accountMenuRef = useRef<HTMLDivElement>(null)

useEffect(() => {
  function handleClickOutside(e: MouseEvent) {
    if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
      setAccountMenuOpen(false)
    }
  }
  document.addEventListener('mousedown', handleClickOutside)
  return () => document.removeEventListener('mousedown', handleClickOutside)
}, [])

function initialsOf(email: string): string {
  const name = email.split('@')[0]
  return name.slice(0, 2).toUpperCase()
}
```

Replace the identity span + Sign out button with:

```tsx
<div className="relative" ref={accountMenuRef}>
  <Button
    variant="ghost"
    onClick={() => setAccountMenuOpen((v) => !v)}
    aria-label="Account menu"
    aria-expanded={accountMenuOpen}
    className="flex items-center gap-2 rounded-lg px-2"
  >
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marine/10 font-display text-xs font-semibold text-marine">
      {initialsOf(user.email)}
    </span>
    <span className="hidden text-left lg:block">
      <span className="block text-sm font-medium text-ink">{humanizeRole(user.role)}</span>
      <span className="block max-w-[10rem] truncate text-xs text-slate">{user.email}</span>
    </span>
  </Button>
  {accountMenuOpen && (
    <div className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-mist bg-surface p-1 shadow-[var(--shadow-popover)]">
      <div className="px-3 py-2 text-xs text-slate lg:hidden">{user.email}</div>
      <Button
        variant="ghost"
        onClick={handleLogout}
        className="w-full min-h-11 justify-start rounded-lg px-3 text-sm text-ink hover:bg-danger/10 hover:text-danger md:h-8 md:min-h-0"
      >
        Sign out
      </Button>
    </div>
  )}
</div>
```

Note: the display name/role now reads first (matching the prototype's avatar-first identity treatment),
the email moves to secondary/small text — this reads correctly for every role since `humanizeRole` was
already proven safe on all 14 roles by Task 46.0.2's fix.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/navShellIdentityDropdown.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/layout/NavShell.tsx tests/unit/navShellIdentityDropdown.test.ts
git commit -m "feat(phase-46): NavShell avatar + name, Sign out moved into a dropdown (D-6)"
```

---

### Task 46.1.2: `BranchSwitcher.tsx` two-line treatment (D-7)

**Files:**
- Modify: `src/components/layout/BranchSwitcher.tsx`
- Test: `tests/unit/branchSwitcherTwoLine.test.ts`

**Interfaces:**
- Consumes: `isBranchLocked` (`@/lib/auth/permissions`, unchanged), `MapPin` + a chevron icon from
  `lucide-react`.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/branchSwitcherTwoLine.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('BranchSwitcher two-line treatment (Phase 46, D-7)', () => {
  it('no longer caps the branch name at max-w-[10rem] on a single line', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'BranchSwitcher.tsx'),
      'utf8'
    )
    expect(content).not.toContain('max-w-[10rem] truncate')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/branchSwitcherTwoLine.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the two-line treatment**

`BranchSwitcher` doesn't currently know the organisation name (only `branchName`, passed from the
`(dashboard)/layout.tsx`'s `getBranchName(user.branchId)` call). Rather than thread a new
organisation-name prop through the layout (a data-layer change outside this presentation-only phase's
scope), use a fixed "LFD Services" label as the top line — matching the app's own hardcoded wordmark
already used in `NavShell.tsx`'s `aria-label="LFD Services — Dashboard"` and sidebar-logo text (Task
46.1.4 also relies on this same fixed string) — and the branch name as the second line:

```tsx
import { MapPin, ChevronDown } from 'lucide-react'
import { isBranchLocked, type RoleId } from '@/lib/auth/permissions'

export default function BranchSwitcher({ branchName, role }: { branchName: string; role: RoleId }) {
  const locked = isBranchLocked(role)
  return (
    <div
      className="hidden items-center gap-1.5 rounded-[var(--radius-control)] px-2 py-1 text-sm md:flex"
      title={locked ? 'Your assigned branch' : 'Current branch'}
    >
      <MapPin className="h-4 w-4 shrink-0 text-marine" aria-hidden="true" />
      <span className="leading-tight">
        <span className="block text-xs text-slate">LFD Services</span>
        <span className="block max-w-[12rem] truncate font-medium text-ink">{branchName}</span>
      </span>
      {!locked && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate" aria-hidden="true" />}
    </div>
  )
}
```

The `ChevronDown` is decorative only (matching the header comment's existing "DISPLAY-ONLY, no
branch-switching API" contract) — it renders for non-locked roles to visually hint at the prototype's
affordance without implying a working control exists for locked roles, and no `onClick`/dropdown is
wired up, preserving the file's existing, deliberate no-op contract exactly.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/branchSwitcherTwoLine.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/layout/BranchSwitcher.tsx tests/unit/branchSwitcherTwoLine.test.ts
git commit -m "feat(phase-46): BranchSwitcher two-line org/branch treatment (D-7)"
```

---

### Task 46.1.3: `NotificationBell.tsx` badge — dot / 9+ cap (D-8)

**Files:**
- Modify: `src/components/notifications/NotificationBell.tsx:98-102`
- Test: `tests/unit/notificationBadgeCap.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/notificationBadgeCap.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NotificationBell badge cap (Phase 46, D-8)', () => {
  it('caps the displayed count at 9+ instead of rendering the raw number unbounded', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'notifications', 'NotificationBell.tsx'),
      'utf8'
    )
    expect(content).toContain('9+')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/notificationBadgeCap.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the cap**

Replace:

```tsx
{unreadCount > 0 && (
  <span className="absolute -top-1 -right-1 min-w-[1.1rem] rounded-full bg-danger px-1 text-center text-xs text-paper">
    {unreadCount}
  </span>
)}
```

with:

```tsx
{unreadCount > 0 && (
  <span className="absolute -top-1 -right-1 min-w-[1.1rem] rounded-full bg-danger px-1 text-center text-xs text-paper">
    {unreadCount > 9 ? '9+' : unreadCount}
  </span>
)}
```

(Keeping the numeric badge rather than switching to an unlabelled dot — D-8's prompt text offers both
options; the numeric-with-cap keeps more information at a glance and is the smaller diff. If the
reviewing implementer prefers the dot per the prototype exactly, that's an equally valid reading of D-8
and should be raised in the task review rather than silently deviated on.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/notificationBadgeCap.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/notifications/NotificationBell.tsx tests/unit/notificationBadgeCap.test.ts
git commit -m "feat(phase-46): cap NotificationBell badge at 9+ (D-8)"
```

---

### Task 46.1.4: `Sidebar.tsx` logo swap + density tightening (D-10, D-11)

**Files:**
- Modify: `src/components/layout/Sidebar.tsx`
- Modify: `src/components/layout/NavShell.tsx` (remove the wordmark block being relocated)
- Test: `tests/unit/sidebarDensity.test.ts`

**Interfaces:**
- Consumes: nothing new (the wordmark markup already exists in `NavShell.tsx:89-105` — relocated, not
  rewritten).
- Produces: nothing consumed by later tasks.

**Skill note:** invoke `frontend-design` before finalizing — the logo placement and density change are
both visual-identity decisions, not mechanical.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/sidebarDensity.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Sidebar logo + density (Phase 46, D-10, D-11)', () => {
  it('renders the LFD wordmark instead of a bare "Menu" caption', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
      'utf8'
    )
    expect(content).not.toContain('>Menu</span>')
    expect(content).toContain('LFD Services')
  })

  it('nav rows use the responsive touch-then-tighten density pattern, not a flat h-9', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
      'utf8'
    )
    expect(content).not.toMatch(/linkBase\s*=\s*\n?\s*'[^']*\bh-9\b/)
    expect(content).toContain('md:min-h-0')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/sidebarDensity.test.ts`
Expected: FAIL.

- [ ] **Step 3: Move the wordmark from `NavShell.tsx` into `Sidebar.tsx`**

In `Sidebar.tsx`, replace the `!isDrawer` collapse-toggle header block's "Menu" caption:

```tsx
{!isDrawer && (
  <div className={`flex items-center pb-1 pt-0.5 ${isCollapsed ? 'justify-center' : 'justify-between px-3'}`}>
    {!isCollapsed && (
      <span className="font-display text-xs font-semibold uppercase tracking-widest text-slate">Menu</span>
    )}
```

with a wordmark (moved from `NavShell.tsx:96-104`) in place of the "Menu" span, keeping the same
collapse toggle button beside it:

```tsx
{!isDrawer && (
  <div className={`flex items-center pb-1 pt-0.5 ${isCollapsed ? 'justify-center' : 'justify-between px-3'}`}>
    {!isCollapsed && (
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-badge)] bg-marine font-display text-xs font-bold leading-none tracking-tight text-white"
        >
          LFD
        </span>
        <span className="font-display text-sm font-semibold tracking-tight text-ink">LFD Services</span>
      </span>
    )}
```

In `NavShell.tsx`, remove the now-duplicated `<Link href="/dashboard" ...>` wordmark block (lines
89-105 at plan time) — replace it with a plain, non-wordmark home link if the header still needs one, or
drop it entirely since the sidebar's wordmark already links nowhere special today (it was `href="/dashboard"`
in `NavShell.tsx`; if click-to-home is worth preserving, wrap the new sidebar wordmark in the same
`Link href="/dashboard"` rather than a bare `span`). This frees the header's left slot for `HeaderSearch`
to have more room, matching D-10's stated rationale.

- [ ] **Step 4: Tighten sidebar nav row density**

Replace:

```tsx
const linkBase =
  'relative flex min-h-11 items-center rounded-lg text-sm font-medium transition-colors duration-200'
const linkLayout = isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5'
```

with:

```tsx
const linkBase =
  'relative flex min-h-11 md:min-h-0 items-center rounded-lg text-sm font-medium transition-colors duration-200'
const linkLayout = isCollapsed ? 'justify-center px-2 py-2.5 md:py-1.5' : 'gap-3 px-3 py-2.5 md:py-1.5'
```

and the icon size:

```tsx
const iconClassName = 'h-5 w-5 md:h-4 md:w-4 shrink-0'
```

This matches `Button`'s own `default` size pattern (`min-h-11 ... md:h-8 md:min-h-0 md:py-1`) exactly —
44px floor preserved at every breakpoint (mobile drawer, which is always `isDrawer` and never gets the
`md:` treatment since the drawer only renders below `md` anyway), tightened only at `md:` and up on the
persistent desktop rail.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/sidebarDensity.test.ts`
Expected: PASS.

- [ ] **Step 6: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/layout/Sidebar.tsx src/components/layout/NavShell.tsx tests/unit/sidebarDensity.test.ts
git commit -m "feat(phase-46): move wordmark into Sidebar, tighten desktop nav density (D-10, D-11)"
```

---

### Task 46.1.5: Restyle `DemoViewControls.tsx` dropdown (D-12)

**Files:**
- Modify: `src/components/layout/DemoViewControls.tsx:22-71` (the `DemoViewDropdown` export only —
  `DemoViewBanner` is untouched)
- Test: `tests/unit/demoViewDropdownStyle.test.ts`

**Interfaces:**
- Consumes: `Button` (`@/components/ui/Button`), `ASSIGNABLE_ROLES` (unchanged).
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/demoViewDropdownStyle.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('DemoViewDropdown restyle (Phase 46, D-12)', () => {
  it('no longer renders a bare unstyled <select> in the header', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'DemoViewControls.tsx'),
      'utf8'
    )
    expect(content).not.toContain('<select')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/demoViewDropdownStyle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Replace the `<select>` with a `Button`-triggered popover matching `NotificationBell.tsx`'s existing dropdown pattern (same repo convention, already read in Task 46.1.1)**

```tsx
export function DemoViewDropdown() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function startDemoView(targetRole: string) {
    setOpen(false)
    setLoading(true)
    setError(null)
    const res = await fetch('/api/auth/demo-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetRole }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Failed to start demo view')
      setLoading(false)
      return
    }
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="relative">
      <Button
        variant="secondary"
        size="icon"
        onClick={() => setOpen((v) => !v)}
        aria-label="View as another role"
        aria-expanded={open}
        className="rounded-lg"
        loading={loading}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-mist bg-surface p-1 shadow-[var(--shadow-popover)]">
          <div className="px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate">View as…</div>
          {DEMO_TARGET_ROLES.map((role) => (
            <Button
              key={role}
              variant="ghost"
              onClick={() => startDemoView(role)}
              className="w-full min-h-11 justify-start rounded-lg px-3 text-sm md:h-8 md:min-h-0"
            >
              {humanizeRole(role)}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <Alert tone="error" inline size="xs">
          {error}
        </Alert>
      )}
    </div>
  )
}
```

Add `Eye` to the `lucide-react` import at the top of the file.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/demoViewDropdownStyle.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/layout/DemoViewControls.tsx tests/unit/demoViewDropdownStyle.test.ts
git commit -m "feat(phase-46): restyle DemoViewDropdown as an icon-button popover (D-12)"
```

---

## Sub-phase 46.2 — Dashboard composition

### Task 46.2.1: `DashboardCard.tsx` — drop the wash, add an optional action slot (D-2, D-15)

**Files:**
- Modify: `src/components/dashboard/DashboardCard.tsx`
- Test: `tests/unit/dashboardCardNoWash.test.ts`

**Interfaces:**
- Consumes: `Card` (`@/components/ui/Card`, unchanged), `IconComponent` (`./icons`, unchanged).
- Produces: `DashboardCard`'s prop shape gains an optional `action?: ReactNode`, consumed by Task 46.2.3
  (dashboard page) for D-16's low-stock "Restock" link and any other widget wanting a header action. It
  also gains an optional `className?: string` passthrough (merged onto the outer `Card` via `Card`'s own
  `className` prop) — Task 46.2.3 needs this for its `lg:col-span-2` grid placement on the Revenue card;
  folded in here rather than left for 46.2.3 to add later, per the controller's pre-flight ruling (see
  ledger), since both tasks touch this file and the gap was already flagged in this plan's own
  self-review.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/dashboardCardNoWash.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('DashboardCard drops the tone wash (Phase 46, D-2)', () => {
  it('no longer applies styles.wash to the Card className', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).not.toContain('<Card className={styles.wash}>')
  })

  it('accepts an optional action prop', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).toMatch(/action\?:\s*React\.ReactNode/)
  })

  it('accepts an optional className passthrough, applied to the outer Card', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).toMatch(/className\?:\s*string/)
    expect(content).toContain('<Card className={className}>')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/dashboardCardNoWash.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

```tsx
import type { IconComponent } from './icons'
import Card from '@/components/ui/Card'

type Tone = 'marine' | 'brass' | 'danger' | 'warning' | 'info'

const TONE_STYLES: Record<Tone, { badgeBg: string; badgeIcon: string }> = {
  marine: { badgeBg: 'bg-marine/10', badgeIcon: 'text-marine' },
  brass: { badgeBg: 'bg-brass/10', badgeIcon: 'text-brass' },
  danger: { badgeBg: 'bg-danger/10', badgeIcon: 'text-danger' },
  warning: { badgeBg: 'bg-warning/10', badgeIcon: 'text-warning' },
  info: { badgeBg: 'bg-info/10', badgeIcon: 'text-info' },
}

export default function DashboardCard({
  title,
  icon: Icon,
  tone,
  action,
  className,
  children,
}: {
  title: string
  icon: IconComponent
  tone: Tone
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const styles = TONE_STYLES[tone]
  return (
    <Card className={className}>
      <div className="mb-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${styles.badgeBg}`}>
            <Icon className={`h-4 w-4 ${styles.badgeIcon}`} />
          </span>
          <h2 className="text-lg font-medium text-ink">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}
```

`wash` is removed from `TONE_STYLES` entirely (D-2: drop the tint entirely, not just unused — dead code
left behind would be its own future footgun). `action` renders in the header row, right-aligned via
`justify-between`, capability-gating left to each call site (D-15's "capability-gated per destination"
requirement is enforced by the caller passing `action` conditionally, not by `DashboardCard` itself,
which stays a dumb presentation component with no auth awareness — matching the existing pattern of
every other `ui/` primitive in this codebase).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/dashboardCardNoWash.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/DashboardCard.tsx tests/unit/dashboardCardNoWash.test.ts
git commit -m "feat(phase-46): DashboardCard drops tone wash, gains optional action slot (D-2, D-15)"
```

(tsc/eslint/test verification deferred to Task 46.2.3, which is the only consumer and will break loudly
if this task's prop shape is wrong.)

---

### Task 46.2.2: `LowStockWidget.tsx` — `TwoLineCell` + progress bar (D-16)

**Files:**
- Modify: `src/components/dashboard/LowStockWidget.tsx`
- Test: `tests/unit/lowStockWidgetTwoLine.test.ts`

**Interfaces:**
- Consumes: `TwoLineCell` (`@/components/ui/DataTable`, already exported by Phase 45 Task 6, zero prior
  adopters — this is its first use), `StatSummary` (unchanged).
- Produces: nothing consumed by later tasks.

**Skill note:** invoke `dataviz` before finalizing the progress-bar treatment — this is exactly the
stat-tile/progress-bar guidance category that skill covers.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/lowStockWidgetTwoLine.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/lowStockWidgetTwoLine.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

```tsx
import type { LowStockSummary } from '@/lib/dashboard/lowStockSummary'
import StatSummary from '@/components/ui/StatSummary'
import { TwoLineCell } from '@/components/ui/DataTable'

export default function LowStockWidget({ summary }: { summary: LowStockSummary }) {
  return (
    <div className="space-y-3">
      {summary.totalCount === 0 ? (
        <p className="text-sm text-slate">No products are currently low on stock.</p>
      ) : (
        <>
          <StatSummary count={summary.totalCount} tone="danger" label="Low stock" />
          <ul className="divide-y divide-mist">
            {summary.rows.map((row) => {
              // reorderThreshold is always > 0 for a real low-stock row (see
              // isLowStock's own `quantity <= reorderThreshold` contract) —
              // clamp defensively so a future 0-threshold edge case can't
              // divide by zero and render a NaN-width bar.
              const percent = row.reorderThreshold > 0
                ? Math.min(100, Math.round((row.quantity / row.reorderThreshold) * 100))
                : 0
              return (
                <li key={`${row.branchId}_${row.productId}`} className="space-y-1.5 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <TwoLineCell primary={row.productName} secondary={row.branchName} />
                    <span className="shrink-0 font-mono text-sm text-danger">
                      {row.quantity} / {row.reorderThreshold}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${row.productName} stock level`}
                    aria-valuenow={row.quantity}
                    aria-valuemin={0}
                    aria-valuemax={row.reorderThreshold}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-mist"
                  >
                    <div className="h-full rounded-full bg-danger" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/lowStockWidgetTwoLine.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification + commit**

```bash
npx tsc --noEmit && npx eslint src && npm test
git add src/components/dashboard/LowStockWidget.tsx tests/unit/lowStockWidgetTwoLine.test.ts
git commit -m "feat(phase-46): LowStockWidget adopts TwoLineCell + progress bar (D-16)"
```

---

### Task 46.2.3: Dashboard page — KPI row, asymmetric grid, greeting header, action buttons (D-1, D-3, D-4, D-5)

**Files:**
- Modify: `src/app/(dashboard)/dashboard/page.tsx`
- Test: `tests/unit/dashboardKpiGating.test.ts`

**Interfaces:**
- Consumes: `StatSummary` (top-level use, not just inside widgets — first such use in the codebase),
  `DashboardCard` (with the new `action` prop from Task 46.2.1), `hasEffectiveCapability`
  (`@/lib/auth/permissions`), `PageHeader` (unchanged), icons from `./icons` + `lucide-react`.
- Produces: nothing consumed by later tasks — this is the last task in 46.2.

**Skill note:** invoke `frontend-design` + `impeccable:impeccable` for the greeting/grid/action-button
treatment, and `dataviz` for the KPI row's value/delta-line styling, before finalizing.

- [ ] **Step 1: Write the failing test**

This test can't render the Server Component (no RSC test harness in this repo), so — matching every
other capability-sensitive test in this codebase's own convention — it asserts on source structure: the
gating booleans already computed in the file (`canViewRevenue`, `canViewLowStock`, etc.) must be the
same ones controlling the new KPI row's card count, not a second, independently-derived list that could
drift from the widget grid's own gating and leak a KPI a role can't see.

```typescript
// tests/unit/dashboardKpiGating.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Dashboard KPI row reflow (Phase 46, D-1)', () => {
  it('the KPI row is built from the same capability booleans as the widget grid, not a separate list', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx'),
      'utf8'
    )
    // Every KPI card entry must reference one of the already-declared
    // can-view booleans — a hardcoded `true` or a new ungated boolean here
    // would be exactly the leak D-1's decision (responsive reflow) exists to
    // prevent.
    const kpiSectionMatch = content.match(/const kpiCards[\s\S]*?\]/)
    expect(kpiSectionMatch).not.toBeNull()
    const kpiSection = kpiSectionMatch![0]
    expect(kpiSection).toMatch(/canViewRevenue/)
    expect(kpiSection).toMatch(/canViewLowStock/)
  })

  it('greeting header no longer reads the raw "Welcome" / "Role: x · Branch: y" copy', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx'),
      'utf8'
    )
    expect(content).not.toMatch(/title="Welcome"/)
  })

  it('New Sale action is gated on pos.sale.create, New Patient on crm.customer.create', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'dashboard', 'page.tsx'),
      'utf8'
    )
    expect(content).toMatch(/hasEffectiveCapability\(user, ['"]pos\.sale\.create['"]\)/)
    expect(content).toMatch(/hasEffectiveCapability\(user, ['"]crm\.customer\.create['"]\)/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/dashboardKpiGating.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Add two new capability checks alongside the existing seven (D-5's action-button gating):

```typescript
const canCreateSale = hasEffectiveCapability(user, 'pos.sale.create')
const canCreatePatient = hasEffectiveCapability(user, 'crm.customer.create')
```

Build the greeting (D-4a — time-aware, using the server's own clock since this is a Server Component;
no client-side `Date` mismatch risk since there's no hydration of a differing value):

```typescript
function timeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

const displayName = user.email.split('@')[0]
const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
```

Build the KPI row as a data array driven by the SAME booleans already computed above (satisfying the
regression test's structural check), reflowing via a responsive grid rather than a fixed six-slot layout:

```tsx
const kpiCards = [
  canViewRevenue && revenueTrend && {
    key: 'revenue',
    label: 'Revenue',
    value: formatCurrency(revenueTrend.total),
    icon: ChartLineIcon,
    tone: 'ink' as const,
  },
  canViewAppointments && appointments && {
    key: 'appointments',
    label: 'Appointments',
    value: appointments.length,
    icon: CalendarCheckIcon,
    tone: 'info' as const,
  },
  canViewLowStock && lowStock && {
    key: 'low-stock',
    label: 'Low stock',
    value: lowStock.totalCount,
    icon: BoxIcon,
    tone: lowStock.totalCount > 0 ? ('danger' as const) : ('ink' as const),
  },
  canViewDeliveries && deliveries && {
    key: 'deliveries',
    label: 'Receivables',
    value: deliveries.totalOwed ?? deliveries.count,
    icon: TruckIcon,
    tone: 'warning' as const,
  },
].filter((c): c is Exclude<typeof c, false | undefined> => Boolean(c))
```

(`formatCurrency` needs importing from `@/lib/format`; `revenueTrend.total`/`deliveries.totalOwed` —
read `@/lib/dashboard/revenueTrend.ts` and `@/lib/dashboard/pendingDeliveriesSummary.ts` first to confirm
the actual field names before wiring this, they weren't inspected at plan time and the plan's field
names above are best-effort guesses from the widget components' own prop usage, not confirmed
signatures — the implementer must verify against the real return type, not assume this snippet is exact.)

Render the KPI row as a responsive grid (D-1: reflows to however many `kpiCards` survive — 1 to 4 items
here, could be fewer with different widget sets — `grid-cols-2 lg:grid-cols-4` naturally collapses to
fewer visual columns when fewer cards exist, never leaving an empty gated slot):

```tsx
{kpiCards.length > 0 && (
  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
    {kpiCards.map((kpi) => (
      <Card key={kpi.key} className="p-4">
        <StatSummary count={typeof kpi.value === 'number' ? kpi.value : 0} label={kpi.label} icon={kpi.icon}
          tone={kpi.tone === 'ink' ? 'ink' : kpi.tone} />
      </Card>
    ))}
  </div>
)}
```

(`StatSummary`'s `count` prop is `number`-typed — the `formatCurrency` string case for Revenue needs
`StatSummary` extended to accept `ReactNode` for its value, or the KPI row renders currency values with
a small inline variant instead of reusing `StatSummary` verbatim for that one card. Flag this exact
mismatch to the task reviewer rather than silently coercing a formatted currency string through
`Number()` — that would corrupt the displayed value. Decide in review: extend `StatSummary`'s `count`
prop to `number | string`, or give the Revenue KPI its own small inline markup.)

Restructure the header (D-4):

```tsx
<PageHeader
  title={`${timeGreeting()}, ${displayName}`}
  description={
    <>
      {today} · <Link href="#" className="text-marine hover:underline">{branchName}</Link>
    </>
  }
  actions={
    <>
      {canCreatePatient && (
        <Link href="/customers">
          <Button variant="outline">New Patient</Button>
        </Link>
      )}
      {canCreateSale && (
        <Link href="/pos">
          <Button>New Sale</Button>
        </Link>
      )}
    </>
  }
/>
```

(The branch link's `href="#"` is intentional — D-7's `BranchSwitcher` is the only real branch-switching
surface in this app per that component's own documented no-op contract; this link is decorative styling
only, matching the prototype's visual treatment, and must not imply working navigation. If a reviewer
finds this misleading, the alternative is a plain non-link `<span>` styled the same way — raise it in
review.)

Restructure the grid (D-3 — asymmetric `lg:grid-cols-3`, wide panels `lg:col-span-2`):

```tsx
<div className="grid grid-cols-1 gap-4 lg:grid-cols-3 items-start">
  {canViewRevenue && revenueTrend && (
    <DashboardCard title="Revenue — last 30 days" icon={ChartLineIcon} tone="marine" className="lg:col-span-2">
      <RevenueTrendChart data={revenueTrend} />
    </DashboardCard>
  )}
  {canViewAppointments && appointments && (
    <DashboardCard title="Upcoming appointments" icon={CalendarCheckIcon} tone="info">
      <UpcomingAppointmentsWidget appointments={appointments} />
    </DashboardCard>
  )}
  {canViewLowStock && lowStock && (
    <DashboardCard
      title="Low stock"
      icon={BoxIcon}
      tone="danger"
      action={<Link href="/stock" className="text-sm text-marine hover:underline">Restock</Link>}
    >
      <LowStockWidget summary={lowStock} />
    </DashboardCard>
  )}
  <DashboardCard title="Check In" icon={ClockIcon} tone="marine">
    <AttendanceWidget />
  </DashboardCard>
  {canViewDeliveries && deliveries && (
    <DashboardCard title="Pending deliveries" icon={TruckIcon} tone="brass">
      <PendingDeliveriesWidget summary={deliveries} />
    </DashboardCard>
  )}
  {canViewActivity && activity && (
    <DashboardCard
      title="Recent activity"
      icon={ActivityIcon}
      tone="marine"
      action={<Link href="/audit-log" className="text-sm text-marine hover:underline">View All</Link>}
    >
      <RecentActivityWidget items={activity} />
    </DashboardCard>
  )}
  {canViewLabOrders && labOrders && (
    <DashboardCard title="Pending lab orders" icon={FlaskIcon} tone="warning">
      <PendingLabOrdersWidget orders={labOrders} />
    </DashboardCard>
  )}
  {canViewLeaveApprovals && leaveApprovals && (
    <DashboardCard title="Pending leave approvals" icon={ClipboardCheckIcon} tone="warning">
      <PendingLeaveApprovalsWidget requests={leaveApprovals} />
    </DashboardCard>
  )}
</div>
```

`DashboardCard`'s `className` passthrough (added in Task 46.2.1 per the controller's pre-flight ruling —
do not re-add it here) is what makes the Revenue card's `lg:col-span-2` placement above possible. The
"Recent activity" card's `action="View All"` linking to
`/audit-log` is gated implicitly by `canViewActivity` already wrapping the whole card — `admin.auditLog.view`
is a DIFFERENT capability than `dashboard.activity.view` (confirmed via `permissions.ts`: `ADMIN_IT` vs.
`DASHBOARD_ACTIVITY_ROLES`, not the same role lists) — **read `permissions.ts` again at implementation
time and gate this action link on `hasEffectiveCapability(user, 'admin.auditLog.view')` explicitly,
not just on the card's own `canViewActivity`**, or a `branch_manager` (who has `dashboard.activity.view`
but NOT `admin.auditLog.view`) would see a "View All" link to a page they can't actually open.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/dashboardKpiGating.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification**

Run: `npx tsc --noEmit`, `npx eslint src`, `npm test`, `npm run build` — all must stay green. This task
touches the most capability-sensitive file in the phase; do not skip `npm run build` here even though
the sub-phase-end checkpoint would normally cover it.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(dashboard)/dashboard/page.tsx" tests/unit/dashboardKpiGating.test.ts
git commit -m "feat(phase-46): dashboard KPI row, asymmetric grid, greeting header, action buttons (D-1, D-3, D-4, D-5)"
```

(`DashboardCard.tsx` is not touched by this task — its `className`/`action` props already exist from
Task 46.2.1.)

---

## Sub-phase 46.3 — Layout width

### Task 46.3.1: Full-bleed lists/reports/dashboard, narrow forms (D-9)

**Files:**
- Modify: `src/app/(dashboard)/layout.tsx`
- Modify: 11 files from Task 46.0.1's list (their outer `max-w-4xl mx-auto mt-12` wrapper) plus every
  other list/report page carrying the same wrapper pattern — enumerate via `grep -rl "mt-12"
  src/app --include="*.tsx"` at implementation time (46 files, confirmed at plan time) and classify each
  as list/report (goes full-bleed) vs. form/create/edit (stays narrow).
- Test: `tests/unit/contentWidthClassification.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by later tasks.

**Note on the "single change point" framing:** the design doc's phrasing ("implemented once, in the
shared layout, not per-page") means the *decision* and the *default* live in one place — but because
individual pages currently hardcode their own `max-w-4xl mx-auto mt-12` (or `5xl`/`6xl`/`7xl`) wrapper
`<div>` rather than inheriting a layout-level wrapper, removing/keeping that div is still a per-file
edit. What stays centralized is the *rule* (this task's classification test), not literally one line of
code — 46 files each get their outer wrapper's `max-w-*` class either dropped (list/report/dashboard) or
kept (forms). Read each file before editing; do not blanket-find-replace without confirming which
category it's in.

- [ ] **Step 1: Write the failing test**

This test doesn't try to parse every page's JSX (too fragile) — it locks in the classification list
itself as a single source of truth, so a future page addition has to make an explicit choice rather than
silently defaulting either way.

```typescript
// tests/unit/contentWidthClassification.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-9: full-bleed for list/report/dashboard pages, narrow (kept
// max-w-*) for forms. This is the single source of truth for which category
// each page falls into — a future page must be added to exactly one list,
// not left to guess. Populated from `grep -rl "mt-12" src/app --include="*.tsx"`
// at plan time (46 files); the implementer classifies each at Step 3.
export const FULL_BLEED_PAGES: string[] = [
  // filled in at Step 3 — list/report/dashboard pages
]
export const NARROW_FORM_PAGES: string[] = [
  // filled in at Step 3 — create/edit/detail-form pages
]

describe('content width classification (Phase 46, D-9)', () => {
  it('every page using mt-12 at plan time is classified into exactly one list', () => {
    // This assertion is intentionally loose (>0, not an exact count) since
    // the implementer's own grep at Step 3 is authoritative, not this
    // plan's count — re-run the grep, don't trust a stale number.
    expect(FULL_BLEED_PAGES.length + NARROW_FORM_PAGES.length).toBeGreaterThan(0)
  })

  it('full-bleed pages no longer carry a max-w-* class on their outer wrapper', () => {
    for (const file of FULL_BLEED_PAGES) {
      const content = readFileSync(join(__dirname, '..', '..', file), 'utf8')
      expect(content).not.toMatch(/max-w-(4xl|5xl|6xl|7xl)\s+mx-auto\s+mt-12/)
    }
  })

  it('narrow form pages keep their max-w-* wrapper', () => {
    for (const file of NARROW_FORM_PAGES) {
      const content = readFileSync(join(__dirname, '..', '..', file), 'utf8')
      expect(content).toMatch(/max-w-(2xl|3xl|4xl|5xl)/)
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/contentWidthClassification.test.ts`
Expected: the first assertion FAILs (both lists empty).

- [ ] **Step 3: Classify and edit**

Run `grep -rln "mt-12" src/app --include="*.tsx"` fresh (46 files at plan time — re-verify, don't trust
the stale count). For each file, read it and classify:
- **Full-bleed** (drop `max-w-*` and `mx-auto`, keep `mt-12` or reduce to a smaller top margin like
  `mt-6` since full-bleed content doesn't need as much breathing room from the header): every
  report/list page — this includes all 11 files from Task 46.0.1, plus `products/page.tsx`,
  `services/page.tsx`, `suppliers/page.tsx`, `stock/page.tsx`, `customers/page.tsx`, `staff/page.tsx`,
  `roles/page.tsx`, `departments/page.tsx`, `branches/page.tsx`, `settings/page.tsx`,
  `audit-log/page.tsx`, `pos/sales/page.tsx`, `messages/page.tsx`, `seminars/page.tsx` (list view) — read
  each to confirm it's genuinely a list/table page, not a form, before adding it.
- **Narrow** (keep `max-w-*`): every `new/page.tsx`, `[id]/edit/page.tsx`, and standalone form page
  (e.g. `staff/new/page.tsx`, `products/new/page.tsx`, `expenses/new/page.tsx`) — these keep their
  existing width class unchanged, no edit needed, but still get added to `NARROW_FORM_PAGES` in the test
  so the classification is complete and future pages have a precedent to follow.
- `dashboard/page.tsx` (Task 46.2.3 already touched it): confirm its `max-w-5xl` wrapper is also dropped
  here — it wasn't addressed in 46.2.3's own diff, which is scoped to the grid/header/KPI content, not
  the outer wrapper width.

For each full-bleed file, the edit is: replace the outer `<div className="max-w-4xl mx-auto mt-12
space-y-8">`-shaped wrapper (exact classes vary per file — `5xl`/`6xl`/`7xl`, `space-y-6`/`space-y-8`)
with `<div className="mt-6 space-y-8">` (or whatever its own spacing suffix already was), dropping only
`max-w-*` and `mx-auto`.

Populate `FULL_BLEED_PAGES`/`NARROW_FORM_PAGES` in the test file with the real classified paths.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/contentWidthClassification.test.ts`
Expected: PASS.

- [ ] **Step 5: Full verification**

Run: `npx tsc --noEmit`, `npx eslint src`, `npm test`, `npm run build`. This is the widest-blast-radius
task in the phase (potentially 30+ files) — do not skip the build check.

- [ ] **Step 6: Commit**

```bash
git add src/app tests/unit/contentWidthClassification.test.ts
git commit -m "feat(phase-46): full-bleed list/report/dashboard pages, keep forms narrow (D-9)"
```

---

## Sub-phase 46.4 — Remaining polish

### Task 46.4.1: Colspan-aware `EmptyState` table variant + adoption (D-18)

**Files:**
- Modify: `src/components/ui/DataTable.tsx` (add the new table-row variant)
- Modify: page/table files enumerated in `docs/design/phase-46-candidates.md`'s Task 5 section (read it
  again at implementation time — reproduced below from the version read at plan time):
  - Page/section-level `<p>` spots: `customers/[id]` purchase history, `leave`, `expenses`, `payroll`,
    `seminars`, `reports/inventory`, `ClinicalSection`, `IntakeSection`, `LabSection`,
    `NursingVisitForm`, `audit`, `appointments`, `messaging/ThreadView`.
  - In-table spots (need the new colspan-aware variant): `SupplierTable`, `StockTable`, `StaffTable`,
    `ServiceTable`, `ProductTable`, `SalesTable`, `CustomerTable`, `BranchTable`, `DepartmentTable`,
    `SettingsTable`.
- Test: `tests/unit/emptyStateTableRow.test.ts`

**Interfaces:**
- Consumes: `EmptyState` (`@/components/ui/EmptyState`, unchanged props).
- Produces: `EmptyStateRow` — new named export from `@/components/ui/DataTable`, signature
  `{ colSpan: number; icon?: LucideIcon; title: string; description?: string; action?: ReactNode }` —
  renders a single `<tr><td colSpan={colSpan}>` wrapping an `EmptyState`. This is what every in-table
  adoption site in this task imports; its name and signature are final once Step 3 ships — later work
  in this same task (the ten in-table sites) must use this exact name, not invent a second one.

**Skill note:** invoke `impeccable:impeccable` before finalizing icon/copy choices for each empty
state — this is exactly its named domain ("empty states"), and each adoption site is a genuine per-page
judgment call per `phase-46-candidates.md`'s own framing, not a mechanical swap.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/emptyStateTableRow.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/emptyStateTableRow.test.ts`
Expected: FAIL.

- [ ] **Step 3: Add `EmptyStateRow` to `DataTable.tsx`**

Append to the file (after `TwoLineCell`):

```tsx
import EmptyState from './EmptyState'
import type { LucideIcon } from 'lucide-react'

// Table-aware wrapper around EmptyState — a single <tr> whose one <td> spans
// every column, so a table's <tbody> can render a real empty state instead of
// a bare "No X yet." text row. `colSpan` must match the table's own column
// count exactly (verified per adoption site, not derivable generically here).
interface EmptyStateRowProps {
  colSpan: number
  icon?: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}
export function EmptyStateRow({ colSpan, icon, title, description, action }: EmptyStateRowProps) {
  return (
    <tr>
      <td colSpan={colSpan} className="p-0">
        <EmptyState icon={icon} title={title} description={description} action={action} className="border-none" />
      </td>
    </tr>
  )
}
```

(`border-none` on the nested `EmptyState` strips its own dashed border, since it's already inside a
table cell — the table's own border/divider chrome from `DataTableBody`'s `divide-y` would otherwise
double up visually against `EmptyState`'s dashed box.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/emptyStateTableRow.test.ts`
Expected: PASS.

- [ ] **Step 5: Adopt across the page-level `<p>` spots**

For each of `customers/[id]` (purchase history section), `leave`, `expenses`, `payroll`, `seminars`,
`reports/inventory`, `ClinicalSection.tsx`, `IntakeSection.tsx`, `LabSection.tsx`,
`NursingVisitForm.tsx`, `audit-log`, `appointments`, `messaging/ThreadView.tsx`: read the file, find its
existing hand-rolled `<p className="text-sm text-slate">No … yet.</p>`-shaped empty message, replace
with `<EmptyState title="..." description="..." />` (pick a matching lucide icon per
`impeccable:impeccable`'s guidance from the Skill note above — e.g. `Inbox` for messages, `Receipt` for
expenses, `Users` for an empty customer-adjacent list). Preserve the exact condition under which the
empty state renders (e.g. `array.length === 0 ?`) — only the rendered content changes, not the
conditional logic.

- [ ] **Step 6: Adopt across the in-table spots using `EmptyStateRow`**

For each of `SupplierTable`, `StockTable`, `StaffTable`, `ServiceTable`, `ProductTable`, `SalesTable`,
`CustomerTable`, `BranchTable`, `DepartmentTable`, `SettingsTable`: read the file, find the existing
`<tr><td colSpan={N}>No … found.</td></tr>`-shaped empty row inside `DataTableBody` (or the raw
`<tbody>` if the table hasn't been migrated to `DataTable` subcomponents at all — confirm which; all ten
of these ARE among the 18 already migrated by Phase 45 Task 6, so they should already use
`DataTableBody`/`DataTableRow`/`DataTableCell`), replace with `<EmptyStateRow colSpan={N} title="..."
description="..." />` where `N` matches that table's actual current column count (read the table's own
`<DataTableHeadCell>` count to get `N` exactly — do not guess).

- [ ] **Step 7: Full verification**

Run: `npx tsc --noEmit`, `npx eslint src`, `npm test`, `npm run build`. ~23 files touched in this task —
do not skip the build check.

- [ ] **Step 8: Commit**

```bash
git add src/components/ui/DataTable.tsx tests/unit/emptyStateTableRow.test.ts
# (plus every adopted page/table file — list explicitly, do not use git add -A)
git commit -m "feat(phase-46): EmptyStateRow primitive + adopt EmptyState across ~20 hand-rolled spots (D-18)"
```

---

## Deferred / flagged, not built (record in `docs/tech-debt.md` at the end of the phase)

- **D-13 — POS split-pane + `CheckoutForm.tsx` L-6 split.** Deferred to Phase 47 per the locked
  decision. No task in this plan touches `CheckoutForm.tsx`'s structure.
- **D-14 — chart time-range toggle (7D/30D/3M pills).** Flagged only. Needs a data-layer change to
  `buildRevenueTrend` (currently fixed to "last 30 days") that wasn't scoped or decided. New tech-debt
  entry: *"Dashboard revenue chart has no time-range control; the prototype's 7D/30D/3M toggle needs
  `buildRevenueTrend` to accept a range parameter — deferred pending a decision on whether that's a
  Phase 46-adjacent quick add or its own small phase."*

---

## Self-Review

**Spec coverage — every D-item accounted for:**

| Item | Task | Item | Task |
|---|---|---|---|
| D-1 | 46.2.3 | D-11 | 46.1.4 |
| D-2 | 46.2.1 | D-12 | 46.1.5 |
| D-3 | 46.2.3 | D-13 | out of scope (Phase 47) |
| D-4 | 46.2.3 | D-14 | out of scope (flagged, TD entry) |
| D-5 | 46.2.3 | D-15 | 46.2.1, 46.2.3 |
| D-6 | 46.0.2 (bug fix) + 46.1.1 (redesign) | D-16 | 46.2.2 |
| D-7 | 46.1.2 | D-17 | 46.0.1 |
| D-8 | 46.1.3 | D-18 | 46.4.1 |
| D-9 | 46.3.1 | D-19 | 46.0.3 |
| D-10 | 46.1.4 | | |

All 19 items covered or explicitly deferred with a stated reason. No gaps.

**Placeholder scan:** one intentional exception, flagged inline rather than silently left vague: Task
46.2.3's `revenueTrend.total`/`deliveries.totalOwed` field names are marked as unverified best-effort
guesses with an explicit instruction to confirm against the real return types before wiring — this is
disclosed uncertainty about a field name in a file not read at plan time, not a placeholder for
undecided logic. Every other task's code is concrete and directly runnable against files actually read.

**Type/name consistency check:**
- `EmptyStateRow`'s signature (Task 46.4.1, Step 3) is defined once and every adoption site in the same
  task (Step 6) is instructed to import that exact name — no second name invented.
- `DashboardCard`'s new `action` prop (Task 46.2.1) is consumed with the same prop name in Task 46.2.3.
  Task 46.2.3 also notes a second, smaller prop addition (`className` passthrough) that Task 46.2.1's
  own spec didn't originally include — flagged explicitly in 46.2.3's steps as a note back to 46.2.1's
  reviewer, not silently added out-of-band.
- `TwoLineCell` (Task 46.2.2) is imported with the exact export name already established by Phase 45
  Task 6 (`src/components/ui/DataTable.tsx`) — confirmed by direct read at plan time, not assumed.
- The `DataTable`/`DataTableHead`/`DataTableHeadCell`/`DataTableBody`/`DataTableRow`/`DataTableCell`
  import list used identically across Task 46.0.1's eleven files and referenced again in Task 46.4.1's
  in-table adoption step — same names throughout, no drift.

**Gaps found and fixed during self-review:**
- Initially the D-17 grep turned up a 12th file (`AttachReceiptForm.tsx`); verified it's a false
  positive (a button hover class, not a table) before finalizing the file list at 11 — recorded in the
  design doc's "Verified against the register at design time" section so this isn't silently
  re-discovered by a future task.
- `customers/[id]/page.tsx` has two separate tables, not one — the design doc and Task 46.0.1 both call
  this out explicitly so the migration doesn't stop after the first `<table>` match.
