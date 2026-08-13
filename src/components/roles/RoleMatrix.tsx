import { ROLES, ROLE_CAPABILITIES, type Capability, type RoleId } from '@/lib/auth/permissions'
import Badge from '@/components/ui/Badge'
import RoleCapabilityEditor from './RoleCapabilityEditor'

const CAPABILITIES = Object.keys(ROLE_CAPABILITIES) as Capability[]

export default function RoleMatrix({
  overrides,
  canEdit,
}: {
  overrides: Partial<Record<RoleId, Capability[]>>
  canEdit: boolean
}) {
  return (
    <>
      {/* Desktop grid — unchanged, hidden on mobile */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-mist/40">
              <th scope="col" className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">
                Role
              </th>
              {CAPABILITIES.map((cap) => (
                <th
                  key={cap}
                  scope="col"
                  className="whitespace-nowrap px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate"
                >
                  {cap}
                </th>
              ))}
              {canEdit && (
                <th scope="col" className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">
                  Override
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {ROLES.map((role) => {
              if (role === 'super_admin') {
                return (
                  <tr key={role} className="bg-mist/40">
                    <td className="px-3 py-2 font-medium text-ink">{role}</td>
                    <td colSpan={CAPABILITIES.length + (canEdit ? 1 : 0)} className="px-3 py-2 italic text-slate">
                      (full access, protected)
                    </td>
                  </tr>
                )
              }
              const override = overrides[role] ?? null
              const effective = override ?? CAPABILITIES.filter((cap) => ROLE_CAPABILITIES[cap].includes(role))
              return (
                <tr key={role} className="transition-colors duration-200 hover:bg-mist/40">
                  <td className="px-3 py-2 font-medium text-ink">
                    {role}
                    {override && (
                      <Badge tone="warning" className="ml-2">
                        overridden
                      </Badge>
                    )}
                  </td>
                  {CAPABILITIES.map((cap) => {
                    const granted = effective.includes(cap)
                    return (
                      <td key={cap} className="px-3 py-2 text-center">
                        {granted ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-success/10 text-success">
                            <span aria-hidden="true">✓</span>
                            <span className="sr-only">Granted</span>
                          </span>
                        ) : (
                          <span aria-hidden="true" className="text-slate">
                            —
                          </span>
                        )}
                      </td>
                    )
                  })}
                  {canEdit && (
                    <td className="px-3 py-2">
                      <RoleCapabilityEditor role={role} capabilities={CAPABILITIES} effectiveCapabilities={effective} hasOverride={!!override} />
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      </div>

      {/* Mobile stacked view — one block per role, same tinted-badge idiom */}
      <div className="md:hidden space-y-4">
        {ROLES.map((role) => {
          if (role === 'super_admin') {
            return (
              <div key={role} className="rounded-2xl border border-mist bg-mist/40 p-4">
                <p className="font-medium text-ink">{role}</p>
                <p className="mt-1 text-sm italic text-slate">(full access, protected)</p>
              </div>
            )
          }
          const override = overrides[role] ?? null
          const effective = override ?? CAPABILITIES.filter((cap) => ROLE_CAPABILITIES[cap].includes(role))
          return (
            <div key={role} className="rounded-2xl border border-mist bg-surface p-4 shadow-[var(--shadow-card)]">
              <div className="flex items-center">
                <span className="font-medium text-ink">{role}</span>
                {override && (
                  <Badge tone="warning" className="ml-2">
                    overridden
                  </Badge>
                )}
              </div>
              <ul className="mt-3 divide-y divide-mist">
                {CAPABILITIES.map((cap) => {
                  const granted = effective.includes(cap)
                  return (
                    <li key={cap} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-ink">{cap}</span>
                      {granted ? (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                          <span aria-hidden="true">✓</span>
                          <span className="sr-only">Granted</span>
                        </span>
                      ) : (
                        <span aria-hidden="true" className="shrink-0 text-slate">
                          —
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {canEdit && (
                <div className="mt-3">
                  <RoleCapabilityEditor role={role} capabilities={CAPABILITIES} effectiveCapabilities={effective} hasOverride={!!override} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
