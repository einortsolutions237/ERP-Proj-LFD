// XAF (Central African CFA franc) has no minor unit, so amounts are formatted
// without decimals. Locale 'fr-CM' (French, Cameroon) matches LFD Services'
// jurisdiction; the rendered currency symbol/grouping may vary by ICU version.
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('fr-CM', {
    style: 'currency',
    currency: 'XAF',
    maximumFractionDigits: 0,
  }).format(amount)
}
