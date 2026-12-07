'use client'
import { useState } from 'react'
import { ROLES, ROLE_CAPABILITIES, type Capability, type RoleId } from '@/lib/auth/permissions'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import RoleCapabilityDetail from './RoleCapabilityDetail'
import { cn } from '@/lib/cn'

const CAPABILITIES = Object.keys(ROLE_CAPABILITIES) as Capability[]
const SELECTABLE_ROLES = ROLES.filter((r) => r !== 'super_admin')

// Display-only — this project's established per-file humanizeRole duplicate
// (StaffTable, StaffForm, NavShell, messaging, RoleReassignmentTable all have
// their own copy; never used for any access decision).
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

// Replaces the old one-column-per-capability matrix (52 capability columns —
// the root cause of the role name scrolling out of view and the in-cell
// editor's overlapping text). Role list + a single full-width detail pane
// for whichever role is selected, so the capability editor finally gets a
// real width to lay out in instead of a ~200px table cell.
export default function RoleBrowser({
  overrides,
  canEdit,
}: {
  overrides: Partial<Record<RoleId, Capability[]>>
  canEdit: boolean
}) {
  const [selectedRole, setSelectedRole] = useState<RoleId | null>(SELECTABLE_ROLES[0] ?? null)

  function effectiveCapabilitiesFor(role: RoleId): Capability[] {
    return overrides[role] ?? CAPABILITIES.filter((cap) => ROLE_CAPABILITIES[cap].includes(role))
  }

  function RoleListButton({ role, expanded, onToggle }: { role: RoleId; expanded: boolean; onToggle: () => void }) {
    const override = overrides[role] ?? null
    const grantedCount = effectiveCapabilitiesFor(role).length
    return (
      <Button
        type="button"
        variant="ghost"
        onClick={onToggle}
        aria-expanded={expanded}
        className={cn(
          'h-auto min-h-0 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left normal-case',
          expanded ? 'border-marine bg-marine/10 hover:bg-marine/10' : 'border-mist bg-surface'
        )}
      >
        <span className="min-w-0">
          <span className={cn('block truncate text-sm font-medium', expanded ? 'text-marine' : 'text-ink')}>
            {humanizeRole(role)}
          </span>
          <span className="block text-xs font-normal text-slate">
            {grantedCount} of {CAPABILITIES.length} capabilities
          </span>
        </span>
        {override && (
          <Badge tone="warning" className="shrink-0">
            Overridden
          </Badge>
        )}
      </Button>
    )
  }

  const superAdminCard = (
    <div className="rounded-xl border border-mist bg-mist/40 px-3 py-2.5">
      <p className="text-sm font-medium text-ink">{humanizeRole('super_admin')}</p>
      <p className="text-xs italic text-slate">Full access, protected — not shown below.</p>
    </div>
  )

  return (
    <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
      {/* Desktop: role list + detail pane side by side */}
      <div className="hidden md:flex md:items-stretch">
        <div className="w-72 shrink-0 space-y-2 border-r border-mist p-4">
          {superAdminCard}
          {SELECTABLE_ROLES.map((role) => (
            <RoleListButton key={role} role={role} expanded={selectedRole === role} onToggle={() => setSelectedRole(role)} />
          ))}
        </div>
        <div className="min-w-0 flex-1 p-4">
          {selectedRole && (
            <RoleCapabilityDetail
              key={selectedRole}
              role={selectedRole}
              effectiveCapabilities={effectiveCapabilitiesFor(selectedRole)}
              hasOverride={!!overrides[selectedRole]}
              canEdit={canEdit}
            />
          )}
        </div>
      </div>

      {/* Mobile: accordion — tap a role to expand its detail in place */}
      <div className="space-y-2 p-4 md:hidden">
        {superAdminCard}
        {SELECTABLE_ROLES.map((role) => {
          const expanded = selectedRole === role
          return (
            <div key={role} className="space-y-2">
              <RoleListButton role={role} expanded={expanded} onToggle={() => setSelectedRole(expanded ? null : role)} />
              {expanded && (
                <div className="rounded-xl border border-mist p-3">
                  <RoleCapabilityDetail
                    key={role}
                    role={role}
                    effectiveCapabilities={effectiveCapabilitiesFor(role)}
                    hasOverride={!!overrides[role]}
                    canEdit={canEdit}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
