'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

export interface TreatmentPlanPaymentFormProps {
  planId: string
  onDone: () => void
}

const PAYMENT_METHOD_OPTIONS: Array<{ value: 'cash' | 'mtn_momo' | 'orange_money'; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'mtn_momo', label: 'MTN Mobile Money' },
  { value: 'orange_money', label: 'Orange Money' },
]

export default function TreatmentPlanPaymentForm({ planId, onDone }: TreatmentPlanPaymentFormProps) {
  const router = useRouter()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'cash' | 'mtn_momo' | 'orange_money'>('cash')
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const payload = {
      amount: Number(amount),
      method,
      reference: reference.trim() || null,
    }

    try {
      const res = await fetch(`/api/treatment-plans/${planId}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save — check your connection and try again.')
        setSubmitting(false)
        return
      }
      // Collapse the form (as before) and additionally navigate to the
      // printable receipt — mirrors CheckoutForm's post-sale
      // router.push(`/pos/sales/${id}`). onDone() still runs first (it no
      // longer refreshes, only closes the form — see TreatmentPlanSection)
      // so that if the cashier navigates back from the receipt, they land
      // on a collapsed form rather than a stale open one.
      onDone()
      router.push(`/treatment-payments/${body.id}`)
    } catch {
      setError('Could not save — check your connection and try again.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <div>
        <label htmlFor="treatment-payment-amount" className="block text-sm font-medium text-ink">
          Amount (XAF)
        </label>
        <input
          id="treatment-payment-amount"
          required
          type="number"
          min={1}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink placeholder:text-slate focus:border-marine"
        />
      </div>
      <div>
        <label htmlFor="treatment-payment-method" className="block text-sm font-medium text-ink">
          Payment method
        </label>
        <select
          id="treatment-payment-method"
          value={method}
          onChange={(e) => setMethod(e.target.value as 'cash' | 'mtn_momo' | 'orange_money')}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
        >
          {PAYMENT_METHOD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      {method !== 'cash' && (
        <div>
          <label htmlFor="treatment-payment-reference" className="block text-sm font-medium text-ink">
            Confirmation code (optional)
          </label>
          <input
            id="treatment-payment-reference"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
          />
        </div>
      )}
      {error && (
        <Alert tone="error" inline>
          {error}
        </Alert>
      )}
      <Button type="submit" size="touch" loading={submitting}>
        Record payment
      </Button>
    </form>
  )
}
