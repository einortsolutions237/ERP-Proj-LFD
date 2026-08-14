'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import { useRouter } from 'next/navigation'

export interface VoidSaleButtonProps {
  saleId: string
}

export default function VoidSaleButton({ saleId }: VoidSaleButtonProps) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function handleCancel() {
    setExpanded(false)
    setReason('')
    setError(null)
  }

  async function handleConfirm() {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch(`/api/sales/${saleId}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Void failed — check your connection and try again.')
        setSubmitting(false)
        return
      }
      router.refresh()
    } catch {
      setError('Void failed — check your connection and try again.')
      setSubmitting(false)
    }
  }

  if (!expanded) {
    return (
      <Button
        variant="destructive"
        size="touch"
        onClick={() => setExpanded(true)}
        className="rounded-lg px-3 text-sm"
      >
        Void sale
      </Button>
    )
  }

  return (
    <div className="max-w-sm space-y-3">
      <div>
        <label htmlFor="void-reason" className="block text-sm font-medium text-ink">
          Reason <span className="text-danger">*</span>
        </label>
        <textarea
          id="void-reason"
          required
          aria-required="true"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
          rows={3}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="destructive"
          size="touch"
          onClick={handleConfirm}
          disabled={submitting || reason.trim().length === 0}
          className="rounded-lg px-3 text-sm"
        >
          {submitting ? 'Voiding…' : 'Confirm void'}
        </Button>
        <Button
          variant="secondary"
          size="touch"
          onClick={handleCancel}
          disabled={submitting}
          className="rounded-lg px-3 text-sm"
        >
          Cancel
        </Button>
      </div>
    </div>
  )
}
