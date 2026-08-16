import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireAnyCapability, AuthError } from '@/lib/auth/server-guard'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { getAdminFirestore } from '@/lib/firebase/admin'
import type { SeminarFormat } from '@/lib/types/seminar'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { GraduationCap } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

interface SeminarRow {
  id: string
  title: string
  scheduledAt: string
  format: SeminarFormat
  branchName: string | null
}

export default async function SeminarsPage() {
  let user
  try {
    user = await requireAnyCapability(['seminars.manage', 'seminars.attendance.record', 'seminars.attendance.view'])
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const snap = await db.collection('seminars').orderBy('scheduledAt', 'desc').get()
  const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }))
  const uniqueBranchIds = Array.from(new Set(docs.map((d) => d.data.branchId as string | null).filter((v): v is string => !!v)))
  const branchDocs = await Promise.all(uniqueBranchIds.map((id) => db.collection('branches').doc(id).get()))
  const branchNames: Record<string, string> = {}
  uniqueBranchIds.forEach((id, i) => {
    branchNames[id] = (branchDocs[i].data()?.name as string | undefined) ?? id
  })

  const seminars: SeminarRow[] = docs.map(({ id, data }) => ({
    id,
    title: data.title as string,
    scheduledAt: (data.scheduledAt as FirebaseFirestore.Timestamp).toDate().toISOString(),
    format: data.format as SeminarFormat,
    branchName: data.branchId ? branchNames[data.branchId as string] ?? (data.branchId as string) : null,
  }))

  const canManage = hasEffectiveCapability(user, 'seminars.manage')

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Seminars"
        actions={
          canManage ? (
            <Link
              href="/seminars/new"
              className="inline-flex min-h-11 items-center rounded-lg bg-marine px-3 text-paper transition-opacity duration-200"
            >
              New seminar
            </Link>
          ) : undefined
        }
      />

      {seminars.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No seminars yet"
          description={canManage ? 'Create one to get started.' : 'Scheduled seminars will appear here.'}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
          <DataTable>
            <DataTableHead>
              <DataTableHeadCell>Date/Time</DataTableHeadCell>
              <DataTableHeadCell>Title</DataTableHeadCell>
              <DataTableHeadCell>Format</DataTableHeadCell>
              <DataTableHeadCell>Branch</DataTableHeadCell>
              <DataTableHeadCell />
            </DataTableHead>
            <DataTableBody>
              {seminars.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableCell>{new Date(row.scheduledAt).toLocaleString()}</DataTableCell>
                  <DataTableCell>{row.title}</DataTableCell>
                  <DataTableCell>{row.format}</DataTableCell>
                  <DataTableCell>{row.branchName ?? '—'}</DataTableCell>
                  <DataTableCell>
                    <Link href={`/seminars/${row.id}`} className="text-marine underline-offset-2 hover:underline">
                      View
                    </Link>
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        </div>
      )}
    </div>
  )
}
