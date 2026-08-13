import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/cn'

// Base classes apply to every button. `:focus-visible` is handled globally in
// globals.css (a 2px marine ring), so it is intentionally not repeated here.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-medium transition duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-marine text-paper hover:bg-marine/90 active:bg-marine/80',
        destructive: 'bg-danger text-paper hover:bg-danger/90 active:bg-danger/80',
        outline: 'border border-mist bg-surface text-ink hover:bg-slate/5 active:bg-slate/10',
        secondary:
          'border border-mist text-ink hover:border-marine hover:bg-mist active:bg-mist/70',
        ghost: 'text-ink hover:bg-slate/5 active:bg-slate/10',
        link: 'text-marine underline-offset-4 hover:underline',
        success: 'bg-success text-paper hover:bg-success/90 active:bg-success/80',
      },
      // Density split: `default`/`sm`/`lg`/`icon` shrink on `md:` (mouse-driven,
      // info-dense screens); `touch` stays at the 44px reference at every
      // breakpoint (POS / clinical). `text-xs` (12px) is the floor for all sizes.
      size: {
        default: 'min-h-11 px-4 py-2 text-sm md:h-8 md:min-h-0 md:py-1',
        sm: 'min-h-11 px-3 py-1.5 text-xs md:h-7 md:min-h-0 md:py-1',
        lg: 'min-h-11 px-6 py-2.5 text-sm md:h-10 md:min-h-0',
        icon: 'min-h-11 min-w-11 shrink-0 md:h-8 md:min-h-0 md:w-8 md:min-w-0',
        touch: 'min-h-11 px-4 py-2 text-sm',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

// Preserve the old exported name so type-importing consumers keep compiling.
export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>

interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Legacy boolean shorthand for `size="icon"` — kept for existing consumers. */
  icon?: boolean
  loading?: boolean
  children?: ReactNode
}

function LoadingSpinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant,
    size,
    icon = false,
    loading = false,
    disabled,
    type = 'button',
    className,
    children,
    ...rest
  },
  ref
) {
  const resolvedSize = icon ? 'icon' : size

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size: resolvedSize }), className)}
      {...rest}
    >
      {loading ? (
        <>
          <LoadingSpinner />
          <span className="sr-only">{children}</span>
        </>
      ) : (
        children
      )}
    </button>
  )
})

export { buttonVariants }
export default Button
