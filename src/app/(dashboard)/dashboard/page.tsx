import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth/server-guard'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import AttendanceWidget from '@/components/attendance/AttendanceWidget'
import DashboardCard from '@/components/dashboard/DashboardCard'
import RevenueTrendChart from '@/components/dashboard/RevenueTrendChart'
import LowStockWidget from '@/components/dashboard/LowStockWidget'
import PendingDeliveriesWidget from '@/components/dashboard/PendingDeliveriesWidget'
import RecentActivityWidget from '@/components/dashboard/RecentActivityWidget'
import UpcomingAppointmentsWidget from '@/components/dashboard/UpcomingAppointmentsWidget'
import PendingLabOrdersWidget from '@/components/dashboard/PendingLabOrdersWidget'
import PendingLeaveApprovalsWidget from '@/components/dashboard/PendingLeaveApprovalsWidget'
import { buildRevenueTrend } from '@/lib/dashboard/revenueTrend'
import { getDashboardLowStock } from '@/lib/dashboard/lowStockSummary'
import { getDashboardPendingDeliveries } from '@/lib/dashboard/pendingDeliveriesSummary'
import { getRecentActivity } from '@/lib/dashboard/recentActivity'
import { getAppointments } from '@/lib/clinical/getAppointments'
import { getPendingLabOrders } from '@/lib/clinical/getPendingLabOrders'
import { getPendingLeaveApprovals } from '@/lib/dashboard/pendingLeaveApprovals'
import { getBranchName } from '@/lib/branches/getBranchName'
import Alert from '@/components/ui/Alert'
import Card from '@/components/ui/Card'
import PageHeader from '@/components/ui/PageHeader'
import StatSummary from '@/components/ui/StatSummary'
import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { ClockIcon, ChartLineIcon, BoxIcon, TruckIcon, ActivityIcon, CalendarCheckIcon, FlaskIcon, ClipboardCheckIcon } from '@/components/dashboard/icons'

function timeGreeting(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

// The session carries an email, not a display name, and this is a
// presentation-only change — no new staff lookup is introduced here just to
// greet someone. The local part is what the account is known by internally.
function displayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email
  return local.charAt(0).toUpperCase() + local.slice(1)
}

// A KPI tile is ~200px wide, so a full XAF amount ("5 000 000 FCFA") overflows
// it at the tile's value size. Compact notation is the standard stat-tile
// treatment; the exact figures live one card down in the revenue trend and in
// the Sales report.
function formatCompactCurrency(amount: number): string {
  return new Intl.NumberFormat('fr-CM', {
    style: 'currency',
    currency: 'XAF',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount)
}

// The KPI row reflows to however many tiles the acting role can actually see —
// there is never an empty slot standing in for a widget someone lacks. Static
// class strings (not interpolated) so Tailwind's scanner keeps them.
const KPI_GRID_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1 sm:grid-cols-2',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const { error } = await searchParams

  const canViewRevenue = hasEffectiveCapability(user, 'reports.sales.view')
  const canViewLowStock = hasEffectiveCapability(user, 'inventory.stock.view')
  const canViewDeliveries = hasEffectiveCapability(user, 'pos.delivery.fulfill')
  const canViewActivity = hasEffectiveCapability(user, 'dashboard.activity.view')
  const canViewAppointments = hasEffectiveCapability(user, 'clinical.appointments.manage')
  const canViewLabOrders = hasEffectiveCapability(user, 'clinical.lab.results.enter')
  const canViewLeaveApprovals = hasEffectiveCapability(user, 'hr.leave.approve')
  const canCreateSale = hasEffectiveCapability(user, 'pos.sale.create')
  const canCreateCustomer = hasEffectiveCapability(user, 'crm.customer.create')
  // Deliberately NOT canViewActivity. admin.auditLog.view (ADMIN_IT:
  // super_admin/admin/it_admin) and dashboard.activity.view
  // (DASHBOARD_ACTIVITY_ROLES: super_admin/general_manager/branch_manager) are
  // different role lists — a branch_manager sees the activity card but cannot
  // open /audit-log, so the card's "View all" link is gated on the capability
  // that route actually requires.
  const canViewAuditLog = hasEffectiveCapability(user, 'admin.auditLog.view')

  const [revenueTrend, lowStock, deliveries, activity, appointments, labOrders, leaveApprovals, branchName] = await Promise.all([
    canViewRevenue ? buildRevenueTrend(user) : Promise.resolve(null),
    canViewLowStock ? getDashboardLowStock(user) : Promise.resolve(null),
    canViewDeliveries ? getDashboardPendingDeliveries(user) : Promise.resolve(null),
    canViewActivity ? getRecentActivity(user) : Promise.resolve(null),
    canViewAppointments ? getAppointments({ upcomingOnly: true }, user) : Promise.resolve(null),
    canViewLabOrders ? getPendingLabOrders(user) : Promise.resolve(null),
    canViewLeaveApprovals ? getPendingLeaveApprovals(user) : Promise.resolve(null),
    getBranchName(user.branchId),
  ])

  const now = new Date()
  const today = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  // buildRevenueTrend returns RevenueTrendPoint[] (one { date, revenue } entry
  // per calendar day), not a pre-totalled object — the headline figure is the
  // sum of the same 30 days the chart below plots.
  const revenueTotal = revenueTrend ? revenueTrend.reduce((sum, point) => sum + point.revenue, 0) : 0

  // Driven by the same capability booleans as the widget grid below, so a KPI
  // can never surface a figure whose own card is gated away.
  const kpiCards = [
    canViewRevenue && revenueTrend && {
      key: 'revenue',
      label: 'Revenue',
      value: formatCompactCurrency(revenueTotal),
      delta: 'last 30 days',
      icon: ChartLineIcon,
      tone: 'ink' as const,
    },
    canViewAppointments && appointments && {
      key: 'appointments',
      label: 'Appointments',
      value: appointments.length,
      delta: 'upcoming',
      icon: CalendarCheckIcon,
      tone: 'info' as const,
    },
    canViewLowStock && lowStock && {
      key: 'low-stock',
      label: 'Low stock',
      value: lowStock.totalCount,
      delta: lowStock.totalCount > 0 ? 'need restocking' : 'all above threshold',
      icon: BoxIcon,
      tone: lowStock.totalCount > 0 ? ('danger' as const) : ('ink' as const),
    },
    canViewDeliveries && deliveries && {
      key: 'deliveries',
      label: 'Deliveries',
      value: deliveries.totalCount,
      delta: deliveries.totalCount > 0 ? 'owed to customers' : 'nothing owed',
      icon: TruckIcon,
      tone: deliveries.totalCount > 0 ? ('warning' as const) : ('ink' as const),
    },
  ].filter((card): card is Exclude<typeof card, false | null | undefined | 0 | ''> => Boolean(card))

  return (
    <div className="max-w-5xl space-y-6">
      {error === 'not-authorized' && <Alert tone="error">You don&apos;t have permission to view that page.</Alert>}
      <PageHeader
        title={`${timeGreeting(now.getHours())}, ${displayNameFromEmail(user.email)}`}
        description={
          <>
            {today} &middot; <span className="font-medium text-ink">{branchName}</span>
          </>
        }
        actions={
          // Rendered as links, not Buttons, so the markup stays a plain anchor
          // — a <button> inside an <a> is invalid and loses middle-click and
          // "open in new tab". They wear the Button variants so the vocabulary
          // matches every other primary/secondary action in the app.
          canCreateCustomer || canCreateSale ? (
            <>
              {canCreateCustomer && (
                <Link href="/customers/new" className={cn(buttonVariants({ variant: 'outline' }))}>
                  New customer
                </Link>
              )}
              {canCreateSale && (
                <Link href="/pos" className={cn(buttonVariants())}>
                  New sale
                </Link>
              )}
            </>
          ) : undefined
        }
      />

      {kpiCards.length > 0 && (
        <div className={cn('grid gap-4', KPI_GRID_COLUMNS[kpiCards.length] ?? KPI_GRID_COLUMNS[4])}>
          {kpiCards.map((kpi) => (
            <Card key={kpi.key}>
              <StatSummary count={kpi.value} label={kpi.label} tone={kpi.tone} icon={kpi.icon} delta={kpi.delta} />
            </Card>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 items-start">
        {canViewRevenue && revenueTrend && (
          <DashboardCard title="Revenue — last 30 days" icon={ChartLineIcon} tone="marine" className="md:col-span-2 lg:col-span-2">
            <RevenueTrendChart data={revenueTrend} />
          </DashboardCard>
        )}
        {canViewAppointments && appointments && (
          <DashboardCard title="Upcoming appointments" icon={CalendarCheckIcon} tone="info">
            <UpcomingAppointmentsWidget appointments={appointments} />
          </DashboardCard>
        )}
        {canViewLowStock && lowStock && (
          <DashboardCard
            title="Low stock"
            icon={BoxIcon}
            tone="danger"
            action={
              <Link href="/stock" className={cn(buttonVariants({ variant: 'link', size: 'sm' }))}>
                Restock
              </Link>
            }
          >
            <LowStockWidget summary={lowStock} />
          </DashboardCard>
        )}
        <DashboardCard title="Check In" icon={ClockIcon} tone="marine">
          <AttendanceWidget />
        </DashboardCard>
        {canViewDeliveries && deliveries && (
          <DashboardCard title="Pending deliveries" icon={TruckIcon} tone="brass">
            <PendingDeliveriesWidget summary={deliveries} />
          </DashboardCard>
        )}
        {canViewActivity && activity && (
          <DashboardCard
            title="Recent activity"
            icon={ActivityIcon}
            tone="marine"
            action={
              canViewAuditLog ? (
                <Link href="/audit-log" className={cn(buttonVariants({ variant: 'link', size: 'sm' }))}>
                  View all
                </Link>
              ) : undefined
            }
          >
            <RecentActivityWidget items={activity} />
          </DashboardCard>
        )}
        {canViewLabOrders && labOrders && (
          <DashboardCard title="Pending lab orders" icon={FlaskIcon} tone="warning">
            <PendingLabOrdersWidget orders={labOrders} />
          </DashboardCard>
        )}
        {canViewLeaveApprovals && leaveApprovals && (
          <DashboardCard title="Pending leave approvals" icon={ClipboardCheckIcon} tone="warning">
            <PendingLeaveApprovalsWidget requests={leaveApprovals} />
          </DashboardCard>
        )}
      </div>
    </div>
  )
}
