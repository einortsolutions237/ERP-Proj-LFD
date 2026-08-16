'use client'
import { Fragment, useState } from 'react'
import { useRouter } from 'next/navigation'
import StockAdjustForm from './StockAdjustForm'
import StockTransferForm from './StockTransferForm'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Boxes, Search } from 'lucide-react'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
  EmptyStateRow,
} from '@/components/ui/DataTable'

export interface StockRow {
  id: string
  branchId: string
  productId: string
  productName: string
  sku: string
  quantity: number
  reorderThreshold: number
  lowStock: boolean
}

interface StockTableProps {
  rows: StockRow[]
  branches: { id: string; name: string }[]
  canAdjust: boolean
  canTransfer: boolean
  // Only org-wide (non-branch-locked) viewers see every branch's rows on one
  // screen — branch-locked viewers (cashier/branch_manager) only ever see
  // their own branch, so the column would be redundant noise for them.
  showBranch: boolean
}

type OpenForm = { productId: string; kind: 'adjust' | 'transfer' } | null

export default function StockTable({ rows, branches, canAdjust, canTransfer, showBranch }: StockTableProps) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [openForm, setOpenForm] = useState<OpenForm>(null)

  const branchNameById = new Map(branches.map((b) => [b.id, b.name]))

  function handleDone() {
    setOpenForm(null)
    router.refresh()
  }

  function handleCancel() {
    setOpenForm(null)
  }

  const showActions = canAdjust || canTransfer
  const columnCount = (showBranch ? 6 : 5) + (showActions ? 1 : 0)

  const query = search.trim().toLowerCase()
  const filtered = rows.filter(
    (row) => row.productName.toLowerCase().includes(query) || row.sku.toLowerCase().includes(query)
  )

  return (
    <div className="space-y-3">
      <label htmlFor="stock-search" className="sr-only">
        Search stock by product or SKU
      </label>
      <input
        id="stock-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by product or SKU…"
        className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
      />
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          rows.length === 0 ? (
            <EmptyState icon={Boxes} title="No stock records yet" />
          ) : (
            <EmptyState icon={Search} title="No stock records match your search" />
          )
        ) : (
          filtered.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.productName}>
                    {row.productName}
                  </p>
                  <p className="truncate text-xs text-slate">
                    {row.sku}
                    {showBranch ? ` · ${branchNameById.get(row.branchId) ?? '—'}` : ''}
                  </p>
                </div>
                {row.lowStock ? (
                  <Badge tone="error" className="shrink-0">Low stock</Badge>
                ) : (
                  <Badge tone="success" className="shrink-0">OK</Badge>
                )}
              </div>
              <div className="flex items-center justify-between text-sm text-ink">
                <span>
                  Quantity <span className="font-mono">{row.quantity}</span>
                </span>
                <span>
                  Reorder at <span className="font-mono">{row.reorderThreshold}</span>
                </span>
              </div>
              {showActions && (
                <div className="flex flex-wrap items-center gap-2 border-t border-mist pt-2">
                  {canAdjust && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setOpenForm(
                          openForm?.productId === row.productId && openForm.kind === 'adjust'
                            ? null
                            : { productId: row.productId, kind: 'adjust' }
                        )
                      }
                    >
                      Adjust
                    </Button>
                  )}
                  {canTransfer && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setOpenForm(
                          openForm?.productId === row.productId && openForm.kind === 'transfer'
                            ? null
                            : { productId: row.productId, kind: 'transfer' }
                        )
                      }
                    >
                      Transfer
                    </Button>
                  )}
                </div>
              )}
              {openForm?.productId === row.productId && openForm.kind === 'adjust' && (
                <div className="border-t border-mist pt-3">
                  <StockAdjustForm
                    productId={row.productId}
                    branchId={row.branchId}
                    currentQuantity={row.quantity}
                    onDone={handleDone}
                    onCancel={handleCancel}
                  />
                </div>
              )}
              {openForm?.productId === row.productId && openForm.kind === 'transfer' && (
                <div className="border-t border-mist pt-3">
                  <StockTransferForm
                    productId={row.productId}
                    sourceBranchId={row.branchId}
                    currentQuantity={row.quantity}
                    destinationBranches={branches.filter((b) => b.id !== row.branchId)}
                    onDone={handleDone}
                    onCancel={handleCancel}
                  />
                </div>
              )}
            </div>
          ))
        )}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>Product</DataTableHeadCell>
                <DataTableHeadCell>SKU</DataTableHeadCell>
                {showBranch && (
                  <DataTableHeadCell>Branch</DataTableHeadCell>
                )}
                <DataTableHeadCell align="right">Quantity</DataTableHeadCell>
                <DataTableHeadCell align="right">Reorder Threshold</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                {showActions && (
                  <DataTableHeadCell align="right">
                    <span className="sr-only">Actions</span>
                  </DataTableHeadCell>
                )}
            </DataTableHead>
            <DataTableBody>
              {filtered.length === 0 ? (
                rows.length === 0 ? (
                  <EmptyStateRow colSpan={columnCount} icon={Boxes} title="No stock records yet" />
                ) : (
                  <EmptyStateRow colSpan={columnCount} icon={Search} title="No stock records match your search" />
                )
              ) : (
                filtered.map((row) => (
                  <Fragment key={row.id}>
                    <DataTableRow>
                      <DataTableCell className="max-w-[14rem] truncate" title={row.productName}>
                        {row.productName}
                      </DataTableCell>
                      <DataTableCell>{row.sku}</DataTableCell>
                      {showBranch && (
                        <DataTableCell>{branchNameById.get(row.branchId) ?? '—'}</DataTableCell>
                      )}
                      <DataTableCell align="right" className="font-mono">{row.quantity}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{row.reorderThreshold}</DataTableCell>
                      <DataTableCell>
                        {row.lowStock ? (
                          <Badge tone="error">Low stock</Badge>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                      </DataTableCell>
                      {showActions && (
                        <DataTableCell align="right">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {canAdjust && (
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  setOpenForm(
                                    openForm?.productId === row.productId && openForm.kind === 'adjust'
                                      ? null
                                      : { productId: row.productId, kind: 'adjust' }
                                  )
                                }
                              >
                                Adjust
                              </Button>
                            )}
                            {canTransfer && (
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  setOpenForm(
                                    openForm?.productId === row.productId && openForm.kind === 'transfer'
                                      ? null
                                      : { productId: row.productId, kind: 'transfer' }
                                  )
                                }
                              >
                                Transfer
                              </Button>
                            )}
                          </div>
                        </DataTableCell>
                      )}
                    </DataTableRow>
                    {openForm?.productId === row.productId && openForm.kind === 'adjust' && (
                      <tr className="bg-mist/30">
                        <td colSpan={columnCount} className="px-3 py-3">
                          <StockAdjustForm
                            productId={row.productId}
                            branchId={row.branchId}
                            currentQuantity={row.quantity}
                            onDone={handleDone}
                            onCancel={handleCancel}
                          />
                        </td>
                      </tr>
                    )}
                    {openForm?.productId === row.productId && openForm.kind === 'transfer' && (
                      <tr className="bg-mist/30">
                        <td colSpan={columnCount} className="px-3 py-3">
                          <StockTransferForm
                            productId={row.productId}
                            sourceBranchId={row.branchId}
                            currentQuantity={row.quantity}
                            destinationBranches={branches.filter((b) => b.id !== row.branchId)}
                            onDone={handleDone}
                            onCancel={handleCancel}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
