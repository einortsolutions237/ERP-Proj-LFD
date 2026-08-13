import { ROLES, ROLE_CAPABILITIES, type Capability, type RoleId } from '@/lib/auth/permissions'
import Badge from '@/components/ui/Badge'
import RoleCapabilityEditor from './RoleCapabilityEditor'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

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
      <DataTable>
          <DataTableHead>
              <DataTableHeadCell>
                Role
              </DataTableHeadCell>
              {CAPABILITIES.map((cap) => (
                <DataTableHeadCell key={cap} className="whitespace-nowrap">
                  {cap}
                </DataTableHeadCell>
              ))}
              {canEdit && (
                <DataTableHeadCell>
                  Override
                </DataTableHeadCell>
              )}
          </DataTableHead>
          <DataTableBody>
            {ROLES.map((role) => {
              if (role === 'super_admin') {
                return (
                  <tr key={role} className="bg-slate/5">
                    <DataTableCell className="font-medium">{role}</DataTableCell>
                    <DataTableCell colSpan={CAPABILITIES.length + (canEdit ? 1 : 0)} className="italic text-slate">
                      (full access, protected)
                    </DataTableCell>
                  </tr>
                )
              }
              const override = overrides[role] ?? null
              const effective = override ?? CAPABILITIES.filter((cap) => ROLE_CAPABILITIES[cap].includes(role))
              return (
                <DataTableRow key={role}>
                  <DataTableCell className="font-medium">
                    {role}
                    {override && (
                      <Badge tone="warning" className="ml-2">
                        overridden
                      </Badge>
                    )}
                  </DataTableCell>
                  {CAPABILITIES.map((cap) => {
                    const granted = effective.includes(cap)
                    return (
                      <DataTableCell key={cap} className="text-center">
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
                      </DataTableCell>
                    )
                  })}
                  {canEdit && (
                    <DataTableCell>
                      <RoleCapabilityEditor role={role} capabilities={CAPABILITIES} effectiveCapabilities={effective} hasOverride={!!override} />
                    </DataTableCell>
                  )}
                </DataTableRow>
              )
            })}
          </DataTableBody>
      </DataTable>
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
