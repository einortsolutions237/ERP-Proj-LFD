import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { queryPayrollRecords } from '@/lib/payroll/store'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { formatCurrency } from '@/lib/format'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { Wallet } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function PayrollPage() {
  let user
  try {
    user = await requireCapability('payroll.record.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const records = await queryPayrollRecords(user)

  const db = getAdminFirestore()
  const branchesSnap = await db.collection('branches').get()
  const branchNameById = new Map(branchesSnap.docs.map((d) => [d.id, d.data().name as string]))

  const staffUids = Array.from(new Set([...records.map((r) => r.staffId), ...records.map((r) => r.recordedBy)]))
  const staffDocs = await Promise.all(staffUids.map((uid) => db.collection('staff').doc(uid).get()))
  const staffNameByUid = new Map(staffDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!.name as string]))

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Payroll"
        actions={
          hasEffectiveCapability(user, 'payroll.record.create') ? (
            <Link
              href="/payroll/new"
              className="inline-flex min-h-11 items-center rounded-lg bg-marine px-3 text-paper transition-opacity duration-200"
            >
              Record payroll
            </Link>
          ) : undefined
        }
      />
      {records.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No payroll records yet"
          description="Record payroll above and it will show up here."
        />
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {records.map((record) => (
            <div key={record.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {staffNameByUid.get(record.staffId) ?? record.staffId}
                  </p>
                  <p className="truncate text-xs text-slate">
                    {record.payPeriodStart.toDate().toISOString().slice(0, 10)} – {record.payPeriodEnd.toDate().toISOString().slice(0, 10)}
                  </p>
                </div>
                <p className="shrink-0 font-mono text-sm text-ink">{formatCurrency(record.grossAmount)}</p>
              </div>
              <p className="text-xs text-slate">
                {branchNameById.get(record.branchId) ?? record.branchId} · {staffNameByUid.get(record.recordedBy) ?? record.recordedBy}
              </p>
              {record.notes ? (
                <p className="border-t border-mist pt-2 text-xs text-ink">{record.notes}</p>
              ) : null}
            </div>
          ))}
        </div>
        <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
          <DataTable>
            <DataTableHead>
              <DataTableHeadCell>Staff</DataTableHeadCell>
              <DataTableHeadCell>Pay period</DataTableHeadCell>
              <DataTableHeadCell>Branch</DataTableHeadCell>
              <DataTableHeadCell>Recorded by</DataTableHeadCell>
              <DataTableHeadCell>Notes</DataTableHeadCell>
              <DataTableHeadCell align="right">Gross</DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {records.map((record) => (
                <DataTableRow key={record.id}>
                  <DataTableCell>{staffNameByUid.get(record.staffId) ?? record.staffId}</DataTableCell>
                  <DataTableCell>{record.payPeriodStart.toDate().toISOString().slice(0, 10)} – {record.payPeriodEnd.toDate().toISOString().slice(0, 10)}</DataTableCell>
                  <DataTableCell>{branchNameById.get(record.branchId) ?? record.branchId}</DataTableCell>
                  <DataTableCell>{staffNameByUid.get(record.recordedBy) ?? record.recordedBy}</DataTableCell>
                  <DataTableCell>{record.notes ?? ''}</DataTableCell>
                  <DataTableCell align="right" className="font-mono">{formatCurrency(record.grossAmount)}</DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        </div>
        </>
      )}
    </div>
  )
}
