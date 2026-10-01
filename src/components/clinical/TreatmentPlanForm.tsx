'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

export interface TreatmentPlanFormProps {
  customerId: string
  treatmentOptions: { id: string; label: string }[]
  onDone: () => void
}

export default function TreatmentPlanForm({ customerId, treatmentOptions, onDone }: TreatmentPlanFormProps) {
  const [totalCost, setTotalCost] = useState('')
  const [treatmentId, setTreatmentId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const payload = {
      customerId,
      totalCost: Number(totalCost),
      treatmentId: treatmentId || null,
    }

    try {
      const res = await fetch('/api/treatment-plans', {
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
      onDone()
    } catch {
      setError('Could not save — check your connection and try again.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <div>
        <label htmlFor="treatment-plan-total-cost" className="block text-sm font-medium text-ink">
          Total treatment cost (XAF)
        </label>
        <input
          id="treatment-plan-total-cost"
          required
          type="number"
          min={1}
          step={1}
          value={totalCost}
          onChange={(e) => setTotalCost(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 font-mono text-ink placeholder:text-slate focus:border-marine"
        />
      </div>
      {treatmentOptions.length > 0 && (
        <div>
          <label htmlFor="treatment-plan-treatment" className="block text-sm font-medium text-ink">
            Linked treatment record (optional)
          </label>
          <select
            id="treatment-plan-treatment"
            value={treatmentId}
            onChange={(e) => setTreatmentId(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
          >
            <option value="">None</option>
            {treatmentOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <Alert tone="error" inline>
          {error}
        </Alert>
      )}
      <Button type="submit" size="touch" loading={submitting}>
        Create treatment plan
      </Button>
    </form>
  )
}
