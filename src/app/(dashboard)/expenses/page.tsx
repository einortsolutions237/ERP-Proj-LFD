import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { queryExpenses } from '@/lib/expenses/store'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { formatCurrency } from '@/lib/format'
import { toCsv } from '@/lib/csv'
import DownloadCsvButton from '@/components/reports/DownloadCsvButton'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { Receipt } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function ExpensesPage() {
  let user
  try {
    user = await requireCapability('accounting.expense.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const expenses = await queryExpenses(user)

  const db = getAdminFirestore()
  const branchesSnap = await db.collection('branches').get()
  const branchNameById = new Map(branchesSnap.docs.map((d) => [d.id, d.data().name as string]))

  const recorderUids = Array.from(new Set(expenses.map((e) => e.recordedBy)))
  const staffDocs = await Promise.all(recorderUids.map((uid) => db.collection('staff').doc(uid).get()))
  const emailByUid = new Map(staffDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!.email as string]))

  // CSV shape: one row per expense, matching the on-screen table exactly,
  // except the Receipts column — file links don't serialize meaningfully
  // into a CSV cell, so they're deliberately omitted here.
  const csv = toCsv(
    ['Date', 'Category', 'Description', 'Branch', 'Recorded by', 'Amount'],
    expenses.map((expense) => [
      expense.date.toDate().toISOString().slice(0, 10),
      expense.category,
      expense.description,
      branchNameById.get(expense.branchId) ?? expense.branchId,
      emailByUid.get(expense.recordedBy) ?? expense.recordedBy,
      expense.amount.toFixed(2),
    ])
  )

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Expenses"
        actions={
          hasEffectiveCapability(user, 'accounting.expense.create') ? (
            <Link
              href="/expenses/new"
              className="inline-flex min-h-11 items-center rounded-lg bg-marine px-3 text-paper transition-opacity duration-200"
            >
              Record expense
            </Link>
          ) : undefined
        }
      />
      {expenses.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses recorded yet"
          description="Record an expense above and it will show up here."
        />
      ) : (
        <>
          <DownloadCsvButton filename="expenses.csv" csv={csv} />
          <div className="space-y-3 md:hidden">
            {expenses.map((expense) => (
              <div key={expense.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink" title={expense.description}>
                      {expense.description}
                    </p>
                    <p className="truncate text-xs text-slate">
                      {expense.date.toDate().toISOString().slice(0, 10)} · {expense.category}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-sm text-ink">{formatCurrency(expense.amount)}</p>
                </div>
                <p className="text-xs text-slate">
                  {branchNameById.get(expense.branchId) ?? expense.branchId} · {emailByUid.get(expense.recordedBy) ?? expense.recordedBy}
                </p>
                {expense.attachments.length > 0 ? (
                  <ul className="space-y-0.5 border-t border-mist pt-2">
                    {expense.attachments.map((a) => (
                      <li key={a.id} className="text-xs">
                        <a
                          href={`/api/attachments/${a.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center text-marine underline"
                        >
                          {a.fileName}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
          <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
          <DataTable>
            <DataTableHead>
              <DataTableHeadCell>Date</DataTableHeadCell>
              <DataTableHeadCell>Category</DataTableHeadCell>
              <DataTableHeadCell>Description</DataTableHeadCell>
              <DataTableHeadCell>Branch</DataTableHeadCell>
              <DataTableHeadCell>Recorded by</DataTableHeadCell>
              <DataTableHeadCell align="right">Amount</DataTableHeadCell>
              <DataTableHeadCell>Receipts</DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {expenses.map((expense) => (
                <DataTableRow key={expense.id}>
                  <DataTableCell>{expense.date.toDate().toISOString().slice(0, 10)}</DataTableCell>
                  <DataTableCell>{expense.category}</DataTableCell>
                  <DataTableCell>{expense.description}</DataTableCell>
                  <DataTableCell>{branchNameById.get(expense.branchId) ?? expense.branchId}</DataTableCell>
                  <DataTableCell>{emailByUid.get(expense.recordedBy) ?? expense.recordedBy}</DataTableCell>
                  <DataTableCell align="right" className="font-mono">{formatCurrency(expense.amount)}</DataTableCell>
                  <DataTableCell>
                    {expense.attachments.length > 0 ? (
                      <ul className="space-y-0.5">
                        {expense.attachments.map((a) => (
                          <li key={a.id} className="text-xs">
                            <a
                              href={`/api/attachments/${a.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-marine underline"
                            >
                              {a.fileName}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-slate">—</span>
                    )}
                  </DataTableCell>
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
