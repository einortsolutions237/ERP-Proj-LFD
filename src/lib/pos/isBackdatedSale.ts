// A sale is "backdated" exactly when its saleDate falls on an earlier UTC
// calendar day than when it was actually entered (createdAt) — never stored
// as a separate flag, always derived here so it can never drift out of sync
// with the two real timestamps it's computed from.
export function isBackdatedSale(saleDate: Date, createdAt: Date): boolean {
  const saleDay = Date.UTC(saleDate.getUTCFullYear(), saleDate.getUTCMonth(), saleDate.getUTCDate())
  const createdDay = Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate())
  return saleDay < createdDay
}
