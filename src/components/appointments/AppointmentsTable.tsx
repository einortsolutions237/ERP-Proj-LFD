'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { CalendarClock } from 'lucide-react'
import { useRouter } from 'next/navigation'
import type { AppointmentRow } from '@/lib/clinical/getAppointments'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

export interface AppointmentsTableProps {
  appointments: AppointmentRow[]
}

// Background tint stays per-status for at-a-glance scanning; the label text
// itself is text-ink (never text-success/text-warning directly), since those
// two tokens fail WCAG AA (~3.3:1/~3.2:1) at this badge size — matches the
// same status badge on the customer detail page.
const STATUS_BG: Record<string, string> = {
  scheduled: 'bg-info/10',
  completed: 'bg-success/10',
  cancelled: 'bg-danger/10',
  no_show: 'bg-slate/10',
}
const STATUS_DOT: Record<string, string> = {
  scheduled: 'bg-info',
  completed: 'bg-success',
  cancelled: 'bg-danger',
  no_show: 'bg-slate',
}

export default function AppointmentsTable({ appointments }: AppointmentsTableProps) {
  const router = useRouter()
  const [cancelingId, setCancelingId] = useState<string | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submittingId, setSubmittingId] = useState<string | null>(null)
  const [submittingAction, setSubmittingAction] = useState<'completed' | 'cancelled' | 'no_show' | null>(null)

  async function updateStatus(id: string, status: 'completed' | 'cancelled' | 'no_show', cancellationReason?: string) {
    setError(null)
    setSubmittingId(id)
    setSubmittingAction(status)
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          status === 'cancelled' ? { status, cancellationReason: cancellationReason || null } : { status }
        ),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not update — check your connection and try again.')
        setSubmittingId(null)
        setSubmittingAction(null)
        return
      }
      setCancelingId(null)
      setCancelReason('')
      router.refresh()
    } catch {
      setError('Could not update — check your connection and try again.')
      setSubmittingId(null)
      setSubmittingAction(null)
    }
  }

  if (appointments.length === 0) {
    return <EmptyState icon={CalendarClock} title="No appointments found" />
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="space-y-3 md:hidden">
        {appointments.map((row) => (
          <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={row.customerName}>
                  {row.customerName}
                </p>
                <p className="truncate text-xs text-slate">{new Date(row.scheduledAt).toLocaleString()}</p>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-ink ${STATUS_BG[row.status] ?? 'bg-slate/10'}`}>
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[row.status] ?? 'bg-slate'}`} />
                {row.status}
              </span>
            </div>
            <p className="text-xs text-slate">
              Doctor: <span className="text-ink">{row.doctorName}</span>
            </p>
            <p className="text-xs text-slate">
              Duration: <span className="text-ink">{row.durationMinutes} min</span>
            </p>
            {row.status === 'scheduled' && (
              <div className="flex flex-wrap items-center gap-2 border-t border-mist pt-2">
                <Button
                  variant="secondary"
                  disabled={submittingId === row.id}
                  onClick={() => updateStatus(row.id, 'completed')}
                  size="touch"
                  className="rounded-lg px-3 text-xs"
                >
                  {submittingId === row.id && submittingAction === 'completed' ? 'Completing…' : 'Complete'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={submittingId === row.id}
                  onClick={() => updateStatus(row.id, 'no_show')}
                  size="touch"
                  className="rounded-lg px-3 text-xs"
                >
                  {submittingId === row.id && submittingAction === 'no_show' ? 'Marking…' : 'No-show'}
                </Button>
                {cancelingId === row.id ? (
                  <div className="flex items-center gap-2">
                    <label htmlFor={`cancel-reason-card-${row.id}`} className="sr-only">
                      Cancellation reason
                    </label>
                    <input
                      id={`cancel-reason-card-${row.id}`}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason (optional)"
                      className="min-h-11 rounded-lg border border-mist bg-paper px-2 py-1 text-xs text-ink placeholder:text-slate focus:border-marine"
                    />
                    <Button
                      variant="ghost"
                      disabled={submittingId === row.id}
                      onClick={() => updateStatus(row.id, 'cancelled', cancelReason)}
                      size="touch"
                      className="rounded-lg border border-danger px-3 text-xs text-danger hover:bg-danger/10"
                    >
                      {submittingId === row.id && submittingAction === 'cancelled' ? 'Cancelling…' : 'Confirm cancel'}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="touch"
                    onClick={() => setCancelingId(row.id)}
                    className="rounded-lg border border-danger px-3 text-xs text-danger hover:bg-danger/10"
                  >
                    Cancel
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>Date/Time</DataTableHeadCell>
                <DataTableHeadCell>Customer</DataTableHeadCell>
                <DataTableHeadCell>Doctor</DataTableHeadCell>
                <DataTableHeadCell>Duration</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {appointments.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableCell>{new Date(row.scheduledAt).toLocaleString()}</DataTableCell>
                  <DataTableCell className="max-w-[12rem] truncate" title={row.customerName}>
                    {row.customerName}
                  </DataTableCell>
                  <DataTableCell className="max-w-[10rem] truncate" title={row.doctorName}>
                    {row.doctorName}
                  </DataTableCell>
                  <DataTableCell>{row.durationMinutes} min</DataTableCell>
                  <DataTableCell>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-ink ${STATUS_BG[row.status] ?? 'bg-slate/10'}`}>
                      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[row.status] ?? 'bg-slate'}`} />
                      {row.status}
                    </span>
                  </DataTableCell>
                  <DataTableCell align="right">
                    {row.status === 'scheduled' && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          disabled={submittingId === row.id}
                          onClick={() => updateStatus(row.id, 'completed')}
                          size="touch"
                          className="rounded-lg px-3 text-xs"
                        >
                          {submittingId === row.id && submittingAction === 'completed' ? 'Completing…' : 'Complete'}
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={submittingId === row.id}
                          onClick={() => updateStatus(row.id, 'no_show')}
                          size="touch"
                          className="rounded-lg px-3 text-xs"
                        >
                          {submittingId === row.id && submittingAction === 'no_show' ? 'Marking…' : 'No-show'}
                        </Button>
                        {cancelingId === row.id ? (
                          <div className="flex items-center gap-2">
                            <label htmlFor={`cancel-reason-${row.id}`} className="sr-only">
                              Cancellation reason
                            </label>
                            <input
                              id={`cancel-reason-${row.id}`}
                              value={cancelReason}
                              onChange={(e) => setCancelReason(e.target.value)}
                              placeholder="Reason (optional)"
                              className="min-h-11 rounded-lg border border-mist bg-paper px-2 py-1 text-xs text-ink placeholder:text-slate focus:border-marine"
                            />
                            <Button
                              variant="ghost"
                              disabled={submittingId === row.id}
                              onClick={() => updateStatus(row.id, 'cancelled', cancelReason)}
                              size="touch"
                              className="rounded-lg border border-danger px-3 text-xs text-danger hover:bg-danger/10"
                            >
                              {submittingId === row.id && submittingAction === 'cancelled' ? 'Cancelling…' : 'Confirm cancel'}
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="touch"
                            onClick={() => setCancelingId(row.id)}
                            className="rounded-lg border border-danger px-3 text-xs text-danger hover:bg-danger/10"
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    )}
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
