import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { buildInventoryReport } from '@/lib/reports/inventory'
import { formatCurrency } from '@/lib/format'
import { toCsv } from '@/lib/csv'
import DownloadCsvButton from '@/components/reports/DownloadCsvButton'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import CategoryBarChart from '@/components/reports/CategoryBarChart'
import EmptyState from '@/components/ui/EmptyState'
import { PackageSearch } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function InventoryReportPage() {
  let user
  try {
    user = await requireCapability('reports.inventory.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const report = await buildInventoryReport(user)

  // CSV shape: one row per stock row (product x branch), matching the
  // on-screen table exactly — the report's most granular, unambiguous table.
  const csv = toCsv(
    ['Product', 'Branch', 'Quantity', 'Reorder threshold', 'Low stock', 'Value'],
    report.rows.map((row) => [
      row.productName,
      row.branchName,
      row.quantity,
      row.reorderThreshold,
      row.lowStock ? 'yes' : 'no',
      row.value.toFixed(2),
    ])
  )

  return (
    <div className="mt-6 space-y-8">
      <PageHeader title="Inventory report" />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <Card padding="compact" className="bg-surface">
          <div className="text-xs text-slate">Total value</div>
          <div className="font-mono text-lg font-semibold text-ink">{formatCurrency(report.totalValue)}</div>
        </Card>
      </div>

      {report.byBranch.length > 1 && (
        <Card className="bg-surface">
          <h2 className="text-lg font-medium text-ink mb-2">Stock value by branch</h2>
          <CategoryBarChart
            data={[...report.byBranch]
              .sort((a, b) => b.totalValue - a.totalValue)
              .map((row) => ({ label: row.branchName, value: row.totalValue }))}
            color="#1d4ed8"
            valueLabel="Value"
            ariaLabel="Bar chart: stock value by branch"
          />
        </Card>
      )}

      <DownloadCsvButton filename="inventory-report.csv" csv={csv} />

      <section>
        <h2 className="text-lg font-medium text-ink mb-2">By branch</h2>
        {report.byBranch.length === 0 ? (
          <EmptyState icon={PackageSearch} title="No stock recorded" description="Stock levels will appear here once recorded." />
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {report.byBranch.map((row) => (
                <div key={row.branchId} className="flex items-center justify-between gap-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
                  <span className="text-sm text-ink">{row.branchName}</span>
                  <span className="font-mono text-sm text-ink">{formatCurrency(row.totalValue)}</span>
                </div>
              ))}
            </div>
            <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
              <DataTable>
                <DataTableHead>
                  <DataTableHeadCell>Branch</DataTableHeadCell>
                  <DataTableHeadCell align="right">Total value</DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {report.byBranch.map((row) => (
                    <DataTableRow key={row.branchId}>
                      <DataTableCell>{row.branchName}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{formatCurrency(row.totalValue)}</DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </div>
          </>
        )}
      </section>

      <section>
        <h2 className="text-lg font-medium text-ink mb-2">Stock levels</h2>
        {report.rows.length === 0 ? (
          <EmptyState icon={PackageSearch} title="No stock recorded" description="Stock levels will appear here once recorded." />
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {report.rows.map((row) => (
                <div
                  key={`${row.productId}:${row.branchId}`}
                  className={`space-y-2 rounded-2xl border border-mist p-3 shadow-[var(--shadow-card)] ${row.lowStock ? 'bg-danger/5' : 'bg-surface'}`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink" title={row.productName}>{row.productName}</p>
                    <p className="text-xs text-slate">{row.branchName}</p>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate">Quantity</span>
                    <span className={`font-mono ${row.lowStock ? 'text-danger' : 'text-ink'}`}>{row.quantity}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate">Reorder threshold</span>
                    <span className="font-mono text-ink">{row.reorderThreshold}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate">Value</span>
                    <span className="font-mono text-ink">{formatCurrency(row.value)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
              <DataTable>
                <DataTableHead>
                  <DataTableHeadCell>Product</DataTableHeadCell>
                  <DataTableHeadCell>Branch</DataTableHeadCell>
                  <DataTableHeadCell align="right">Quantity</DataTableHeadCell>
                  <DataTableHeadCell align="right">Reorder threshold</DataTableHeadCell>
                  <DataTableHeadCell align="right">Value</DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {report.rows.map((row) => (
                    <DataTableRow
                      key={`${row.productId}:${row.branchId}`}
                      className={row.lowStock ? 'bg-danger/5' : ''}
                    >
                      <DataTableCell>{row.productName}</DataTableCell>
                      <DataTableCell>{row.branchName}</DataTableCell>
                      <DataTableCell align="right" className={`font-mono ${row.lowStock ? 'text-danger' : ''}`}>
                        {row.quantity}
                      </DataTableCell>
                      <DataTableCell align="right" className="font-mono">{row.reorderThreshold}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{formatCurrency(row.value)}</DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
