import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { buildTreatmentIncomeReport, ReportValidationError } from '@/lib/reports/treatmentIncome'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { formatCurrency } from '@/lib/format'
import { toCsv } from '@/lib/csv'
import DownloadCsvButton from '@/components/reports/DownloadCsvButton'
import Alert from '@/components/ui/Alert'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function TreatmentIncomeReportPage({
  searchParams,
}: {
  searchParams: Promise<{ startDate?: string; endDate?: string; branchId?: string }>
}) {
  const { startDate: startParam, endDate: endParam, branchId: branchIdParam } = await searchParams

  try {
    await requireCapability('reports.treatmentIncome.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const branchesSnap = await getAdminFirestore().collection('branches').get()
  const branches = branchesSnap.docs
    .map((d) => ({ id: d.id, name: d.data().name as string }))
    .sort((a, b) => a.name.localeCompare(b.name))

  let report: Awaited<ReturnType<typeof buildTreatmentIncomeReport>> | null = null
  let rangeError: string | null = null
  try {
    report = await buildTreatmentIncomeReport(startParam ?? null, endParam ?? null, branchIdParam ?? null)
  } catch (err) {
    if (err instanceof ReportValidationError) {
      rangeError = err.message
    } else {
      throw err
    }
  }

  const startValue = report ? report.range.start.slice(0, 10) : startParam ?? ''
  const endValue = report ? report.range.end.slice(0, 10) : endParam ?? ''

  const csv = report
    ? toCsv(
        ['Date', 'Patient', 'Amount', 'Method'],
        report.payments.map((p) => [new Date(p.createdAt).toLocaleString(), p.customerName, p.amount.toFixed(2), p.method])
      )
    : ''

  return (
    <div className="mt-6 space-y-8">
      <PageHeader
        title="Treatment income"
        filters={
          <form method="GET" className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="treatment-income-start-date" className="block text-sm font-medium text-ink">
                Start date
              </label>
              <input
                id="treatment-income-start-date"
                type="date"
                name="startDate"
                defaultValue={startValue}
                className="rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              />
            </div>
            <div>
              <label htmlFor="treatment-income-end-date" className="block text-sm font-medium text-ink">
                End date
              </label>
              <input
                id="treatment-income-end-date"
                type="date"
                name="endDate"
                defaultValue={endValue}
                className="rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              />
            </div>
            <div>
              <label htmlFor="treatment-income-branch" className="block text-sm font-medium text-ink">
                Branch
              </label>
              <select
                id="treatment-income-branch"
                name="branchId"
                defaultValue={branchIdParam ?? ''}
                className="min-h-11 rounded-lg border border-mist bg-paper px-3 py-2 text-sm text-ink focus:border-marine"
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">View</Button>
          </form>
        }
      />

      {rangeError && (
        <Alert tone="error" inline>
          {rangeError}
        </Alert>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Card padding="compact" className="bg-surface">
              <div className="text-xs text-slate">Total income</div>
              <div className="font-mono text-lg font-semibold text-ink">{formatCurrency(report.totalIncome)}</div>
            </Card>
            <Card padding="compact" className="bg-surface">
              <div className="text-xs text-slate">Payments</div>
              <div className="font-mono text-lg font-semibold text-ink">{report.paymentCount}</div>
            </Card>
          </div>

          <DownloadCsvButton filename="treatment-income-report.csv" csv={csv} />

          <section>
            <h2 className="text-lg font-medium text-ink mb-2">By branch</h2>
            {report.byBranch.length === 0 ? (
              <p className="text-sm text-slate">No treatment payments in this range.</p>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {report.byBranch.map((row) => (
                    <div key={row.branchId} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                      <p className="text-sm font-medium text-ink">{row.branchName}</p>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate">Amount</span>
                        <span className="font-mono text-ink">{formatCurrency(row.amount)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate">Count</span>
                        <span className="font-mono text-ink">{row.count}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
                  <DataTable>
                    <DataTableHead>
                      <DataTableHeadCell>Branch</DataTableHeadCell>
                      <DataTableHeadCell align="right">Amount</DataTableHeadCell>
                      <DataTableHeadCell align="right">Count</DataTableHeadCell>
                    </DataTableHead>
                    <DataTableBody>
                      {report.byBranch.map((row) => (
                        <DataTableRow key={row.branchId}>
                          <DataTableCell>{row.branchName}</DataTableCell>
                          <DataTableCell align="right" className="font-mono">
                            {formatCurrency(row.amount)}
                          </DataTableCell>
                          <DataTableCell align="right" className="font-mono">
                            {row.count}
                          </DataTableCell>
                        </DataTableRow>
                      ))}
                    </DataTableBody>
                  </DataTable>
                </div>
              </>
            )}
          </section>

          <section>
            <h2 className="text-lg font-medium text-ink mb-2">Payments</h2>
            {report.payments.length === 0 ? (
              <p className="text-sm text-slate">No treatment payments in this range.</p>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {report.payments.map((row) => (
                    <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink" title={row.customerName}>
                          {row.customerName}
                        </p>
                        <p className="text-xs text-slate">{new Date(row.createdAt).toLocaleString()}</p>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate">Amount</span>
                        <span className="font-mono text-ink">{formatCurrency(row.amount)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate">Method</span>
                        <span className="text-ink">{row.method}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
                  <DataTable>
                    <DataTableHead>
                      <DataTableHeadCell>Date</DataTableHeadCell>
                      <DataTableHeadCell>Patient</DataTableHeadCell>
                      <DataTableHeadCell align="right">Amount</DataTableHeadCell>
                      <DataTableHeadCell>Method</DataTableHeadCell>
                    </DataTableHead>
                    <DataTableBody>
                      {report.payments.map((row) => (
                        <DataTableRow key={row.id}>
                          <DataTableCell>{new Date(row.createdAt).toLocaleString()}</DataTableCell>
                          <DataTableCell>{row.customerName}</DataTableCell>
                          <DataTableCell align="right" className="font-mono">
                            {formatCurrency(row.amount)}
                          </DataTableCell>
                          <DataTableCell>{row.method}</DataTableCell>
                        </DataTableRow>
                      ))}
                    </DataTableBody>
                  </DataTable>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
