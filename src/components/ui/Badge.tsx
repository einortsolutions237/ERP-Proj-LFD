import type { ReactNode } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/cn'

const badgeVariants = cva(
  'inline-block rounded-[var(--radius-badge)] px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      // Tinted tones use the `-light` token family (soft bg + darkened fg,
      // every pairing >= 4.5:1 WCAG AA). `neutral` stays on the mist/slate pair.
      tone: {
        success: 'bg-success-light text-success-light-foreground',
        warning: 'bg-warning-light text-warning-light-foreground',
        error: 'bg-danger-light text-danger-light-foreground',
        info: 'bg-info-light text-info-light-foreground',
        neutral: 'bg-mist text-slate',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
)

// Preserve the old exported name so type-importing consumers keep compiling.
export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>['tone']>

interface BadgeProps extends VariantProps<typeof badgeVariants> {
  className?: string
  children: ReactNode
}

export default function Badge({ tone, className, children }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)}>{children}</span>
}

export { badgeVariants }
