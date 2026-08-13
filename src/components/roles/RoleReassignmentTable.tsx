'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ROLES, type RoleId } from '@/lib/auth/permissions'
import type { StaffRow } from '@/components/staff/StaffTable'
import Alert from '@/components/ui/Alert'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

// Same list StaffForm uses — super_admin is structurally absent, never an
// option a caller can select into. This is the third place this exact
// exclusion appears (staff create form, staff edit form, and here).
const SELECTABLE_ROLE_OPTIONS = ROLES.filter((r) => r !== 'super_admin')

// Mirrors StaffForm.tsx's identical constant (Phase 38.6 Task 6) — only used
// when a super_admin actor is reassigning a DIFFERENT super_admin's role.
// 'super_admin' must be a real, present <option> in this one case so the
// <select>'s current value always matches a real option (never silently
// defaults to the first option and gets submitted as an accidental demotion).
const ROLE_OPTIONS_FOR_SUPER_ADMIN_TARGET: RoleId[] = ['super_admin', ...SELECTABLE_ROLE_OPTIONS]

// Display-only — same humanizeRole every other role-displaying component in
// this app duplicates locally (StaffTable, StaffForm, NavShell, messaging) —
// never used for any access decision.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export default function RoleReassignmentTable({
  staff,
  canAssign,
  viewerRole,
  viewerUid,
}: {
  staff: StaffRow[]
  canAssign: boolean
  viewerRole?: RoleId
  viewerUid?: string
}) {
  const router = useRouter()
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sorted = [...staff].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name))

  // A super_admin actor may reassign a DIFFERENT super_admin's role (Phase
  // 38.6's server-side fix, src/app/api/staff/[staffId]/route.ts:36); every
  // other combination — including a super_admin reassigning themselves —
  // stays protected. Mirrors StaffForm.tsx's canEditSuperAdminTarget exactly.
  function canEditRow(row: StaffRow): boolean {
    return row.role === 'super_admin' && viewerRole === 'super_admin' && viewerUid !== row.id
  }

  async function handleRoleChange(row: StaffRow, newRole: RoleId) {
    if (row.role === 'super_admin' && !canEditRow(row)) return // structurally disabled below too; belt and suspenders
    setError(null)
    setUpdatingId(row.id)
    try {
      const res = await fetch(`/api/staff/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Reassignment failed')
        return
      }
      router.refresh()
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error" inline>{error}</Alert>}
      <div className="space-y-3 md:hidden">
        {sorted.length === 0 ? (
          <p className="rounded-2xl border border-mist bg-surface px-3 py-8 text-center text-sm text-slate shadow-[var(--shadow-card)]">
            No staff to reassign.
          </p>
        ) : (
          sorted.map((row) => {
            const isSuperAdmin = row.role === 'super_admin'
            const canEditThisRow = canEditRow(row)
            return (
              <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.name}>
                    {row.name}
                  </p>
                  <p className="truncate text-xs text-slate" title={row.email}>
                    {row.email}
                  </p>
                  <p className="text-xs text-slate">Current role: {humanizeRole(row.role)}</p>
                </div>
                <div className="border-t border-mist pt-2">
                  {isSuperAdmin && !canEditThisRow ? (
                    <span className="italic text-slate">protected — no reassignment control</span>
                  ) : canAssign ? (
                    <>
                      <label className="sr-only" htmlFor={`reassign-card-${row.id}`}>
                        Reassign role for {row.name}
                      </label>
                      <select
                        id={`reassign-card-${row.id}`}
                        defaultValue={row.role}
                        disabled={updatingId === row.id}
                        onChange={(e) => handleRoleChange(row, e.target.value as RoleId)}
                        className="min-h-11 w-full rounded-lg border border-mist bg-paper px-2 py-1 text-ink focus:border-marine disabled:opacity-50"
                      >
                        {(canEditThisRow ? ROLE_OPTIONS_FOR_SUPER_ADMIN_TARGET : SELECTABLE_ROLE_OPTIONS).map((r) => (
                          <option key={r} value={r}>
                            {r === 'super_admin' ? 'super_admin (current — no change)' : humanizeRole(r)}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="italic text-slate">no permission to reassign</span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>
                  Name
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Email
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Current role
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Reassign
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {sorted.map((row) => {
                const isSuperAdmin = row.role === 'super_admin'
                const canEditThisRow = canEditRow(row)
                return (
                  <DataTableRow key={row.id}>
                    <DataTableCell className="max-w-[12rem] truncate" title={row.name}>
                      {row.name}
                    </DataTableCell>
                    <DataTableCell className="max-w-[14rem] truncate" title={row.email}>
                      {row.email}
                    </DataTableCell>
                    <DataTableCell>{humanizeRole(row.role)}</DataTableCell>
                    <DataTableCell>
                      {isSuperAdmin && !canEditThisRow ? (
                        <span className="italic text-slate">protected — no reassignment control</span>
                      ) : canAssign ? (
                        <>
                          <label className="sr-only" htmlFor={`reassign-${row.id}`}>
                            Reassign role for {row.name}
                          </label>
                          <select
                            id={`reassign-${row.id}`}
                            defaultValue={row.role}
                            disabled={updatingId === row.id}
                            onChange={(e) => handleRoleChange(row, e.target.value as RoleId)}
                            className="rounded-lg border border-mist bg-paper px-2 py-1 text-ink focus:border-marine disabled:opacity-50"
                          >
                            {(canEditThisRow ? ROLE_OPTIONS_FOR_SUPER_ADMIN_TARGET : SELECTABLE_ROLE_OPTIONS).map((r) => (
                              <option key={r} value={r}>
                                {r === 'super_admin' ? 'super_admin (current — no change)' : humanizeRole(r)}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <span className="italic text-slate">no permission to reassign</span>
                      )}
                    </DataTableCell>
                  </DataTableRow>
                )
              })}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
