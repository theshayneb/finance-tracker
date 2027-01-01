import type { Budget, Transaction } from './types'

/** A yearly budget counts January to December; any other is monthly. */
export function isYearly(budget: Budget): boolean {
  return budget.period === 'yearly'
}

export interface BudgetUsage {
  budget: Budget
  spent: number      // expenses minus refunds assigned to this budget
  remaining: number  // budget.amount - spent; negative when over budget
  ratio: number      // spent / amount, clamped to [0, 1] for progress bars
}

/**
 * Usage per configured budget. Only expense transactions count; refunds
 * (negative expense amounts) give money back to the budget. Monthly budgets
 * count `monthTransactions` (one month); yearly ones count `yearTransactions`
 * (that month's whole calendar year), which defaults to the month's.
 */
export function computeBudgetUsage(
  budgets: readonly Budget[],
  monthTransactions: readonly Transaction[],
  yearTransactions: readonly Transaction[] = monthTransactions,
): BudgetUsage[] {
  const spentIn = (transactions: readonly Transaction[]) => {
    const spentByName = new Map<string, number>()
    for (const tx of transactions) {
      if (tx.type !== 'expense' || !tx.budget) continue
      spentByName.set(tx.budget, (spentByName.get(tx.budget) ?? 0) + tx.amount)
    }
    return spentByName
  }
  const monthSpent = spentIn(monthTransactions)
  const yearSpent = yearTransactions === monthTransactions ? monthSpent : spentIn(yearTransactions)
  return budgets.map(budget => {
    const spent = (isYearly(budget) ? yearSpent : monthSpent).get(budget.name) ?? 0
    const ratio = budget.amount > 0 ? Math.min(Math.max(spent / budget.amount, 0), 1) : (spent > 0 ? 1 : 0)
    return { budget, spent, remaining: budget.amount - spent, ratio }
  })
}

export type BudgetNameError = 'err.budgetNameEmpty' | 'err.budgetNameInvalid' | 'err.budgetNameDuplicate'

/** Budget names are stored in a markdown table cell, so `|` is not allowed. */
export function validateBudgetName(name: string, existing: readonly string[]): BudgetNameError | null {
  if (!name) return 'err.budgetNameEmpty'
  if (name.includes('|') || name === '-') return 'err.budgetNameInvalid'
  if (existing.includes(name)) return 'err.budgetNameDuplicate'
  return null
}

export interface BudgetTotals {
  budgeted: number
  spent: number
  remaining: number
  unbudgetedSpent: number  // expenses with no budget, or a budget that no longer exists
  unbudgetedCount: number
}

/**
 * The Budgets page's totals for one month. Budgeted, spent and left count the
 * monthly budgets only (a yearly amount isn't a month's); expenses assigned to
 * a yearly budget still count as budgeted, not unbudgeted.
 */
export function computeBudgetTotals(
  allUsages: readonly BudgetUsage[],
  transactions: readonly Transaction[],
): BudgetTotals {
  const names = new Set(allUsages.map(u => u.budget.name))
  const usages = allUsages.filter(u => !isYearly(u.budget))
  let unbudgetedSpent = 0
  let unbudgetedCount = 0
  for (const tx of transactions) {
    if (tx.type !== 'expense' || (tx.budget && names.has(tx.budget))) continue
    unbudgetedSpent += tx.amount
    unbudgetedCount++
  }
  const budgeted = usages.reduce((sum, u) => sum + u.budget.amount, 0)
  const spent = usages.reduce((sum, u) => sum + u.spent, 0)
  return { budgeted, spent, remaining: budgeted - spent, unbudgetedSpent, unbudgetedCount }
}

export interface MonthProgress {
  elapsedRatio: number  // share of the month that has passed, including today (0–1]
  daysLeft: number      // days remaining including today
}

/** Progress through `yearMonth` ("yyyy-mm") as of `today`; null unless it is the current month. */
export function getMonthProgress(yearMonth: string, today: Date = new Date()): MonthProgress | null {
  const [y, m] = yearMonth.split('-').map(Number)
  if (today.getFullYear() !== y || today.getMonth() + 1 !== m) return null
  const daysInMonth = new Date(y, m, 0).getDate()
  const day = today.getDate()
  return { elapsedRatio: day / daysInMonth, daysLeft: daysInMonth - day + 1 }
}

/** Progress through the year of `yearMonth` as of `today`; null unless it is the current year. */
export function getYearProgress(yearMonth: string, today: Date = new Date()): MonthProgress | null {
  const y = Number(yearMonth.slice(0, 4))
  if (today.getFullYear() !== y) return null
  const start = Date.UTC(y, 0, 1)
  const daysInYear = Math.round((Date.UTC(y + 1, 0, 1) - start) / 86_400_000)
  const day = Math.round((Date.UTC(y, today.getMonth(), today.getDate()) - start) / 86_400_000) + 1
  return { elapsedRatio: day / daysInYear, daysLeft: daysInYear - day + 1 }
}

/** The "today" marker for a budget shown for `yearMonth`: the month's, or the year's for a yearly budget. */
export function getBudgetProgress(budget: Budget, yearMonth: string, today: Date = new Date()): MonthProgress | null {
  return isYearly(budget) ? getYearProgress(yearMonth, today) : getMonthProgress(yearMonth, today)
}

/**
 * Parses a `finance-budget` block: the budget name on the first line, and an
 * optional month ("yyyy-mm") on the next. Without a month it follows the
 * current month, so a note keeps showing this month's spending.
 */
export function parseBudgetEmbed(source: string): { name: string; yearMonth: string | null } {
  const lines = source.split('\n').map(l => l.trim()).filter(Boolean)
  const month = lines[1]?.match(/^(\d{4})-(\d{2})$/)
  return { name: lines[0] ?? '', yearMonth: month ? `${month[1]}-${month[2]}` : null }
}
