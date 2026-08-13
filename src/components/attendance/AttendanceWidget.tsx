'use client'
import { useEffect, useState } from 'react'
import Alert from '@/components/ui/Alert'

interface AttendanceMe {
  status: 'checked_in' | 'checked_out'
  checkInAt: string
  checkOutAt: string | null
}

function formatTime(value: string | null | undefined): string {
  if (!value) return '—'
  return new Date(value).toLocaleTimeString()
}

export default function AttendanceWidget() {
  const [record, setRecord] = useState<AttendanceMe | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function fetchMe() {
    const res = await fetch('/api/attendance/me')
    const body = await res.json()
    setRecord(body)
  }

  useEffect(() => {
    // Wrapped in an inner async function so the initial load's setState
    // resolves after the await rather than being a synchronous setState in
    // the effect body — same fire-and-forget behavior as before.
    async function loadInitial() {
      await fetchMe()
    }
    loadInitial()
  }, [])

  async function handleCheckIn() {
    setSubmitting(true)
    setError(null)
    const res = await fetch('/api/attendance/checkin', { method: 'POST' })
    const body = await res.json()
    if (!res.ok) {
      setError(body.error ?? 'Check-in failed')
      setSubmitting(false)
      return
    }
    await fetchMe()
    setSubmitting(false)
  }

  async function handleCheckOut() {
    setSubmitting(true)
    setError(null)
    const res = await fetch('/api/attendance/checkout', { method: 'POST' })
    const body = await res.json()
    if (!res.ok) {
      setError(body.error ?? 'Check-out failed')
      setSubmitting(false)
      return
    }
    await fetchMe()
    setSubmitting(false)
  }

  // Still loading — a small skeleton instead of rendering nothing, so the
  // widget doesn't read as broken on a slow connection.
  if (record === undefined) {
    return (
      <div className="animate-pulse space-y-2" aria-busy="true" aria-label="Loading attendance status">
        <div className="h-4 w-32 rounded bg-mist" />
        <div className="h-9 w-24 rounded-lg bg-mist" />
      </div>
    )
  }

  if (record === null) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleCheckIn}
          disabled={submitting}
          className="min-h-11 rounded-lg bg-marine px-3 py-2 text-sm text-paper transition-colors duration-200 hover:bg-marine/90 disabled:opacity-50"
        >
          Check In
        </button>
        {error && <Alert tone="error" inline>{error}</Alert>}
      </div>
    )
  }

  if (record.status === 'checked_in') {
    return (
      <div className="space-y-2">
        <p className="text-sm text-slate">Checked in at {formatTime(record.checkInAt)}</p>
        <button
          type="button"
          onClick={handleCheckOut}
          disabled={submitting}
          className="min-h-11 rounded-lg bg-marine px-3 py-2 text-sm text-paper transition-colors duration-200 hover:bg-marine/90 disabled:opacity-50"
        >
          Check Out
        </button>
        {error && <Alert tone="error" inline>{error}</Alert>}
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <p className="text-sm text-slate">Done for today.</p>
      <p className="text-sm text-slate">
        Checked in at {formatTime(record.checkInAt)} &middot; Checked out at {formatTime(record.checkOutAt)}
      </p>
    </div>
  )
}
