import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type CardVariant = 'default' | 'nested'
export type CardPadding = 'default' | 'compact'

// `bg-surface` is the default background. Because the component now composes
// classes through `cn` (twMerge), a caller passing its own `bg-*` via className
// reliably wins the cascade — the old bg-less workaround is no longer needed.
const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'border border-mist shadow-[var(--shadow-card)]',
  nested: 'border border-mist/70',
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  default: 'p-4',
  compact: 'p-3',
}

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant
  padding?: CardPadding
  hoverable?: boolean
  children?: ReactNode
}

export default function Card({
  variant = 'default',
  padding = 'default',
  hoverable = false,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] bg-surface',
        PADDING_CLASSES[padding],
        VARIANT_CLASSES[variant],
        hoverable && 'transition-shadow duration-200 hover:shadow-[var(--shadow-card-hover)]',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

// Composable subcomponents (the sample set). These are padding-free structural
// helpers — a caller can use Card with its own children, or opt into these for
// a header/title/description/content/footer rhythm.
export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1.5', className)} {...rest} />
}

export function CardTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn('font-display text-base font-semibold text-ink', className)} {...rest} />
  )
}

export function CardDescription({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-slate', className)} {...rest} />
}

export function CardContent({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('text-sm text-ink', className)} {...rest} />
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-2', className)} {...rest} />
}
