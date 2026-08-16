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
    // email text node. After the fix, the outer span has flex/items-center/gap-1
    // and does NOT have truncate/max-w, while the inner email span has its own
    // max-w-[12rem] truncate, and the role span is shrink-0.
    const identityBlockMatch = content.match(
      /<span className="hidden ([^"]*)">\s*<span[^>]*className="([^"]*)">\{user\.email\}<\/span>[\s\S]*?<span[^>]*className="([^"]*)">\{humanizeRole\(user\.role\)\}<\/span>/
    )
    expect(identityBlockMatch).not.toBeNull()
    const outerWrapperClasses = identityBlockMatch![1]
    expect(outerWrapperClasses).not.toContain('truncate')
    expect(outerWrapperClasses).not.toMatch(/max-w-\[/)
    // Verify the email span has its own max-w-[12rem] truncate scope,
    // so the truncation behavior is preserved even if outer wrapper changes
    const emailSpanClasses = identityBlockMatch![2]
    expect(emailSpanClasses).toContain('truncate')
    expect(emailSpanClasses).toContain('max-w-[12rem]')
    // Also verify the role span has shrink-0 to prevent compression
    const roleSpanClasses = identityBlockMatch![3]
    expect(roleSpanClasses).toContain('shrink-0')
  })
})
