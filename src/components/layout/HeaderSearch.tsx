'use client'

import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'

// Phase 45, Task 8 — HeaderSearch.
//
// DISABLED-WITH-TOOLTIP by design. No existing API route supports free-text
// search over customers/products/sales: `GET /api/customers` and
// `GET /api/products` return their whole (capability-gated) collections with
// NO query param, and there is no unified search endpoint anywhere in
// `src/app/api/**`. The Phase 45 brief forbids adding or modifying any API
// route this phase, so this ships as a visible, styled, non-functional
// affordance rather than a fake backend.
//
// The ⌘K / Ctrl+K listener is wired now so the shortcut exists; while disabled
// it is a deliberate no-op (focusing a disabled input does nothing anyway).
// When a real search route lands in a later phase, flip ENABLED to true and
// the same listener will focus the input — no other change needed here.
const ENABLED = false

export default function HeaderSearch() {
  const inputRef = useRef<HTMLInputElement>(null)
  // Resolved after mount to avoid an SSR/client hydration mismatch on the
  // platform-specific shortcut hint (server has no `navigator`).
  const [isMac, setIsMac] = useState(false)

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent))
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        if (ENABLED) inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="relative hidden min-w-0 flex-1 sm:block sm:max-w-xs">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        disabled={!ENABLED}
        placeholder="Search…"
        aria-label="Search"
        title={ENABLED ? undefined : 'Search coming soon'}
        className="h-8 w-full rounded-[var(--radius-control)] border border-mist bg-paper pl-9 pr-14 text-sm text-ink placeholder:text-slate transition-colors duration-200 focus-visible:border-marine focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70"
      />
      <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-mist bg-surface px-1.5 py-0.5 font-mono text-xs text-slate md:block">
        {isMac ? '⌘K' : 'Ctrl K'}
      </kbd>
    </div>
  )
}
