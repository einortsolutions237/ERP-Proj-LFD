import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getPendingLabOrders } from '@/lib/clinical/getPendingLabOrders'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'

export default async function PendingLabOrdersPage() {
  let user
  try {
    user = await requireCapability('clinical.lab.results.enter')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const orders = await getPendingLabOrders(user)

  return (
    <div className="mx-auto mt-12 max-w-4xl space-y-6">
      <h1 className="font-display text-xl font-semibold text-ink">Pending Lab Orders</h1>
      {orders.length === 0 ? (
        <p className="text-sm text-slate">No pending lab orders.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
          <DataTable>
            <DataTableHead>
              <DataTableHeadCell>Patient</DataTableHeadCell>
              <DataTableHeadCell>Test</DataTableHeadCell>
              <DataTableHeadCell>Ordering doctor</DataTableHeadCell>
              <DataTableHeadCell>Ordered</DataTableHeadCell>
              <DataTableHeadCell>
                <span className="sr-only">Actions</span>
              </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {orders.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableCell className="max-w-[12rem] truncate" title={row.customerName}>
                    {row.customerName}
                  </DataTableCell>
                  <DataTableCell className="max-w-[12rem] truncate" title={row.testName}>
                    {row.testName}
                  </DataTableCell>
                  <DataTableCell className="max-w-[10rem] truncate" title={row.doctorName}>
                    {row.doctorName}
                  </DataTableCell>
                  <DataTableCell>{new Date(row.orderedAt).toLocaleString()}</DataTableCell>
                  <DataTableCell>
                    <Link
                      href={`/customers/${row.customerId}`}
                      className="inline-flex min-h-11 items-center text-marine underline-offset-2 transition-colors duration-200 hover:underline"
                    >
                      Open patient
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
