import { describe, it, expect } from 'vitest'
import { detectFrontmatterIssues } from '../../src/io/WalletFile'
import type { Transaction } from '../../src/types'

const makeExpense = (wallet: string, amount: number): Transaction => ({
  date: '04/01', type: 'expense', wallet, note: '', amount,
})
const makeTransfer = (from: string, to: string, amount: number): Transaction => ({
  date: '04/01', type: 'transfer', fromWallet: from, toWallet: to, note: '', amount,
})

// ── detectFrontmatterIssues ──────────────────────────────────────────────────

describe('detectFrontmatterIssues', () => {
  it('returns empty when frontmatter matches transactions', () => {
    const txs: Transaction[] = [
      makeExpense('A', 100),
      { date: '04/02', type: 'income', wallet: 'A', note: '', amount: 200 },
    ]
    const issues = detectFrontmatterIssues('2026-04', txs, { income: 200, expense: 100, })
    expect(issues).toHaveLength(0)
  })

  it('returns issue when stored income differs from actual', () => {
    const txs: Transaction[] = [
      { date: '04/02', type: 'income', wallet: 'A', note: '', amount: 500 },
    ]
    const issues = detectFrontmatterIssues('2026-04', txs, { income: 300, expense: 0, })
    expect(issues).toHaveLength(1)
    expect(issues[0].type).toBe('frontmatter')
    if (issues[0].type === 'frontmatter') {
      expect(issues[0].storedIncome).toBe(300)
      expect(issues[0].actualIncome).toBe(500)
    }
  })

  it('returns issue when stored expense differs from actual', () => {
    const txs: Transaction[] = [makeExpense('A', 200)]
    const issues = detectFrontmatterIssues('2026-04', txs, { income: 0, expense: 999, })
    expect(issues).toHaveLength(1)
  })

  it('ignores transfer transactions in income/expense totals', () => {
    const txs: Transaction[] = [makeTransfer('A', 'B', 1000)]
    const issues = detectFrontmatterIssues('2026-04', txs, { income: 0, expense: 0, })
    expect(issues).toHaveLength(0)
  })
})
