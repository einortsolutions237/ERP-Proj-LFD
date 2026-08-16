import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// D-6 bug (original, Task 46.0.2): NavShell.tsx wrapped BOTH the user's email
// and their humanized role in one `max-w-[16rem] truncate` span, so a long
// email left no width budget for the role text and it rendered clipped
// ("Sup…" for super_admin). The fix gave the role label its own
// non-truncated element.
//
// Task 46.1.1 replaced that whole identity region with an avatar-triggered
// dropdown (name/role + email now render in two places — the lg+ trigger
// button, and the <lg popover's mobile-only identity header — instead of one
// inline span). This test was updated to match that new structure; the
// underlying invariant it protects is unchanged: humanizeRole(user.role)
// must never sit inside a `truncate`/`max-w-[...]` scope. This test can't
// render the component (no DOM test setup in this repo — every other UI
// check in this codebase is source-level, matching navCapabilityGating.test.ts's
// own approach), so it asserts on source structure.
describe('NavShell role label (Phase 46, D-6)', () => {
  it('the trigger button role label is not inside the truncating email wrapper', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    // lg+ trigger: role span rendered first (no truncate), email span second
    // (its own max-w-[...] truncate scope).
    const triggerMatch = content.match(
      /<span className="hidden text-left lg:block">\s*<span[^>]*className="([^"]*)">\{humanizeRole\(user\.role\)\}<\/span>\s*<span[^>]*className="([^"]*)">\{user\.email\}<\/span>/
    )
    expect(triggerMatch).not.toBeNull()
    const roleSpanClasses = triggerMatch![1]
    expect(roleSpanClasses).not.toContain('truncate')
    expect(roleSpanClasses).not.toMatch(/max-w-\[/)
    const emailSpanClasses = triggerMatch![2]
    expect(emailSpanClasses).toContain('truncate')
    expect(emailSpanClasses).toMatch(/max-w-\[/)
  })

  it('the mobile popover identity header role label is not inside the truncating email wrapper', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    // <lg popover header (the trigger hides role/email entirely below lg):
    // role paragraph first (no truncate), email paragraph second (its own
    // truncate scope).
    const popoverMatch = content.match(
      /<p className="([^"]*)">\{humanizeRole\(user\.role\)\}<\/p>\s*<p className="([^"]*)">\{user\.email\}<\/p>/
    )
    expect(popoverMatch).not.toBeNull()
    const roleParaClasses = popoverMatch![1]
    expect(roleParaClasses).not.toContain('truncate')
    const emailParaClasses = popoverMatch![2]
    expect(emailParaClasses).toContain('truncate')
  })
})
