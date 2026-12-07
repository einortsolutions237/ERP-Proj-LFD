'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Capability, RoleId } from '@/lib/auth/permissions'
import { CAPABILITY_INFO, CAPABILITY_MODULE_LABELS, CAPABILITY_MODULE_ORDER } from '@/lib/auth/capabilityLabels'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Alert from '@/components/ui/Alert'

const ALL_CAPABILITIES = Object.keys(CAPABILITY_INFO) as Capability[]

function GrantedMark({ granted }: { granted: boolean }) {
  if (!granted) {
    return (
      <span aria-hidden="true" className="text-slate">
        —
      </span>
    )
  }
  return (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-success/10 text-success">
      <span aria-hidden="true">✓</span>
      <span className="sr-only">Granted</span>
    </span>
  )
}

// The full-width replacement for the old RoleCapabilityEditor, which rendered
// this same checkbox list inside one ~200px table cell — the root cause of
// the overlapping/garbled text this redesign fixes. Keyed by `role` in the
// parent (RoleBrowser) so switching roles remounts this component fresh,
// which is what resets `editing`/`selected` without an extra effect.
export default function RoleCapabilityDetail({
  role,
  effectiveCapabilities,
  hasOverride,
  canEdit,
}: {
  role: RoleId
  effectiveCapabilities: Capability[]
  hasOverride: boolean
  canEdit: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<Set<Capability>>(new Set(effectiveCapabilities))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggle(cap: Capability) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(cap)) next.delete(cap)
      else next.add(cap)
      return next
    })
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/role-capability-overrides/${role}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ capabilities: Array.from(selected) }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save')
        return
      }
      setEditing(false)
      router.refresh()
    } catch {
      setError('Could not reach the server — the change was not saved.')
    } finally {
      setSaving(false)
    }
  }

  async function handleReset() {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/role-capability-overrides/${role}`, { method: 'DELETE' })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not reset')
        return
      }
      setEditing(false)
      router.refresh()
    } catch {
      setError('Could not reach the server — the reset was not applied.')
    } finally {
      setSaving(false)
    }
  }

  const checkedSet = editing ? selected : new Set(effectiveCapabilities)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {hasOverride && <Badge tone="warning">Overridden</Badge>}
        </div>
        <div className="flex items-center gap-2">
          {canEdit && !editing && (
            <>
              <Button size="sm" onClick={() => setEditing(true)}>
                Edit capabilities
              </Button>
              {hasOverride && (
                <Button size="sm" variant="secondary" onClick={handleReset} disabled={saving}>
                  Reset to default
                </Button>
              )}
            </>
          )}
          {editing && (
            <>
              <Button size="sm" onClick={handleSave} loading={saving}>
                Save
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEditing(false)
                  setSelected(new Set(effectiveCapabilities))
                  setError(null)
                }}
                disabled={saving}
              >
                Cancel
              </Button>
            </>
          )}
        </div>
      </div>

      {error && <Alert tone="error" inline>{error}</Alert>}

      <fieldset className="space-y-5">
        <legend className="sr-only">Capabilities for {role}</legend>
        {CAPABILITY_MODULE_ORDER.map((moduleKey) => {
          const caps = ALL_CAPABILITIES.filter((cap) => CAPABILITY_INFO[cap].module === moduleKey)
          if (caps.length === 0) return null
          return (
            <div key={moduleKey}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate">
                {CAPABILITY_MODULE_LABELS[moduleKey]}
              </h3>
              <ul className="divide-y divide-mist rounded-xl border border-mist">
                {caps.map((cap) => {
                  const info = CAPABILITY_INFO[cap]
                  const granted = checkedSet.has(cap)
                  const lockedOverrideCapability = editing && cap === 'admin.roleOverrides.manage'
                  return (
                    <li key={cap} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <label htmlFor={editing ? `cap-${role}-${cap}` : undefined} className="text-sm text-ink">
                          {info.label}
                        </label>
                        <p className="text-xs text-slate">{info.description}</p>
                      </div>
                      {editing ? (
                        <input
                          id={`cap-${role}-${cap}`}
                          type="checkbox"
                          checked={selected.has(cap)}
                          onChange={() => toggle(cap)}
                          disabled={lockedOverrideCapability}
                          className="h-5 w-5 shrink-0"
                        />
                      ) : (
                        <span className="shrink-0">
                          <GrantedMark granted={granted} />
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </fieldset>
    </div>
  )
}
