'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import TreatmentPlanForm from './TreatmentPlanForm'
import TreatmentPlanPaymentForm from './TreatmentPlanPaymentForm'
import { formatCurrency } from '@/lib/format'
import { HandCoins } from 'lucide-react'
import type { TreatmentPlanRow } from '@/lib/clinical/getTreatmentPlans'

export interface TreatmentPlanSectionProps {
  customerId: string
  plans: TreatmentPlanRow[]
  treatmentOptions: { id: string; label: string }[]
  canManage: boolean
  canRecordPayment: boolean
}

function installmentBadgeTone(met: boolean, overdue: boolean): 'success' | 'warning' | 'error' {
  if (met) return 'success'
  if (overdue) return 'error'
  return 'warning'
}

function installmentLabel(met: boolean, overdue: boolean): string {
  if (met) return 'Met'
  if (overdue) return 'Overdue'
  return 'Pending'
}

export default function TreatmentPlanSection({
  customerId,
  plans,
  treatmentOptions,
  canManage,
  canRecordPayment,
}: TreatmentPlanSectionProps) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [recordingPaymentForPlanId, setRecordingPaymentForPlanId] = useState<string | null>(null)
  const [editingCostForPlanId, setEditingCostForPlanId] = useState<string | null>(null)
  const [editCostValue, setEditCostValue] = useState('')
  const [editCostError, setEditCostError] = useState<string | null>(null)
  const [editCostSubmitting, setEditCostSubmitting] = useState(false)

  function refresh() {
    startTransition(() => router.refresh())
  }

  async function handleEditCostSubmit(planId: string, e: React.FormEvent) {
    e.preventDefault()
    setEditCostError(null)
    setEditCostSubmitting(true)
    try {
      const res = await fetch(`/api/treatment-plans/${planId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalCost: Number(editCostValue) }),
      })
      const body = await res.json()
      if (!res.ok) {
        setEditCostError(body.error ?? 'Could not save — check your connection and try again.')
        setEditCostSubmitting(false)
        return
      }
      setEditingCostForPlanId(null)
      setEditCostSubmitting(false)
      refresh()
    } catch {
      setEditCostError('Could not save — check your connection and try again.')
      setEditCostSubmitting(false)
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-medium text-ink">Treatment plans</h2>

      {plans.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="No treatment plans yet"
          description="Create a treatment plan below to start tracking this patient's treatment cost and payments."
        />
      ) : (
        <div className="space-y-4">
          {plans.map((plan) => (
            <div key={plan.id} className="space-y-3 rounded-2xl border border-mist bg-surface p-4 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-slate">Total cost</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.totalCost)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate">Amount paid</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.amountPaid)}</p>
                </div>
                <div>
                  <p className="text-sm text-slate">Balance remaining</p>
                  <p className="font-mono text-lg font-semibold text-ink">{formatCurrency(plan.balanceRemaining)}</p>
                </div>
                <Badge tone={plan.status === 'completed' ? 'success' : 'neutral'}>
                  {plan.status === 'completed' ? 'Completed' : 'Active'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {plan.installments.map((installment) => (
                  <div key={installment.index} className="rounded-lg border border-mist p-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink">Installment {installment.index}</span>
                      <Badge tone={installmentBadgeTone(installment.met, installment.overdue)}>
                        {installmentLabel(installment.met, installment.overdue)}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate">Target: {formatCurrency(installment.targetAmount)}</p>
                    <p className="text-xs text-slate">
                      Due: {installment.dueDate ? new Date(installment.dueDate).toLocaleDateString() : 'Starts at first payment'}
                    </p>
                  </div>
                ))}
              </div>

              {plan.payments.length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">Payment history</p>
                  <ul className="space-y-1 text-sm text-ink">
                    {plan.payments.map((payment) => (
                      <li key={payment.id} className="flex items-center justify-between gap-2">
                        <span>
                          {new Date(payment.createdAt).toLocaleString()} — {payment.method}
                          {payment.reference ? ` (${payment.reference})` : ''}
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="font-mono">{formatCurrency(payment.amount)}</span>
                          <Link
                            href={`/treatment-payments/${payment.id}`}
                            aria-label={`Receipt for the ${formatCurrency(payment.amount)} payment on ${new Date(payment.createdAt).toLocaleDateString()}`}
                            className="inline-flex min-h-11 items-center text-xs text-marine underline-offset-2 hover:underline"
                          >
                            Receipt
                          </Link>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.status === 'active' && (canManage || canRecordPayment) && (
                <div className="flex flex-wrap items-center gap-2">
                  {canManage && (
                    <Button
                      variant="secondary"
                      size="touch"
                      onClick={() => {
                        setEditingCostForPlanId((prev) => (prev === plan.id ? null : plan.id))
                        setEditCostValue(String(plan.totalCost))
                        setEditCostError(null)
                      }}
                    >
                      Edit cost
                    </Button>
                  )}
                  {canRecordPayment && (
                    <Button
                      variant="secondary"
                      size="touch"
                      onClick={() => setRecordingPaymentForPlanId((prev) => (prev === plan.id ? null : plan.id))}
                    >
                      Record payment
                    </Button>
                  )}
                </div>
              )}

              {editingCostForPlanId === plan.id && (
                <form onSubmit={(e) => handleEditCostSubmit(plan.id, e)} className="max-w-xs space-y-2">
                  <label htmlFor={`edit-cost-${plan.id}`} className="block text-sm font-medium text-ink">
                    New total cost (XAF)
                  </label>
                  <input
                    id={`edit-cost-${plan.id}`}
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={editCostValue}
                    onChange={(e) => setEditCostValue(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink focus:border-marine"
                  />
                  {editCostError && (
                    <Alert tone="error" inline>
                      {editCostError}
                    </Alert>
                  )}
                  <Button type="submit" size="touch" loading={editCostSubmitting}>
                    Save
                  </Button>
                </form>
              )}

              {recordingPaymentForPlanId === plan.id && (
                <TreatmentPlanPaymentForm
                  planId={plan.id}
                  // Deliberately does NOT call refresh() — the form
                  // immediately router.push()es to the new receipt page
                  // right after this, so a server refresh of THIS page
                  // would be a wasted request (discarded by the
                  // navigation) and would also fire an extra round of
                  // clinical-read audit entries for a page the user is
                  // about to leave anyway. Only collapses the form, so a
                  // later browser-back doesn't land on a stale open one.
                  onDone={() => setRecordingPaymentForPlanId(null)}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <div className="space-y-3">
          <Button size="touch" onClick={() => setShowCreateForm((prev) => !prev)}>
            New treatment plan
          </Button>
          {showCreateForm && (
            <TreatmentPlanForm
              customerId={customerId}
              treatmentOptions={treatmentOptions}
              onDone={() => {
                setShowCreateForm(false)
                refresh()
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
