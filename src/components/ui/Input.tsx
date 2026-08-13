import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

// Extracted from the field markup repeated across the forms:
//   w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink
//   placeholder:text-slate focus:border-marine
// Density defaults match the Button primitive (44px touch floor, 32px on md).
// `text-xs` (12px) is the floor; `text-sm` here is comfortably above it.
// `:focus-visible` ring is handled globally in globals.css.
const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, type = 'text', ...rest }, ref) {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'w-full rounded-[var(--radius-control)] border border-mist bg-paper px-3 text-sm text-ink placeholder:text-slate',
          'min-h-11 py-2 md:h-8 md:min-h-0 md:py-1',
          'focus:border-marine disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...rest}
      />
    )
  }
)

export default Input
