import { MapPin, ChevronDown } from 'lucide-react'
import { isBranchLocked, type RoleId } from '@/lib/auth/permissions'

// Phase 46, Task 1.2 — BranchSwitcher two-line treatment (D-7).
//
// DISPLAY-ONLY. There is NO branch-switching API this phase and one must not
// be added. Even for non-branch-locked roles this renders a STATIC label — a
// dropdown that cannot actually switch the session branch would be a lie, so
// it is deliberately not shipped. A real switcher is a later phase.
//
// `isBranchLocked(role)` is consulted per the brief's contract: branch-locked
// roles (`branch_manager`/`cashier`/`inventory_manager`) MUST be a plain label.
// It also documents the single hook a future functional switcher would use —
// only non-locked roles could ever be handed a control — even though both
// branches render an identical static label today.
//
// The ChevronDown is decorative only — it renders for non-locked roles to
// visually hint at the prototype's affordance without implying a working
// control exists for locked roles. No onClick/dropdown is wired up.
export default function BranchSwitcher({ branchName, role }: { branchName: string; role: RoleId }) {
  const locked = isBranchLocked(role)
  return (
    <div
      className="hidden items-center gap-1.5 rounded-[var(--radius-control)] px-2 py-1 text-sm md:flex"
      title={locked ? 'Your assigned branch' : 'Current branch'}
    >
      <MapPin className="h-4 w-4 shrink-0 text-marine" aria-hidden="true" />
      <span className="leading-tight">
        <span className="block text-xs text-slate">LFD Services</span>
        <span className="block max-w-[12rem] truncate font-medium text-ink">{branchName}</span>
      </span>
      {!locked && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate" aria-hidden="true" />}
    </div>
  )
}
