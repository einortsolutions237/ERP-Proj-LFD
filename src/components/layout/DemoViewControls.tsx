'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye } from 'lucide-react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'
import { ASSIGNABLE_ROLES, type RoleId } from '@/lib/auth/permissions'

const DEMO_TARGET_ROLES: RoleId[] = ASSIGNABLE_ROLES.super_admin

// Display-only — same humanizeRole every other role-displaying component
// in this codebase defines locally (NavShell.tsx, StaffForm.tsx,
// StaffTable.tsx, RoleReassignmentTable.tsx, ConversationList.tsx,
// ThreadView.tsx). Never used for any access decision.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export function DemoViewDropdown() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function startDemoView(targetRole: string) {
    if (!targetRole) return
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

export function DemoViewBanner({ role }: { role: RoleId }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function exitDemoView() {
    setLoading(true)
    setError(null)
    const res = await fetch('/api/auth/demo-view/exit', { method: 'POST' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Failed to exit demo view')
      setLoading(false)
      router.refresh()
      return
    }
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-warning bg-warning/10 px-4 md:px-6 py-2 text-sm text-warning print:hidden"
    >
      <span className="font-medium">Viewing as {humanizeRole(role)} — demo view</span>
      <div className="flex items-center gap-3">
        {error && (
          <Alert tone="error" inline size="xs">
            {error}
          </Alert>
        )}
        <Button variant="secondary" loading={loading} onClick={exitDemoView}>
          Exit demo view
        </Button>
      </div>
    </div>
  )
}
