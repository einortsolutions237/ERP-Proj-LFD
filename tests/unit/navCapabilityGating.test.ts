import { describe, it, expect } from 'vitest'
import { NAV_GROUPS, filterNavGroups } from '@/components/layout/Sidebar'
import { ROLE_CAPABILITIES, hasEffectiveCapability, type Capability, type RoleId } from '@/lib/auth/permissions'

// The whole point of this suite is that the sidebar's capability gating is the
// REAL gating logic, not a re-implementation. It imports the real NAV_GROUPS,
// the real filterNavGroups, and the real hasEffectiveCapability — nothing is
// mocked. If a future edit ever ungated a link or weakened the filter, one of
// these assertions fails.

const VALID_CAPABILITIES = new Set(Object.keys(ROLE_CAPABILITIES))

function user(role: RoleId, effectiveCapabilities: Capability[] | null = null) {
  return { role, effectiveCapabilities }
}

function labelsOf(groups: ReturnType<typeof filterNavGroups>): string[] {
  return groups.flatMap((g) => g.links.map((l) => l.label))
}

function hrefsOf(groups: ReturnType<typeof filterNavGroups>): string[] {
  return groups.flatMap((g) => g.links.map((l) => l.href))
}

describe('nav capability gating', () => {
  it('every nav link declares a valid capability OR the intentional-public sentinel', () => {
    expect(NAV_GROUPS.length).toBeGreaterThan(0)
    for (const group of NAV_GROUPS) {
      expect(group.links.length).toBeGreaterThan(0)
      for (const link of group.links) {
        if (link.capability === null) continue // public-by-design (Dashboard), not an accidental gap
        const caps = Array.isArray(link.capability) ? link.capability : [link.capability]
        // an accidentally-ungated link would have an empty or invalid capability
        expect(caps.length).toBeGreaterThan(0)
        for (const c of caps) {
          expect(VALID_CAPABILITIES.has(c)).toBe(true)
        }
      }
    }
  })

  it('the Dashboard link is public-by-design — visible even with ZERO capabilities', () => {
    const nobody = user('nurse', [])
    const hrefs = hrefsOf(filterNavGroups(NAV_GROUPS, nobody))
    expect(hrefs).toContain('/dashboard')
  })

  it('nurse does NOT see Payroll, Audit Log, or Settings', () => {
    const labels = labelsOf(filterNavGroups(NAV_GROUPS, user('nurse')))
    expect(labels).not.toContain('Payroll')
    expect(labels).not.toContain('Audit Log')
    expect(labels).not.toContain('Settings')
  })

  it('super_admin sees a strict superset of what nurse sees', () => {
    const nurseHrefs = new Set(hrefsOf(filterNavGroups(NAV_GROUPS, user('nurse'))))
    const superHrefs = new Set(hrefsOf(filterNavGroups(NAV_GROUPS, user('super_admin'))))
    for (const href of nurseHrefs) {
      expect(superHrefs.has(href)).toBe(true)
    }
    expect(superHrefs.size).toBeGreaterThan(nurseHrefs.size)
  })

  it('applies ANY-OF union semantics for multi-capability links', () => {
    // The Seminars link requires ANY of three seminar capabilities. `protocol`
    // holds only seminars.attendance.record — so an any-of filter must show it,
    // an all-of filter would hide it. This pins the `.some` semantics.
    const protocolLabels = labelsOf(filterNavGroups(NAV_GROUPS, user('protocol')))
    expect(protocolLabels).toContain('Seminars')

    // Sanity: protocol genuinely lacks one of the three seminar caps
    // (seminars.manage) yet the link still shows — that is the any-of behavior.
    const p = user('protocol')
    expect(hasEffectiveCapability(p, 'seminars.manage')).toBe(false)
    expect(hasEffectiveCapability(p, 'seminars.attendance.record')).toBe(true)
  })

  it('hides a group entirely when all of its links are filtered out', () => {
    // A user granted only messaging.access (via an override) can see the two
    // OVERVIEW links and nothing else — every other group has all its links
    // filtered out and must be dropped, not rendered as an empty heading.
    const messagingOnly = user('nurse', ['messaging.access'])
    const visible = filterNavGroups(NAV_GROUPS, messagingOnly)
    expect(visible.map((g) => g.group)).toEqual(['OVERVIEW'])
    for (const group of visible) {
      expect(group.links.length).toBeGreaterThan(0)
    }
  })

  it('with zero capabilities, only the public Dashboard survives — every gated group is hidden', () => {
    const nobody = user('nurse', [])
    const visible = filterNavGroups(NAV_GROUPS, nobody)
    // OVERVIEW survives solely because of the public Dashboard link; Messages
    // (messaging.access) is filtered out, and every other group is empty->hidden.
    expect(visible.map((g) => g.group)).toEqual(['OVERVIEW'])
    expect(labelsOf(visible)).toEqual(['Dashboard'])
    for (const group of visible) {
      expect(group.links.length).toBeGreaterThan(0)
    }
  })

  it('every visible link genuinely passes the real hasEffectiveCapability check', () => {
    const roles: RoleId[] = ['super_admin', 'branch_manager', 'cashier', 'doctor', 'nurse', 'finance_admin']
    for (const role of roles) {
      const u = user(role)
      for (const group of filterNavGroups(NAV_GROUPS, u)) {
        for (const link of group.links) {
          if (link.capability === null) continue // public link passes unconditionally by design
          const caps = Array.isArray(link.capability) ? link.capability : [link.capability]
          expect(caps.some((c) => hasEffectiveCapability(u, c))).toBe(true)
        }
      }
    }
  })
})
