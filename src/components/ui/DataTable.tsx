import type {
  HTMLAttributes,
  ReactNode,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import EmptyState from './EmptyState'

// ---------------------------------------------------------------------------
// DataTable — the single table-chrome primitive (Phase 45, Task 6).
//
// Composable styled subcomponents so every table keeps its OWN columns and
// cell content — this only swaps the visual wrapper (header fill, dividers,
// hover, cell padding, alignment), modelled on the design sample's Customers
// table. The raw class strings are exported as `dataTableClasses` so bespoke
// tables (matrices, multi-row headers, sticky columns) can apply the same look
// without the subcomponents.
// ---------------------------------------------------------------------------

export const dataTableClasses = {
  scroll: 'overflow-x-auto',
  table: 'w-full text-sm',
  headRow: 'border-y border-mist bg-slate/5',
  headCell: 'px-4 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate',
  headCellRight: 'text-right',
  body: 'divide-y divide-mist',
  row: 'transition-colors duration-200 hover:bg-slate/5',
  cell: 'px-4 py-2 text-ink',
  cellRight: 'text-right',
} as const

interface DataTableProps extends HTMLAttributes<HTMLTableElement> {
  // Class applied to the scroll container (not the <table>).
  wrapperClassName?: string
}

// Scroll container + styled <table>.
export function DataTable({ className, wrapperClassName, children, ...rest }: DataTableProps) {
  return (
    <div className={cn(dataTableClasses.scroll, wrapperClassName)}>
      <table className={cn(dataTableClasses.table, className)} {...rest}>
        {children}
      </table>
    </div>
  )
}

// <thead> + a single styled header <tr> (the common case). Pass the <th> cells
// as children. For multi-row headers, use a bare <thead> with the exported
// `dataTableClasses.headRow` on each row instead.
interface DataTableHeadProps extends HTMLAttributes<HTMLTableSectionElement> {
  rowClassName?: string
}
export function DataTableHead({ className, rowClassName, children, ...rest }: DataTableHeadProps) {
  return (
    <thead className={cn(className)} {...rest}>
      <tr className={cn(dataTableClasses.headRow, rowClassName)}>{children}</tr>
    </thead>
  )
}

export function DataTableBody({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn(dataTableClasses.body, className)} {...rest} />
}

export function DataTableRow({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn(dataTableClasses.row, className)} {...rest} />
}

interface DataTableHeadCellProps extends ThHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'right'
}
export function DataTableHeadCell({
  className,
  align = 'left',
  scope = 'col',
  children,
  ...rest
}: DataTableHeadCellProps) {
  return (
    <th
      scope={scope}
      className={cn(dataTableClasses.headCell, align === 'right' && dataTableClasses.headCellRight, className)}
      {...rest}
    >
      {children}
    </th>
  )
}

interface DataTableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'right'
}
export function DataTableCell({ className, align = 'left', children, ...rest }: DataTableCellProps) {
  return (
    <td
      className={cn(dataTableClasses.cell, align === 'right' && dataTableClasses.cellRight, className)}
      {...rest}
    >
      {children}
    </td>
  )
}

// Two-line cell helper: a primary label with a font-mono sub-label at text-xs
// (the sample's name+ID treatment). Kept content-agnostic so callers pass any
// nodes; the 12px floor is enforced here (never text-[10px]).
interface TwoLineCellProps {
  primary: ReactNode
  secondary?: ReactNode
  className?: string
  primaryClassName?: string
  secondaryClassName?: string
  title?: string
}
export function TwoLineCell({
  primary,
  secondary,
  className,
  primaryClassName,
  secondaryClassName,
  title,
}: TwoLineCellProps) {
  return (
    <div className={cn('min-w-0', className)} title={title}>
      <div className={cn('truncate text-ink', primaryClassName)}>{primary}</div>
      {secondary != null && (
        <div className={cn('truncate font-mono text-xs text-slate', secondaryClassName)}>{secondary}</div>
      )}
    </div>
  )
}

// Table-aware wrapper around EmptyState — a single <tr> whose one <td> spans
// every column, so a table's <tbody> can render a real empty state instead of
// a bare "No X yet." text row. `colSpan` must match the table's own column
// count exactly (verified per adoption site, not derivable generically here).
interface EmptyStateRowProps {
  colSpan: number
  icon?: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}
export function EmptyStateRow({ colSpan, icon, title, description, action }: EmptyStateRowProps) {
  return (
    <tr>
      <td colSpan={colSpan} className="p-0">
        <EmptyState icon={icon} title={title} description={description} action={action} className="border-none" />
      </td>
    </tr>
  )
}
