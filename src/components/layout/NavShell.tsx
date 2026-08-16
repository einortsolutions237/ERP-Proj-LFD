'use client'

import { useEffect, useRef, useState } from 'react'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown } from 'lucide-react'
import Sidebar from './Sidebar'
import HeaderSearch from './HeaderSearch'
import BranchSwitcher from './BranchSwitcher'
import type { SessionUser } from '@/lib/auth/server-guard'
import NotificationBell from '@/components/notifications/NotificationBell'
import QueueStatusIndicator from '@/components/pos/QueueStatusIndicator'
import { DemoViewDropdown, DemoViewBanner } from './DemoViewControls'
import { useFocusTrap } from '@/hooks/useFocusTrap'

function HamburgerIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  )
}

// Display-only — humanizes the raw role enum ("branch_manager" ->
// "Branch Manager"); never used for any access decision.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

// Display-only avatar monogram — first two letters of the email's local
// part, uppercased. Same non-authoritative status as humanizeRole above;
// never used for any access decision.
function initialsOf(email: string): string {
  const localPart = email.split('@')[0] ?? ''
  return localPart.slice(0, 2).toUpperCase() || '?'
}

export default function NavShell({ user, isDemoView, initialSidebarCollapsed = false, branchName, children }: { user: SessionUser; isDemoView: boolean; initialSidebarCollapsed?: boolean; branchName: string; children: React.ReactNode }) {
  const router = useRouter()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountMenuRef = useRef<HTMLDivElement>(null)
  // Tab-containment + focus-return only — Escape and click-outside are
  // handled separately below, matching QueueStatusIndicator's established
  // split of the same responsibilities.
  const accountMenuTrapRef = useFocusTrap(accountMenuOpen)

  useEffect(() => {
    if (!accountMenuOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setAccountMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [accountMenuOpen])

  useEffect(() => {
    if (!accountMenuOpen) return
    function onMouseDown(e: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [accountMenuOpen])

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <div className="flex flex-1 min-h-full">
      <a
        href="#main-content"
        className="sr-only rounded-lg bg-marine px-3 py-2 text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to content
      </a>
      {/* Desktop/tablet: sidebar is always visible at md+ (no toggle needed).
          Shows icon + label in a 220px-wide rail unless the user collapses it
          to an icon-only rail (tooltip via title attribute). */}
      <div className="hidden md:block print:hidden">
        <Sidebar role={user.role} effectiveCapabilities={user.effectiveCapabilities} variant="persistent" initialCollapsed={initialSidebarCollapsed} />
      </div>

      {/* Mobile: sidebar becomes a dismissible drawer over a backdrop */}
      {mobileNavOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
          <div className="relative z-50 shadow-[var(--shadow-card)]" onClick={() => setMobileNavOpen(false)}>
            <Sidebar role={user.role} effectiveCapabilities={user.effectiveCapabilities} variant="drawer" />
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        {isDemoView && <DemoViewBanner role={user.role} />}
        <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-mist bg-surface px-4 md:gap-3 md:px-6 print:hidden">
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-lg md:hidden"
            aria-label="Toggle navigation"
            aria-expanded={mobileNavOpen}
          >
            <HamburgerIcon className="h-4 w-4" />
          </Button>

          {/* Wordmark — self-hosted monogram + text (no external logo URL, which
              would trip the Phase 42 CSP). Links home. */}
          <Link
            href="/dashboard"
            aria-label="LFD Services — Dashboard"
            className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marine"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-badge)] bg-marine font-display text-[0.625rem] font-bold leading-none tracking-tight text-white"
            >
              LFD
            </span>
            <span className="hidden font-display text-sm font-semibold tracking-tight text-ink sm:inline">
              LFD Services
            </span>
          </Link>

          <HeaderSearch />

          <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
            <BranchSwitcher branchName={branchName} role={user.role} />
            {/* eslint-disable-next-line no-restricted-syntax -- UI display check for which roles see the offline-queue indicator, not Firestore branch-scoping; same non-data-scoping reasoning as the 'cashier' exclusion in eslint.config.mjs */}
            {(user.role === 'cashier' || user.role === 'branch_manager') && <QueueStatusIndicator />}
            {!isDemoView && user.role === 'super_admin' && <DemoViewDropdown />}
            <NotificationBell />
            <div className="relative" ref={accountMenuRef}>
              <Button
                variant="ghost"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-label="Account menu"
                aria-haspopup="true"
                aria-expanded={accountMenuOpen}
                className="flex min-h-11 items-center gap-2 rounded-lg px-2 md:h-8 md:min-h-0"
              >
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marine/10 font-display text-xs font-semibold text-marine"
                >
                  {initialsOf(user.email)}
                </span>
                <span className="hidden text-left lg:block">
                  <span className="block text-sm font-medium text-ink">{humanizeRole(user.role)}</span>
                  <span className="block max-w-[10rem] truncate text-xs text-slate">{user.email}</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`hidden h-4 w-4 shrink-0 text-slate transition-transform duration-200 motion-reduce:transition-none lg:block ${accountMenuOpen ? 'rotate-180' : ''}`}
                />
              </Button>
              {accountMenuOpen && (
                <div
                  ref={accountMenuTrapRef}
                  className="absolute right-0 z-50 mt-2 w-56 rounded-[var(--radius-card)] border border-mist bg-surface p-1 shadow-[var(--shadow-popover)]"
                >
                  <div className="border-b border-mist px-3 py-2 lg:hidden">
                    <p className="text-sm font-medium text-ink">{humanizeRole(user.role)}</p>
                    <p className="truncate text-xs text-slate">{user.email}</p>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={handleLogout}
                    className="mt-1 w-full min-h-11 justify-start rounded-lg px-3 text-sm text-ink hover:bg-mist md:h-8 md:min-h-0 lg:mt-0"
                  >
                    Sign out
                  </Button>
                </div>
              )}
            </div>
          </div>
        </header>
        {/* overflow-x-auto lets wide tables scroll within the content area
            instead of forcing the whole page wider than the viewport. */}
        <main id="main-content" className="flex-1 overflow-x-auto bg-paper p-4 md:p-6 print:overflow-visible print:bg-white print:p-0">{children}</main>
      </div>
    </div>
  )
}
