'use client'
import { useId, useState, useRef } from 'react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'

export interface AttachScanFormProps {
  labResultId: string
  onDone: () => void
}

export default function AttachScanForm({ labResultId, onDone }: AttachScanFormProps) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uid = useId()
  const fieldId = `attach-scan-file-${uid}`

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    const file = fileInputRef.current?.files?.[0]
    if (!file) {
      setError('Choose a file first')
      return
    }
    setError(null)
    setUploading(true)

    const formData = new FormData()
    formData.set('relatedCollection', 'labResults')
    formData.set('relatedDocId', labResultId)
    formData.set('file', file)

    try {
      const res = await fetch('/api/attachments', { method: 'POST', body: formData })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Upload failed — check your connection and try again.')
        setUploading(false)
        return
      }
      if (fileInputRef.current) fileInputRef.current.value = ''
      setUploading(false)
      onDone()
    } catch {
      setError('Upload failed — check your connection and try again.')
      setUploading(false)
    }
  }

  return (
    <form onSubmit={handleUpload} className="flex flex-wrap items-center gap-2">
      <label htmlFor={fieldId} className="sr-only">
        Scan file (JPEG, PNG, or PDF)
      </label>
      <input
        id={fieldId}
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="min-h-11 text-xs text-ink"
      />
      <Button
        type="submit"
        variant="secondary"
        size="touch"
        disabled={uploading}
        className="shrink-0 rounded-lg px-3 text-xs hover:bg-mist/40"
      >
        {uploading ? 'Uploading…' : 'Attach scan'}
      </Button>
      {error && (
        <Alert tone="error" inline size="xs" className="w-full">
          {error}
        </Alert>
      )}
    </form>
  )
}
