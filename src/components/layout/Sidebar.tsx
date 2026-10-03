'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Stethoscope,
  Megaphone,
  ClipboardList,
  FlaskConical,
  Package,
  Wrench,
  Truck,
  Layers,
  CalendarDays,
  CalendarCheck,
  Clock,
  ShoppingCart,
  ReceiptText,
  Coins,
  Scale,
  Wallet,
  ChartColumn,
  ChartLine,
  Banknote,
  UsersRound,
  ShieldCheck,
  LayoutGrid,
  MapPin,
  Settings,
  ScrollText,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from 'lucide-react'
import { hasEffectiveCapability, type Capability, type RoleId } from '@/lib/auth/permissions'

// ---------------------------------------------------------------------------
// Nav definition — a PURE, exported data structure (no JSX, no client hooks
// touched here) so the capability gating below can be unit-tested in a
// node-only environment. Icons are LucideIcon component references; the pure
// filter never renders them, it only reads label/href/capability.
// ---------------------------------------------------------------------------

export interface NavLink {
  href: string
  label: string
  // A link may require a SINGLE capability, ANY-OF a list, or be intentionally
  // PUBLIC (`null`). The union is resolved with `.some()` in filterNavGroups —
  // matching the exact semantics the pre-Phase-45 sidebar used. `null` is the
  // explicit "always visible, gated by nothing" sentinel (only the Dashboard
  // link uses it — it was rendered unconditionally before Phase 45, and must
  // stay decoupled from any capability, including any Phase-39 override). Do
  // NOT change these values: the sidebar is re-skinned here, never re-gated.
  capability: Capability | Capability[] | null
  icon: LucideIcon
}

export interface NavGroup {
  group: string
  links: NavLink[]
}

// 5-group regrouping (Phase 45, confirmed). Every link's `capability` is
// carried over verbatim from the pre-Phase-45 sidebar. The Dashboard link is
// PUBLIC (`capability: null`) — it was rendered unconditionally before Phase 45
// and stays that way, decoupled from every capability (including any Phase-39
// override). `null` is a deliberate always-visible sentinel, NOT an accidental
// ungated link (the regression test distinguishes the two).
export const NAV_GROUPS: NavGroup[] = [
  {
    group: 'OVERVIEW',
    links: [
      { href: '/dashboard', label: 'Dashboard', capability: null, icon: LayoutDashboard },
      { href: '/messages', label: 'Messages', capability: 'messaging.access', icon: MessageSquare },
    ],
  },
  {
    group: 'CARE',
    links: [
      { href: '/customers', label: 'Customers', capability: 'crm.customer.view', icon: Users },
      { href: '/appointments', label: 'Appointments', capability: 'clinical.appointments.manage', icon: Stethoscope },
      {
        href: '/seminars',
        label: 'Seminars',
        capability: ['seminars.manage', 'seminars.attendance.record', 'seminars.attendance.view'],
        icon: Megaphone,
      },
      {
        href: '/intake-questionnaire',
        label: 'Intake Questionnaire',
        capability: 'clinical.questionnaire.manage',
        icon: ClipboardList,
      },
      {
        href: '/lab-orders/pending',
        label: 'Pending Lab Orders',
        capability: 'clinical.lab.results.enter',
        icon: FlaskConical,
      },
    ],
  },
  {
    group: 'OPERATIONS',
    links: [
      { href: '/products', label: 'Products', capability: 'inventory.catalog.manage', icon: Package },
      { href: '/services', label: 'Services', capability: 'inventory.catalog.manage', icon: Wrench },
      { href: '/suppliers', label: 'Suppliers', capability: 'inventory.suppliers.manage', icon: Truck },
      { href: '/stock', label: 'Stock', capability: 'inventory.stock.view', icon: Layers },
      { href: '/leave', label: 'My Leave', capability: 'hr.leave.request', icon: CalendarDays },
      { href: '/leave/review', label: 'Review Leave', capability: 'hr.leave.approve', icon: CalendarCheck },
      { href: '/attendance', label: 'Attendance', capability: 'hr.attendance.view', icon: Clock },
    ],
  },
  {
    group: 'COMMERCE',
    links: [
      { href: '/pos', label: 'Checkout', capability: 'pos.sale.create', icon: ShoppingCart },
      { href: '/pos/sales', label: 'Sales Log', capability: 'pos.sale.view', icon: ReceiptText },
      { href: '/expenses', label: 'Expenses', capability: 'accounting.expense.view', icon: Coins },
      { href: '/reports/pnl', label: 'P&L', capability: 'accounting.pnl.view', icon: Scale },
      { href: '/payroll', label: 'Payroll', capability: 'payroll.record.view', icon: Wallet },
      { href: '/reports/sales', label: 'Sales Report', capability: 'reports.sales.view', icon: ChartColumn },
      { href: '/reports/inventory', label: 'Stock Report', capability: 'reports.inventory.view', icon: ChartLine },
      { href: '/reports/treatment-income', label: 'Treatment Income', capability: 'reports.treatmentIncome.view', icon: Banknote },
    ],
  },
  {
    group: 'ADMINISTRATION',
    links: [
      { href: '/staff', label: 'Staff', capability: 'admin.staff.view', icon: UsersRound },
      { href: '/roles', label: 'Roles', capability: 'admin.roles.view', icon: ShieldCheck },
      { href: '/departments', label: 'Departments', capability: 'admin.departments.manage', icon: LayoutGrid },
      { href: '/branches', label: 'Branches', capability: 'admin.branches.manage', icon: MapPin },
      { href: '/settings', label: 'Settings', capability: 'admin.settings.manage', icon: Settings },
      { href: '/audit-log', label: 'Audit Log', capability: 'admin.auditLog.view', icon: ScrollText },
    ],
  },
]

// Pure gating function — safe to import and call in a node-only test.
// Preserves the load-bearing behaviors verbatim:
//  1. Public sentinel: a link with `capability: null` is ALWAYS visible,
//     gated by nothing (the Dashboard link's pre-Phase-45 semantics).
//  2. ANY-OF union: a link with a Capability[] is visible if the user holds
//     ANY listed capability (`.some`), exactly as the old inline filter did.
//  3. Empty-group hiding: a group whose every link is filtered out is dropped
//     from the result entirely (never rendered as an empty heading).
export function filterNavGroups(
  groups: NavGroup[],
  user: { role: RoleId; effectiveCapabilities: Capability[] | null }
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        if (link.capability === null) return true // intentionally public
        return (Array.isArray(link.capability) ? link.capability : [link.capability]).some((c) =>
          hasEffectiveCapability(user, c)
        )
      }),
    }))
    .filter((group) => group.links.length > 0)
}

// ---------------------------------------------------------------------------
// Presentation
// ---------------------------------------------------------------------------

// 'persistent' = the always-mounted md+ sidebar. It is collapsible (220px ↔
// 64px) via a user toggle whose state is cookie-persisted (see NavShell /
// dashboard layout — the initial value arrives as `initialCollapsed`, read
// server-side, so there is no hydration flash). 'drawer' = the mobile
// slide-over NavShell renders below md; it always shows full labels and is
// never collapsible (it's an explicit, deliberately-opened overlay).
export default function Sidebar({
  role,
  effectiveCapabilities,
  variant = 'persistent',
  initialCollapsed = false,
}: {
  role: RoleId
  effectiveCapabilities: Capability[] | null
  variant?: 'persistent' | 'drawer'
  initialCollapsed?: boolean
}) {
  const isDrawer = variant === 'drawer'
  const pathname = usePathname()
  const isActive = (href: string) => pathname === href

  // Initial state comes from the server-read cookie (via prop), so the very
  // first client render matches the server render — no flash. The drawer never
  // collapses regardless of the persisted value.
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  const isCollapsed = !isDrawer && collapsed

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    // Persist for the next SSR pass. Lax + 1-year, path-wide so the whole app
    // reads it. Client-writable (not HttpOnly) by design — it's a UI
    // preference, not a security value.
    document.cookie = `sidebar_collapsed=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`
  }

  const navClassName = isDrawer
    ? 'flex h-full w-64 flex-col gap-1 bg-paper p-5'
    : `flex h-full shrink-0 flex-col gap-1 border-r border-mist bg-paper p-3 sticky top-0 transition-[width] duration-200 ${
        isCollapsed ? 'w-16 items-stretch' : 'w-[220px]'
      }`

  const groupHeadingClass = 'px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-widest text-slate first:pt-0'

  const linkBase =
    'relative flex min-h-11 md:min-h-0 items-center rounded-lg text-sm font-medium transition-colors duration-200'
  const linkLayout = isCollapsed ? 'justify-center px-2 py-2.5 md:py-1.5' : 'gap-3 px-3 py-2.5 md:py-1.5'
  const linkClassName = (active: boolean) =>
    `${linkBase} ${linkLayout} ${
      active ? 'bg-marine/10 text-marine' : 'text-ink hover:bg-marine/10 hover:text-marine'
    }`

  const iconClassName = 'h-5 w-5 md:h-4 md:w-4 shrink-0'

  const visibleGroups = filterNavGroups(NAV_GROUPS, { role, effectiveCapabilities })

  return (
    <nav id="sidebar-nav" aria-label="Primary" className={navClassName}>
      {!isDrawer && (
        <div className={`flex items-center pb-1 pt-0.5 ${isCollapsed ? 'justify-center' : 'justify-between px-3'}`}>
          {!isCollapsed && (
            // Wordmark — relocated from NavShell's header (Phase 46, D-10) to
            // free the header's left slot for HeaderSearch. Self-hosted
            // monogram + text (no external logo URL, which would trip the
            // Phase 42 CSP). Links home, same as it did in the header.
            <Link
              href="/dashboard"
              aria-label="LFD Services — Dashboard"
              className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marine"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- fixed small local asset (public/logo.png), next/image's runtime optimizer is unneeded overhead for a single 128x128 static icon */}
              <img
                src="/logo.png"
                alt=""
                aria-hidden="true"
                className="h-7 w-7 shrink-0 rounded-[var(--radius-badge)] object-cover"
              />
              <span className="font-display text-sm font-semibold tracking-tight text-ink">LFD Services</span>
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleCollapsed}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg text-slate hover:bg-marine/10 hover:text-marine"
          >
            {isCollapsed ? <PanelLeftOpen className="h-5 w-5" aria-hidden="true" /> : <PanelLeftClose className="h-5 w-5" aria-hidden="true" />}
          </Button>
        </div>
      )}

      {visibleGroups.map((group) => (
        <div key={group.group}>
          {!isCollapsed && <div className={groupHeadingClass}>{group.group}</div>}
          {group.links.map((link) => {
            const active = isActive(link.href)
            const Icon = link.icon
            return (
              <Link
                key={link.href}
                href={link.href}
                title={link.label}
                aria-label={link.label}
                aria-current={active ? 'page' : undefined}
                className={linkClassName(active)}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-marine"
                  />
                )}
                <Icon className={iconClassName} aria-hidden="true" />
                {!isCollapsed && <span className="truncate">{link.label}</span>}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
