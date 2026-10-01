export interface TreatmentPlanStatusInput {
  totalCost: number
  amountPaid: number
  firstPaymentAt: Date | null
}

export interface InstallmentStatus {
  index: 1 | 2 | 3
  targetAmount: number
  dueDate: string | null
  met: boolean
  overdue: boolean
}

export interface TreatmentPlanComputedStatus {
  installments: InstallmentStatus[]
  balanceRemaining: number
}

// The company's standard schedule: 50% by week 4, 85% cumulative (50+35) by
// week 6, 100% by week 8. Tracked as cumulative targets against amountPaid,
// not per-payment bucket assignment, so a single large payment can satisfy
// multiple installments at once (per the spec's explicit decision).
const INSTALLMENT_CUMULATIVE_PERCENTAGES: readonly number[] = [0.5, 0.85, 1]
const INSTALLMENT_DUE_WEEK_OFFSETS: readonly number[] = [4, 6, 8]

// Pure and framework-independent on purpose, same shape as isLowStock —
// never persisted, computed fresh on every read so an edited totalCost
// recalculates thresholds immediately without needing a migration.
export function getTreatmentPlanStatus(
  input: TreatmentPlanStatusInput,
  now: Date = new Date()
): TreatmentPlanComputedStatus {
  const installments: InstallmentStatus[] = INSTALLMENT_CUMULATIVE_PERCENTAGES.map((pct, i) => {
    const targetAmount = input.totalCost * pct
    const met = input.amountPaid >= targetAmount
    let dueDate: string | null = null
    let overdue = false
    // The 8-week clock has not started until the first payment lands — no
    // installment can be overdue before then.
    if (input.firstPaymentAt) {
      const due = new Date(input.firstPaymentAt)
      due.setUTCDate(due.getUTCDate() + INSTALLMENT_DUE_WEEK_OFFSETS[i] * 7)
      dueDate = due.toISOString()
      overdue = !met && now > due
    }
    return { index: (i + 1) as 1 | 2 | 3, targetAmount, dueDate, met, overdue }
  })

  return {
    installments,
    balanceRemaining: Math.max(0, input.totalCost - input.amountPaid),
  }
}
