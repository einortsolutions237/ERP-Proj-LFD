'use client'
import Button from '@/components/ui/Button'

export default function PrintReceiptButton() {
  return (
    <Button
      variant="secondary"
      size="touch"
      onClick={() => window.print()}
      className="shrink-0 rounded-lg px-3 text-sm hover:bg-marine hover:text-paper print:hidden"
    >
      Print / Save as PDF
    </Button>
  )
}
