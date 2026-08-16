import type { ComponentType, ReactNode } from 'react'

export type StatTone = 'ink' | 'danger' | 'warning' | 'info'

const TONE_CLASSES: Record<StatTone, { value: string; chipBg: string; chipIcon: string }> = {
  ink: { value: 'text-ink', chipBg: 'bg-slate/10', chipIcon: 'text-slate' },
  danger: { value: 'text-danger', chipBg: 'bg-danger/10', chipIcon: 'text-danger' },
  warning: { value: 'text-warning', chipBg: 'bg-warning/10', chipIcon: 'text-warning' },
  info: { value: 'text-info', chipBg: 'bg-info/10', chipIcon: 'text-info' },
}

/**
 * KPI-card summary: an optional icon chip, an uppercase micro-label, the value,
 * and an optional delta line — all at the `text-xs` (12px) floor for supporting
 * text, with the value itself set larger for hierarchy. `icon` and `delta` are
 * optional so existing consumers (which pass only `count`/`label`/`tone`) keep
 * rendering unchanged.
 *
 * Phase 46 widened two prop types without changing any existing consumer's
 * output:
 *  - `count` accepts a string so a pre-formatted value (a currency amount from
 *    `formatCurrency`, a compacted figure) can be shown as-is. Coercing such a
 *    string back through `Number()` would corrupt it, so the prop takes the
 *    formatted value directly and this component never does arithmetic on it.
 *  - `icon` is a structural component type rather than `LucideIcon`, so the
 *    dashboard's own hand-drawn `IconComponent` set (`@/components/dashboard/icons`)
 *    is accepted too. `LucideIcon` still satisfies it. Mixing the two icon
 *    families on one surface is what this avoids: a KPI row sitting above cards
 *    that use the dashboard set can now use that same set.
 *
 * `delta` sits on its own line beneath the value rather than beside it — a long
 * value (a currency amount) would otherwise squeeze it out of a narrow tile.
 */
export default function StatSummary({
  count,
  label,
  tone = 'ink',
  icon: Icon,
  delta,
}: {
  count: number | string
  label: string
  tone?: StatTone
  icon?: ComponentType<{ className?: string }>
  delta?: ReactNode
}) {
  const styles = TONE_CLASSES[tone]
  return (
    <div className="flex items-center gap-3">
      {Icon && (
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${styles.chipBg}`}
        >
          <Icon className={`h-4 w-4 ${styles.chipIcon}`} />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate">{label}</p>
        <p className={`font-mono text-2xl font-semibold tabular-nums ${styles.value}`}>{count}</p>
        {delta != null && <p className="mt-0.5 text-xs text-slate">{delta}</p>}
      </div>
    </div>
  )
}
