import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import LeaveRequestForm from '@/components/leave/LeaveRequestForm'
import type { LeaveRequest } from '@/lib/types/leave-request'
import EmptyState from '@/components/ui/EmptyState'
import { CalendarDays } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

// Rows are built field-by-field from the raw doc (never spread) so a
// Firestore Timestamp can never leak into this page's render — same
// discipline as customers/[id]/page.tsx's PurchaseRow.
interface MyLeaveRow {
  id: string
  type: string
  startDate: string
  endDate: string
  reason: string | null
  status: string
  reviewNote: string | null
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-warning/10 text-warning',
  approved: 'bg-success/10 text-success',
  rejected: 'bg-danger/10 text-danger',
}

export default async function MyLeavePage() {
  let user
  try {
    user = await requireCapability('hr.leave.request')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const snap = await getAdminFirestore()
    .collection('leaveRequests')
    .where('staffId', '==', user.uid)
    .orderBy('createdAt', 'desc')
    .get()

  const requests: MyLeaveRow[] = snap.docs.map((d) => {
    const data = d.data() as LeaveRequest
    return {
      id: d.id,
      type: data.type,
      startDate: data.startDate.toDate().toISOString().slice(0, 10),
      endDate: data.endDate.toDate().toISOString().slice(0, 10),
      reason: data.reason,
      status: data.status,
      reviewNote: data.reviewNote,
    }
  })

  return (
    <div className="mt-6 space-y-8">
      <h1 className="font-display text-2xl font-semibold text-ink">My Leave</h1>

      <LeaveRequestForm />

      <div className="space-y-3">
        <h2 className="text-lg font-medium text-ink">My requests</h2>
        {requests.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No leave requests yet"
            description="Submit a request above and it will show up here."
          />
        ) : (
          <>
          <div className="space-y-3 md:hidden">
            {requests.map((row) => (
              <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{row.type}</p>
                    <p className="truncate text-xs text-slate">{row.startDate} – {row.endDate}</p>
                  </div>
                  <span className={`inline-block shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[row.status] ?? 'bg-slate/10 text-slate'}`}>
                    {row.status}
                  </span>
                </div>
                <p className="text-xs text-slate">Reason: <span className="text-ink">{row.reason ?? '—'}</span></p>
                <p className="border-t border-mist pt-2 text-xs text-slate">Review note: <span className="text-ink">{row.reviewNote ?? '—'}</span></p>
              </div>
            ))}
          </div>
          <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
            <DataTable>
              <DataTableHead>
                <DataTableHeadCell>Type</DataTableHeadCell>
                <DataTableHeadCell>Start</DataTableHeadCell>
                <DataTableHeadCell>End</DataTableHeadCell>
                <DataTableHeadCell>Reason</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                <DataTableHeadCell>Review note</DataTableHeadCell>
              </DataTableHead>
              <DataTableBody>
                {requests.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell>{row.type}</DataTableCell>
                    <DataTableCell>{row.startDate}</DataTableCell>
                    <DataTableCell>{row.endDate}</DataTableCell>
                    <DataTableCell>{row.reason ?? '—'}</DataTableCell>
                    <DataTableCell>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[row.status] ?? 'bg-slate/10 text-slate'}`}>
                        {row.status}
                      </span>
                    </DataTableCell>
                    <DataTableCell>{row.reviewNote ?? '—'}</DataTableCell>
                  </DataTableRow>
                ))}
              </DataTableBody>
            </DataTable>
          </div>
          </>
        )}
      </div>
    </div>
  )
}
