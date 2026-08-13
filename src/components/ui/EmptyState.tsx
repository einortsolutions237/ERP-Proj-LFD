import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

interface EmptyStateProps {
  /** Optional lucide icon component (e.g. `Inbox` from lucide-react). */
  icon?: LucideIcon
  title: string
  description?: string
  /** Optional action slot, typically a Button or Link. */
  action?: ReactNode
  className?: string
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-mist px-6 py-10 text-center',
        className
      )}
    >
      {Icon ? <Icon className="h-8 w-8 text-slate" aria-hidden="true" /> : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <p className="max-w-sm text-sm text-slate">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
