// Shared, hand-rolled input validators. Consolidates the copies that were
// duplicated across ~33 route files (audit M-6) and adds length caps (M-3).
// Generic shape checks only — domain-specific validators (isPaymentMethod,
// isMovementType, etc.) stay in the route that owns them.

export const MAX_STRING = 500
export const MAX_TEXT = 5000

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

export function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function isNonZeroInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value !== 0
}

export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
}

// Non-empty AND within `max` trimmed chars — the string-gate helper (M-3).
// Covers both required gates and the optional gates (which keep their own
// "'field' in body && field !== null" guard before calling this), since the
// app already rejects empty-string optionals (must be null or non-empty).
export function isBoundedString(value: unknown, max: number = MAX_STRING): value is string {
  return isNonEmptyString(value) && (value as string).trim().length <= max
}
