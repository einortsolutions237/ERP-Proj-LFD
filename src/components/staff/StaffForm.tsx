'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ROLES, type RoleId } from '@/lib/auth/permissions'
import type { Staff } from '@/lib/types/staff'
import FormSection from '@/components/ui/FormSection'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

// super_admin is structurally absent from this list — not filtered out at
// validation time, but never present for the <select> to render as an option.
const SELECTABLE_ROLE_OPTIONS = ROLES.filter((r) => r !== 'super_admin')

// Only used when a super_admin actor is editing a DIFFERENT super_admin
// account — see Phase 38.6 Task 6. 'super_admin' must be a real, present
// <option> in this one case so the <select>'s current value always
// matches a real option (never silently defaults to something else and
// gets submitted as an accidental demotion).
const ROLE_OPTIONS_FOR_SUPER_ADMIN_TARGET: RoleId[] = ['super_admin', ...SELECTABLE_ROLE_OPTIONS]

// Display-only — humanizes the raw role enum ("branch_manager" ->
// "Branch Manager") for the <option> label; the submitted value is still the
// raw RoleId, never this display string.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export interface StaffFormProps {
  mode: 'create' | 'edit'
  staffId?: string
  initial?: Partial<Staff>
  viewerRole?: RoleId
  viewerUid?: string
  branches?: { id: string; name: string }[]
}

export default function StaffForm({ mode, staffId, initial, viewerRole, viewerUid, branches }: StaffFormProps) {
  const router = useRouter()
  const [name, setName] = useState(initial?.name ?? '')
  const [email, setEmail] = useState(initial?.email ?? '')
  const [role, setRole] = useState<RoleId>((initial?.role as RoleId) ?? SELECTABLE_ROLE_OPTIONS[0])
  const [branchId, setBranchId] = useState(initial?.branchId ?? branches?.[0]?.id ?? '')
  const [department, setDepartment] = useState(initial?.department ?? '')
  const [phone, setPhone] = useState(initial?.contact?.phone ?? '')
  const [address, setAddress] = useState(initial?.contact?.address ?? '')
  const [emergencyName, setEmergencyName] = useState(initial?.emergencyContact?.name ?? '')
  const [emergencyPhone, setEmergencyPhone] = useState(initial?.emergencyContact?.phone ?? '')
  const [emergencyRelationship, setEmergencyRelationship] = useState(initial?.emergencyContact?.relationship ?? '')
  const [startDate, setStartDate] = useState(initial?.employment?.startDate ?? '')
  const [status, setStatus] = useState<'active' | 'inactive'>(initial?.employment?.status ?? 'active')
  const [qualifications, setQualifications] = useState((initial?.qualifications ?? []).join(', '))
  const [baseSalary, setBaseSalary] = useState(initial?.baseSalary != null ? String(initial.baseSalary) : '')
  const [error, setError] = useState<string | null>(null)
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const isSuperAdminTarget = initial?.role === 'super_admin'
  const isSelfEdit = mode === 'edit' && !!viewerUid && viewerUid === staffId
  // A super_admin actor may edit a DIFFERENT super_admin's role/status
  // (Phase 38.6 Task 3's server-side fix); every other combination —
  // including a super_admin editing their OWN record — stays protected.
  const canEditSuperAdminTarget = isSuperAdminTarget && viewerRole === 'super_admin' && !isSelfEdit
  const cancelHref = mode === 'create' ? '/staff' : `/staff/${staffId}`

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const payload = {
      name,
      email,
      role,
      // Sent unconditionally, same as `role` — the server no-ops when it
      // matches the existing value and only acts (validate + custom-claims
      // sync + forced re-auth) on an actual change.
      branchId,
      department: department || null,
      contact: { phone: phone || null, address: address || null },
      emergencyContact: {
        name: emergencyName || null,
        phone: emergencyPhone || null,
        relationship: emergencyRelationship || null,
      },
      // Create: POST reads a top-level `startDate` (see /api/staff route.ts).
      // Edit: PATCH replaces the whole `employment` map on write (Firestore
      // Admin SDK .update() with a plain object, not dot-notation), so both
      // `status` and `startDate` must travel together inside `employment` or
      // the other field gets silently wiped from the document.
      startDate: mode === 'create' ? startDate || undefined : undefined,
      employment: mode === 'edit' ? { status, startDate: startDate || undefined } : undefined,
      qualifications: qualifications
        .split(',')
        .map((q) => q.trim())
        .filter(Boolean),
      baseSalary: mode === 'edit' ? (baseSalary.trim() === '' ? null : Number(baseSalary)) : undefined,
    }

    try {
      const res = await fetch(mode === 'create' ? '/api/staff' : `/api/staff/${staffId}`, {
        method: mode === 'create' ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save — check your connection and try again.')
        setSubmitting(false)
        return
      }
      if (mode === 'create' && body.tempPassword) {
        setTempPassword(body.tempPassword)
        setSubmitting(false)
        return
      }
      router.push('/staff')
    } catch {
      setError('Could not save — check your connection and try again.')
      setSubmitting(false)
    }
  }

  async function handleCopyPassword() {
    if (!tempPassword) return
    try {
      await navigator.clipboard.writeText(tempPassword)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can fail (permissions, non-HTTPS context); the
      // password is still visible and manually selectable either way.
    }
  }

  if (tempPassword) {
    return (
      <div className="max-w-md space-y-4">
        <p className="text-sm text-ink">
          Staff account created. Share this temporary password with the new staff member securely
          — it will not be shown again:
        </p>
        <div className="flex items-center gap-2">
          <code className="block flex-1 rounded-lg bg-mist/40 px-3 py-2 font-mono text-ink break-all">{tempPassword}</code>
          <Button variant="secondary" className="shrink-0" onClick={handleCopyPassword}>
            {copied ? 'Copied!' : 'Copy'}
          </Button>
        </div>
        <Button onClick={() => router.push('/staff')}>Done</Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md md:max-w-2xl space-y-4">
      <FormSection>
        <div>
          <label htmlFor="staff-name" className="block text-sm font-medium text-ink">
            Name
          </label>
          <input
            id="staff-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
        <div>
          <label htmlFor="staff-email" className="block text-sm font-medium text-ink">
            Email
          </label>
          <input
            id="staff-email"
            type="email"
            required
            disabled={mode === 'edit'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
      </FormSection>
      <FormSection>
        <div>
          <label htmlFor="staff-role" className="block text-sm font-medium text-ink">
            Role
          </label>
          {isSuperAdminTarget && !canEditSuperAdminTarget ? (
            <input
              id="staff-role"
              disabled
              value="super_admin (protected — cannot be changed here)"
              className="w-full rounded-lg border border-mist bg-mist/40 px-3 py-2 text-ink"
            />
          ) : (
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as RoleId)}
              className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
            >
              {(canEditSuperAdminTarget ? ROLE_OPTIONS_FOR_SUPER_ADMIN_TARGET : SELECTABLE_ROLE_OPTIONS).map((r) => (
                <option key={r} value={r}>
                  {r === 'super_admin' ? 'super_admin (current — no change)' : humanizeRole(r)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div>
          <label htmlFor="staff-department" className="block text-sm font-medium text-ink">
            Department
          </label>
          <input
            id="staff-department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
      </FormSection>
      <FormSection>
        <div>
          <label htmlFor="staff-branch" className="block text-sm font-medium text-ink">
            Branch
          </label>
          {branches && branches.length > 0 ? (
            <select
              id="staff-branch"
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="staff-branch"
              disabled
              value="No branches exist yet — create one first"
              className="w-full rounded-lg border border-mist bg-mist/40 px-3 py-2 text-ink"
            />
          )}
        </div>
      </FormSection>
      <FormSection>
        <div>
          <label htmlFor="staff-phone" className="block text-sm font-medium text-ink">
            Phone
          </label>
          <input
            id="staff-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
        <div>
          <label htmlFor="staff-address" className="block text-sm font-medium text-ink">
            Address
          </label>
          <input
            id="staff-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
      </FormSection>
      <fieldset className="rounded-2xl border border-mist shadow-[var(--shadow-card)] bg-surface p-3 space-y-2">
        <legend className="text-sm font-medium text-ink px-1">Emergency contact</legend>
        <label htmlFor="staff-emergency-name" className="sr-only">
          Emergency contact name
        </label>
        <input
          id="staff-emergency-name"
          placeholder="Name"
          value={emergencyName}
          onChange={(e) => setEmergencyName(e.target.value)}
          className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
        />
        <label htmlFor="staff-emergency-phone" className="sr-only">
          Emergency contact phone
        </label>
        <input
          id="staff-emergency-phone"
          type="tel"
          placeholder="Phone"
          value={emergencyPhone}
          onChange={(e) => setEmergencyPhone(e.target.value)}
          className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
        />
        <label htmlFor="staff-emergency-relationship" className="sr-only">
          Emergency contact relationship
        </label>
        <input
          id="staff-emergency-relationship"
          placeholder="Relationship"
          value={emergencyRelationship}
          onChange={(e) => setEmergencyRelationship(e.target.value)}
          className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
        />
      </fieldset>
      <FormSection>
        <div>
          <label htmlFor="staff-start-date" className="block text-sm font-medium text-ink">
            Start date
          </label>
          <input
            id="staff-start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
        {mode === 'edit' && (
          <div>
            <label htmlFor="staff-status" className="block text-sm font-medium text-ink">
              Employment status
            </label>
            {isSuperAdminTarget && !canEditSuperAdminTarget ? (
              <input
                id="staff-status"
                disabled
                value={`${status} (protected — cannot be changed here)`}
                className="w-full rounded-lg border border-mist bg-mist/40 px-3 py-2 text-ink"
              />
            ) : (
              <select
                id="staff-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
              >
                <option value="active">active</option>
                <option value="inactive">inactive</option>
              </select>
            )}
          </div>
        )}
      </FormSection>
      <FormSection>
        <div>
          <label htmlFor="staff-qualifications" className="block text-sm font-medium text-ink">
            Qualifications (comma-separated)
          </label>
          <input
            id="staff-qualifications"
            value={qualifications}
            onChange={(e) => setQualifications(e.target.value)}
            className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
        {mode === 'edit' && (
          <div>
            <label htmlFor="staff-base-salary" className="block text-sm font-medium text-ink">
              Base salary
            </label>
            <input
              id="staff-base-salary"
              type="number"
              step="0.01"
              min="0"
              placeholder="Not set"
              value={baseSalary}
              onChange={(e) => setBaseSalary(e.target.value)}
              className="w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink placeholder:text-slate focus:border-marine"
            />
          </div>
        )}
      </FormSection>
      {error && <Alert tone="error" inline>{error}</Alert>}
      <div className="flex items-center gap-2">
        <Button type="submit" loading={submitting}>
          {mode === 'create' ? 'Create staff member' : 'Save changes'}
        </Button>
        <Link
          href={cancelHref}
          className="inline-flex min-h-11 items-center rounded-lg border border-mist px-3 text-sm text-ink transition-colors duration-200 hover:bg-mist"
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}
