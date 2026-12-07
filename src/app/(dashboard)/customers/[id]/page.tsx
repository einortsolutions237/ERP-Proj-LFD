import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { requireAnyCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability, isBranchLocked } from '@/lib/auth/permissions'
import { formatCurrency } from '@/lib/format'
import DeleteCustomerButton from '@/components/customers/DeleteCustomerButton'
import { getPatientTreatments } from '@/lib/clinical/getPatientTreatments'
import { getAppointments } from '@/lib/clinical/getAppointments'
import { getLabRecords } from '@/lib/clinical/getLabRecords'
import { getSeminarAttendance } from '@/lib/clinical/getSeminarAttendance'
import ClinicalSection from '@/components/clinical/ClinicalSection'
import LabSection from '@/components/clinical/LabSection'
import PendingDeliveriesSection from '@/components/pos/PendingDeliveriesSection'
import { getPendingDeliveries } from '@/lib/pos/getPendingDeliveries'
import { getPatientIntake } from '@/lib/clinical/getPatientIntake'
import IntakeSection from '@/components/clinical/IntakeSection'
import { getTreatmentPlans } from '@/lib/clinical/getTreatmentPlans'
import TreatmentPlanSection from '@/components/clinical/TreatmentPlanSection'
import Card from '@/components/ui/Card'
import EmptyState from '@/components/ui/EmptyState'
import { Receipt, CalendarClock } from 'lucide-react'
import { DataTable, DataTableHead, DataTableHeadCell, DataTableBody, DataTableRow, DataTableCell } from '@/components/ui/DataTable'
import type { Customer } from '@/lib/types/customer'
import type { Sale } from '@/lib/types/sale'

// Purchase-history rows are built field-by-field from the raw sale doc below
// (never spread) so a Firestore Timestamp can never leak into this page's
// render — and since this page is a Server Component that renders the table
// itself (no client component involved), there's no serialization boundary
// to cross for these values at all.
interface PurchaseRow {
  id: string
  createdAt: string
  itemCount: number
  total: number
  payments: string
}

// Background tint stays per-status for at-a-glance scanning; the label text
// itself is text-ink (never text-success/text-warning directly), since those
// two tokens fail WCAG AA (~3.3:1/~3.2:1) at this badge size — same fix as
// the lab-order/flag badges in LabSection.tsx. A small solid dot carries the
// color meaning without needing the text itself to be legible in that hue.
const APPOINTMENT_STATUS_BG: Record<string, string> = {
  scheduled: 'bg-info/10',
  completed: 'bg-success/10',
  cancelled: 'bg-danger/10',
  no_show: 'bg-slate/10',
}
const APPOINTMENT_STATUS_DOT: Record<string, string> = {
  scheduled: 'bg-info',
  completed: 'bg-success',
  cancelled: 'bg-danger',
  no_show: 'bg-slate',
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  let user
  try {
    // clinical.lab.view added here (Phase 19.2) for the same reason
    // seminars.attendance.view was added in Phase 16: lab_staff can hold
    // every capability it needs and still never reach this page if the
    // top-level guard doesn't independently admit it. clinical.record.createOnBehalf
    // added the same way in Phase 53 — cashier (its default holder) already
    // passes via crm.customer.view today, but a future override could grant
    // it to some other role with none of the capabilities already listed here.
    user = await requireAnyCapability([
      'crm.customer.view',
      'clinical.record.view',
      'clinical.record.createOnBehalf',
      'seminars.attendance.view',
      'clinical.intake.view',
      'clinical.lab.view',
    ])
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const doc = await db.collection('customers').doc(id).get()
  if (!doc.exists) notFound()
  const data = doc.data() as Customer

  // Phase 33 fix: this was unconditionally scoped to user.branchId, the same
  // unconditional-branchId-check bug found and fixed 8 times elsewhere in
  // this project — org-wide roles (super_admin, medical_secretary) were
  // silently missing purchase history outside their own branchId instead of
  // seeing every branch's, contradicting Phase 20's resolved GET /api/sales
  // pattern. A branch-locked role keeps the original indexed, DB-ordered
  // query; an org-wide role queries by customerId alone (Firestore
  // auto-indexes a single equality filter, no new composite index needed)
  // and sorts in memory afterward — same pattern getLabRecords.ts already
  // uses (Phase 19.2) to avoid a new composite index.
  const salesSnap = isBranchLocked(user.role)
    ? await db
        .collection('sales')
        .where('customerId', '==', id)
        .where('branchId', '==', user.branchId)
        .orderBy('createdAt', 'desc')
        .get()
    : await db.collection('sales').where('customerId', '==', id).get()

  const purchases: PurchaseRow[] = salesSnap.docs
    .map((d) => {
      const sale = d.data() as Sale
      return {
        id: d.id,
        createdAt: sale.createdAt?.toDate?.().toISOString() ?? '',
        itemCount: sale.lineItems.length,
        total: sale.total,
        payments: sale.payments.map((p) => p.method).join(' + '),
      }
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))

  const canManage = hasEffectiveCapability(user, 'crm.customer.manage')
  const canViewCommercial = hasEffectiveCapability(user, 'crm.customer.view')
  const canViewClinical = hasEffectiveCapability(user, 'clinical.record.view')
  const canAuthorTreatmentDirectly = hasEffectiveCapability(user, 'clinical.record.create')
  const canRecordTreatmentOnBehalf = hasEffectiveCapability(user, 'clinical.record.createOnBehalf')
  const canCreateTreatment = canAuthorTreatmentDirectly || canRecordTreatmentOnBehalf
  // Only needed for the on-behalf form's doctor-picker — scoped to the
  // actor's own branch when they're branch-locked (cashier), since the
  // doctor dictating to them is physically on-site; org-wide otherwise.
  // Single equality filter on 'role', same no-new-index pattern the
  // appointments page's own doctor list already uses — branch narrowing
  // happens in memory, not a second Firestore filter.
  const treatmentDoctors =
    canCreateTreatment && !canAuthorTreatmentDirectly
      ? (await db.collection('staff').where('role', '==', 'doctor').get()).docs
          .map((d) => ({ id: d.id, name: (d.data().name as string | undefined) ?? d.id, branchId: d.data().branchId as string | null }))
          .filter((d) => !isBranchLocked(user.role) || d.branchId === user.branchId)
          .map(({ id, name }) => ({ id, name }))
      : []
  const canManageAppointments = hasEffectiveCapability(user, 'clinical.appointments.manage')
  const upcomingAppointments = canManageAppointments
    ? await getAppointments({ customerId: id, upcomingOnly: true }, user)
    : []
  const canViewLab = hasEffectiveCapability(user, 'clinical.lab.view')
  const canOrderLab = hasEffectiveCapability(user, 'clinical.lab.order')
  const canEnterLabResults = hasEffectiveCapability(user, 'clinical.lab.results.enter')
  const labOrders = canViewLab ? await getLabRecords(id, user) : []
  const treatments = canViewClinical ? await getPatientTreatments(id, user) : []
  const canViewSeminarAttendance = hasEffectiveCapability(user, 'seminars.attendance.view')
  const seminarAttendance = canViewSeminarAttendance
    ? await getSeminarAttendance({ customerId: id }, user)
    : []
  const canFulfillDeliveries = hasEffectiveCapability(user, 'pos.delivery.fulfill')
  const pendingDeliveries = canFulfillDeliveries
    ? await getPendingDeliveries(id, user)
    : []
  const canViewIntake = hasEffectiveCapability(user, 'clinical.intake.view')
  const canRecordIntake = hasEffectiveCapability(user, 'clinical.intake.record')
  const intake = canViewIntake ? await getPatientIntake(id, user) : { demographics: null, visits: [] }

  // No change needed to the top-level requireAnyCapability([...]) guard above:
  // every role that can hold any of these three new capabilities already
  // passes it today — doctor/medical_secretary/general_manager via
  // clinical.record.view, cashier via crm.customer.view, super_admin via
  // everything. finance_admin (reports.treatmentIncome.view) never needs to
  // reach this per-patient page at all.
  const canViewTreatmentPlans = hasEffectiveCapability(user, 'clinical.treatmentPlan.view')
  const canManageTreatmentPlans = hasEffectiveCapability(user, 'clinical.treatmentPlan.manage')
  const canRecordTreatmentPayment = hasEffectiveCapability(user, 'clinical.treatmentPayment.record')
  const treatmentPlans = canViewTreatmentPlans ? await getTreatmentPlans(id, user) : []

  return (
    <div className="mt-6 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 truncate font-display text-2xl font-semibold text-ink" title={data.name}>
          {data.name}
        </h1>
        {canManage && (
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={`/customers/${id}/edit`}
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-marine transition-colors duration-200 hover:bg-mist"
            >
              Edit
            </Link>
            <DeleteCustomerButton customerId={id} customerName={data.name} />
          </div>
        )}
      </div>

      <Card className="space-y-1 bg-surface text-sm">
        <div>
          <span className="text-slate">Phone:</span> <span className="text-ink">{data.phone}</span>
        </div>
        <div>
          <span className="text-slate">Email:</span> <span className="text-ink">{data.email ?? '—'}</span>
        </div>
        <div>
          <span className="text-slate">Address:</span> <span className="text-ink">{data.address ?? '—'}</span>
        </div>
        {canViewCommercial && (
          <div>
            <span className="text-slate">Notes:</span> <span className="text-ink">{data.notes ?? '—'}</span>
          </div>
        )}
      </Card>

      {canViewCommercial && (
      <div className="space-y-3 border-t border-mist pt-8">
        <h2 className="text-lg font-medium text-ink">Purchase history</h2>
        {purchases.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No purchases yet"
            description="Sales linked to this customer will appear here."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
            <DataTable>
              <DataTableHead>
                <DataTableHeadCell>Date/Time</DataTableHeadCell>
                <DataTableHeadCell align="right">Items</DataTableHeadCell>
                <DataTableHeadCell align="right">Total</DataTableHeadCell>
                <DataTableHeadCell>Payment</DataTableHeadCell>
                <DataTableHeadCell />
              </DataTableHead>
              <DataTableBody>
                {purchases.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell>{row.createdAt ? new Date(row.createdAt).toLocaleString() : ''}</DataTableCell>
                    <DataTableCell align="right" className="font-mono">{row.itemCount}</DataTableCell>
                    <DataTableCell align="right" className="font-mono">{formatCurrency(row.total)}</DataTableCell>
                    <DataTableCell>{row.payments}</DataTableCell>
                    <DataTableCell>
                      <Link
                        href={`/pos/sales/${row.id}`}
                        className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                      >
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
      )}

      {(canViewClinical || canViewSeminarAttendance) && (
        <div className="border-t border-mist pt-8">
          <ClinicalSection
            customerId={id}
            treatments={treatments}
            canCreate={canCreateTreatment}
            canAuthorDirectly={canAuthorTreatmentDirectly}
            doctors={treatmentDoctors}
            canViewClinical={canViewClinical}
            canOrderLab={canOrderLab}
            seminarAttendance={seminarAttendance}
            canViewSeminarAttendance={canViewSeminarAttendance}
          />
        </div>
      )}

      {canViewTreatmentPlans && (
        <div className="border-t border-mist pt-8">
          <TreatmentPlanSection
            customerId={id}
            plans={treatmentPlans}
            treatmentOptions={treatments.map((t) => ({ id: t.id, label: `${t.date} — ${t.diagnosis}` }))}
            canManage={canManageTreatmentPlans}
            canRecordPayment={canRecordTreatmentPayment}
          />
        </div>
      )}

      {canManageAppointments && (
        <div className="space-y-3 border-t border-mist pt-8">
          <h2 className="text-lg font-medium text-ink">Upcoming appointments</h2>
          {upcomingAppointments.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No upcoming appointments"
              description="Appointments booked for this patient will appear here."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
              <DataTable>
                <DataTableHead>
                  <DataTableHeadCell>Date/Time</DataTableHeadCell>
                  <DataTableHeadCell>Doctor</DataTableHeadCell>
                  <DataTableHeadCell>Reason</DataTableHeadCell>
                  <DataTableHeadCell>Status</DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {upcomingAppointments.map((row) => (
                    <DataTableRow key={row.id}>
                      <DataTableCell>{new Date(row.scheduledAt).toLocaleString()}</DataTableCell>
                      <DataTableCell>{row.doctorName}</DataTableCell>
                      <DataTableCell>{row.reason ?? '—'}</DataTableCell>
                      <DataTableCell>
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-ink ${APPOINTMENT_STATUS_BG[row.status] ?? 'bg-slate/10'}`}>
                          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${APPOINTMENT_STATUS_DOT[row.status] ?? 'bg-slate'}`} />
                          {row.status}
                        </span>
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </div>
          )}
          <Link href={`/appointments/new?customerId=${id}`} className="text-sm text-marine underline-offset-2 hover:underline">
            Book appointment
          </Link>
        </div>
      )}

      {canViewLab && (
        <div className="border-t border-mist pt-8">
          <LabSection customerId={id} orders={labOrders} canOrder={canOrderLab} canEnterResults={canEnterLabResults} />
        </div>
      )}

      {canFulfillDeliveries && (
        <div className="border-t border-mist pt-8">
          <PendingDeliveriesSection deliveries={pendingDeliveries} />
        </div>
      )}

      {canViewIntake && (
        <div className="border-t border-mist pt-8">
          <IntakeSection
            customerId={id}
            demographics={intake.demographics}
            visits={intake.visits}
            canRecord={canRecordIntake}
          />
        </div>
      )}
    </div>
  )
}
