import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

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
 */
export default function StatSummary({
  count,
  label,
  tone = 'ink',
  icon: Icon,
  delta,
}: {
  count: number
  label: string
  tone?: StatTone
  icon?: LucideIcon
  delta?: ReactNode
}) {
  const styles = TONE_CLASSES[tone]
  return (
    <div className="flex items-center gap-3">
      {Icon && (
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${styles.chipBg}`}
        >
          <Icon className={`h-4 w-4 ${styles.chipIcon}`} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate">{label}</p>
        <p className="flex items-baseline gap-2">
          <span className={`font-mono text-2xl font-semibold tabular-nums ${styles.value}`}>{count}</span>
          {delta != null && <span className="text-xs text-slate">{delta}</span>}
        </p>
      </div>
    </div>
  )
}
