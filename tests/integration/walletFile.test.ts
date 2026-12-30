import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { WalletFile, parseMonthFile, parseFrontmatter } from '../../src/io/WalletFile'
import { DEFAULT_CONFIG } from '../../src/types'
import { hasMatchingCharge } from '../../src/subscriptions'
import { createMockApp } from '../helpers/mockApp'
import type { Transaction } from '../../src/types'

// ── Setup helper ──────────────────────────────────────────────────────────────

async function makeWalletFile(initialFiles: Record<string, string> = {}) {
  const config = { ...DEFAULT_CONFIG, folderName: 'Ledgers' }
  const files = { '.penny-wallet.json': JSON.stringify(config), ...initialFiles }
  const { app, store } = createMockApp(files)
  const wf = new WalletFile(app)
  await wf.loadConfig()
  return { wf, store }
}

const EXPENSE: Transaction = {
  date: '04/15',
  type: 'expense',
  wallet: 'Default Wallet',
  category: 'food',
  note: 'Lunch',
  amount: 150,
}

// ── readMonth ─────────────────────────────────────────────────────────────────

describe('readMonth', () => {
  it('returns empty array for a month with no file', async () => {
    const { wf } = await makeWalletFile()
    const txs = await wf.readMonth('2026-04')
    expect(txs).toEqual([])
  })

  it('returns transactions from an existing file', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    const txs = await wf.readMonth('2026-04')
    expect(txs).toHaveLength(1)
    expect(txs[0].amount).toBe(150)
  })
})

// ── writeTransaction ──────────────────────────────────────────────────────────

describe('writeTransaction', () => {
  it('creates a month file with 1 row on empty month', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')

    expect(store.has('Ledgers/2026-04.md')).toBe(true)
    const txs = parseMonthFile(store.get('Ledgers/2026-04.md')!)
    expect(txs).toHaveLength(1)
    expect(txs[0].note).toBe('Lunch')
  })

  it('sorts older dates first in the file (ascending)', async () => {
    const { wf, store } = await makeWalletFile()
    const early: Transaction = { ...EXPENSE, date: '04/01', note: 'Early' }
    const late: Transaction = { ...EXPENSE, date: '04/30', note: 'Late' }

    await wf.writeTransaction(late, '2026-04')
    await wf.writeTransaction(early, '2026-04')

    const txs = parseMonthFile(store.get('Ledgers/2026-04.md')!)
    expect(txs[0].note).toBe('Early')
    expect(txs[1].note).toBe('Late')
  })

  it('updates frontmatter expense total', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04') // 150

    const content = store.get('Ledgers/2026-04.md')!
    const fm = parseFrontmatter(content)
    expect(fm.expense).toBe(150)
    expect(fm.income).toBe(0)
  })

  it('updates frontmatter income total for income transaction', async () => {
    const { wf, store } = await makeWalletFile()
    const income: Transaction = { date: '04/10', type: 'income', wallet: 'Default Wallet', category: 'salary', note: 'Salary', amount: 50000 }
    await wf.writeTransaction(income, '2026-04')

    const fm = parseFrontmatter(store.get('Ledgers/2026-04.md')!)
    expect(fm.income).toBe(50000)
    expect(fm.expense).toBe(0)
  })
})

// ── updateTransaction ─────────────────────────────────────────────────────────

describe('updateTransaction', () => {
  it('replaces a transaction in-place (same month)', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')

    const updated: Transaction = { ...EXPENSE, amount: 999, note: 'Dinner' }
    await wf.updateTransaction(EXPENSE, '2026-04', updated, '2026-04')

    const txs = parseMonthFile(store.get('Ledgers/2026-04.md')!)
    expect(txs).toHaveLength(1)
    expect(txs[0].amount).toBe(999)
    expect(txs[0].note).toBe('Dinner')
  })

  it('updates frontmatter after same-month edit', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04') // expense: 150

    const updated: Transaction = { ...EXPENSE, amount: 300 }
    await wf.updateTransaction(EXPENSE, '2026-04', updated, '2026-04')

    const fm = parseFrontmatter(store.get('Ledgers/2026-04.md')!)
    expect(fm.expense).toBe(300)
  })

  it('moves transaction cross-month (deletes from old, inserts in new)', async () => {
    const { wf, store } = await makeWalletFile()
    const marchTx: Transaction = { ...EXPENSE, date: '03/15' }
    await wf.writeTransaction(marchTx, '2026-03')

    const updated: Transaction = { ...marchTx, date: '04/15' }
    await wf.updateTransaction(marchTx, '2026-03', updated, '2026-04')

    // Old month should have empty table body
    const oldTxs = parseMonthFile(store.get('Ledgers/2026-03.md')!)
    expect(oldTxs).toHaveLength(0)

    // New month should have the moved transaction
    const newTxs = parseMonthFile(store.get('Ledgers/2026-04.md')!)
    expect(newTxs).toHaveLength(1)
    expect(newTxs[0].note).toBe('Lunch')
  })
})

  it('targets the correct transaction when two identical rows exist (uses createdAt)', async () => {
    const { wf } = await makeWalletFile()
    const first: Transaction  = { ...EXPENSE, createdAt: '2026-04-15T10:00:00.000Z' }
    const second: Transaction = { ...EXPENSE, createdAt: '2026-04-15T11:00:00.000Z' }
    await wf.writeTransaction(first, '2026-04')
    await wf.writeTransaction(second, '2026-04')

    // Edit only the second one
    const updated: Transaction = { ...second, amount: 999 }
    await wf.updateTransaction(second, '2026-04', updated, '2026-04')

    const txs = await wf.readMonth('2026-04')
    expect(txs).toHaveLength(2)
    const amounts = txs.map(t => t.amount).sort((a, b) => a - b)
    expect(amounts).toEqual([150, 999])
  })

  it('falls back to first-match when createdAt is absent (legacy data)', async () => {
    const { wf } = await makeWalletFile()
    // Write two identical rows without createdAt
    const legacy: Transaction = { ...EXPENSE }
    await wf.writeTransaction(legacy, '2026-04')
    await wf.writeTransaction(legacy, '2026-04')

    // Update one — should update exactly one row
    const updated: Transaction = { ...legacy, amount: 777 }
    await wf.updateTransaction(legacy, '2026-04', updated, '2026-04')

    const txs = await wf.readMonth('2026-04')
    expect(txs).toHaveLength(2)
    const amounts = txs.map(t => t.amount).sort((a, b) => a - b)
    expect(amounts).toEqual([150, 777])
  })

// ── deleteTransaction ─────────────────────────────────────────────────────────

describe('deleteTransaction', () => {
  it('removes the transaction; file still exists with empty table body', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    await wf.deleteTransaction(EXPENSE, '2026-04')

    expect(store.has('Ledgers/2026-04.md')).toBe(true)
    const txs = parseMonthFile(store.get('Ledgers/2026-04.md')!)
    expect(txs).toHaveLength(0)
  })

  it('updates frontmatter after deletion', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    await wf.deleteTransaction(EXPENSE, '2026-04')

    const fm = parseFrontmatter(store.get('Ledgers/2026-04.md')!)
    expect(fm.expense).toBe(0)
  })
})

// ── getNetAssetTimeline ───────────────────────────────────────────────────────

describe('getNetAssetTimeline', () => {
  it('returns net asset at each target month', async () => {
    // Config: one bank wallet, initialBalance = 0
    const config = {
      ...DEFAULT_CONFIG,
      folderName: 'Ledgers',
      wallets: [{ name: 'Bank', type: 'bank' as const, initialBalance: 0, status: 'active' as const, includeInNetAsset: true }],
    }
    const { app } = createMockApp({ '.penny-wallet.json': JSON.stringify(config) })
    const wf = new WalletFile(app)
    await wf.loadConfig()

    // Write income in Jan, expense in Feb
    await wf.writeTransaction({ date: '01/15', type: 'income', wallet: 'Bank', category: 'salary', note: '', amount: 1000 }, '2026-01')
    await wf.writeTransaction({ date: '02/10', type: 'expense', wallet: 'Bank', category: 'food', note: '', amount: 200 }, '2026-02')

    const timeline = await wf.getNetAssetTimeline(['2026-01', '2026-02'])

    expect(timeline.get('2026-01')).toBe(1000)   // after Jan income
    expect(timeline.get('2026-02')).toBe(800)    // after Feb expense
  })

  it('returns empty map for no relevant months', async () => {
    const { wf } = await makeWalletFile()
    const timeline = await wf.getNetAssetTimeline(['2026-01'])
    expect(timeline.size).toBe(0)
  })
})

// ── calculateWalletData ───────────────────────────────────────────────────────

describe('calculateWalletData', () => {
  it('reports wallets that appear in transactions', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')

    const { walletsWithTransactions } = await wf.calculateWalletData()
    expect(walletsWithTransactions.has('Default Wallet')).toBe(true)
  })

  it('reports fromWallet and toWallet for transfer', async () => {
    const { wf } = await makeWalletFile()
    const transfer: Transaction = { date: '04/01', type: 'transfer', fromWallet: 'Bank', toWallet: 'Cash', note: '', amount: 500 }
    await wf.writeTransaction(transfer, '2026-04')

    const { walletsWithTransactions } = await wf.calculateWalletData()
    expect(walletsWithTransactions.has('Bank')).toBe(true)
    expect(walletsWithTransactions.has('Cash')).toBe(true)
  })
})

// ── getWalletBalanceTrend ─────────────────────────────────────────────────────

describe('getWalletBalanceTrend', () => {
  it('tracks cash and bank wallet balances across months', async () => {
    const config = {
      ...DEFAULT_CONFIG,
      folderName: 'Ledgers',
      wallets: [
        { name: 'Cash', type: 'cash' as const, initialBalance: 1000, status: 'active' as const, includeInNetAsset: true },
        { name: 'Bank', type: 'bank' as const, initialBalance: 500, status: 'active' as const, includeInNetAsset: true },
      ],
    }
    const { app } = createMockApp({ '.penny-wallet.json': JSON.stringify(config) })
    const wf = new WalletFile(app)
    await wf.loadConfig()

    await wf.writeTransaction({ date: '01/10', type: 'expense', wallet: 'Cash', category: 'food', note: '', amount: 200 }, '2026-01')
    await wf.writeTransaction({ date: '02/10', type: 'income', wallet: 'Bank', category: 'salary', note: '', amount: 300 }, '2026-02')

    const trend = await wf.getWalletBalanceTrend(['2026-01', '2026-02'])

    expect(trend.get('Cash')?.get('2026-01')).toBe(800)   // 1000 - 200
    expect(trend.get('Cash')?.get('2026-02')).toBe(800)   // unchanged
    expect(trend.get('Bank')?.get('2026-01')).toBe(500)   // no change in Jan
    expect(trend.get('Bank')?.get('2026-02')).toBe(800)   // 500 + 300
  })

  it('excludes credit card wallets', async () => {
    const config = {
      ...DEFAULT_CONFIG,
      folderName: 'Ledgers',
      wallets: [
        { name: 'Cash', type: 'cash' as const, initialBalance: 0, status: 'active' as const, includeInNetAsset: true },
        { name: 'Credit', type: 'creditCard' as const, initialBalance: 0, status: 'active' as const, includeInNetAsset: true },
      ],
    }
    const { app } = createMockApp({ '.penny-wallet.json': JSON.stringify(config) })
    const wf = new WalletFile(app)
    await wf.loadConfig()

    const trend = await wf.getWalletBalanceTrend(['2026-01'])
    expect(trend.has('Cash')).toBe(true)
    expect(trend.has('Credit')).toBe(false)
  })

  it('returns empty balance history when no month files exist', async () => {
    const { wf } = await makeWalletFile()
    const trend = await wf.getWalletBalanceTrend(['2026-01'])
    // Wallet entry exists but has no month data (no files written)
    expect(trend.get('Default Wallet')?.size).toBe(0)
  })
})

// ── getCategoryTrend ──────────────────────────────────────────────────────────

describe('getCategoryTrend', () => {
  it('sums category spending per month', async () => {
    const { wf } = await makeWalletFile()

    await wf.writeTransaction({ date: '01/10', type: 'expense', wallet: 'Default Wallet', category: 'food', note: 'a', amount: 100 }, '2026-01')
    await wf.writeTransaction({ date: '01/20', type: 'expense', wallet: 'Default Wallet', category: 'food', note: 'b', amount: 50 }, '2026-01')
    await wf.writeTransaction({ date: '02/05', type: 'expense', wallet: 'Default Wallet', category: 'food', note: 'c', amount: 200 }, '2026-02')

    const trend = await wf.getCategoryTrend(['2026-01', '2026-02'], 'food')

    expect(trend.get('2026-01')).toBe(150)
    expect(trend.get('2026-02')).toBe(200)
  })

  it('returns 0 for months with no matching category', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction({ date: '01/10', type: 'expense', wallet: 'Default Wallet', category: 'transport', note: '', amount: 50 }, '2026-01')

    const trend = await wf.getCategoryTrend(['2026-01'], 'food')
    expect(trend.get('2026-01')).toBe(0)
  })
})

// ── walletHasTransactions ─────────────────────────────────────────────────────

describe('walletHasTransactions', () => {
  it('returns true when wallet appears in expense', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    expect(await wf.walletHasTransactions('Default Wallet')).toBe(true)
  })

  it('returns true when wallet appears as fromWallet in transfer', async () => {
    const { wf } = await makeWalletFile()
    const transfer: Transaction = { date: '04/01', type: 'transfer', fromWallet: 'Bank', toWallet: 'Cash', note: '', amount: 500 }
    await wf.writeTransaction(transfer, '2026-04')
    expect(await wf.walletHasTransactions('Bank')).toBe(true)
  })

  it('returns true when wallet appears as toWallet in transfer', async () => {
    const { wf } = await makeWalletFile()
    const transfer: Transaction = { date: '04/01', type: 'transfer', fromWallet: 'Bank', toWallet: 'Cash', note: '', amount: 500 }
    await wf.writeTransaction(transfer, '2026-04')
    expect(await wf.walletHasTransactions('Cash')).toBe(true)
  })

  it('returns false when wallet has no transactions', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    expect(await wf.walletHasTransactions('Other Wallet')).toBe(false)
  })

  it('returns false when no month files exist', async () => {
    const { wf } = await makeWalletFile()
    expect(await wf.walletHasTransactions('Default Wallet')).toBe(false)
  })
})

// ── getMonthSummaries ─────────────────────────────────────────────────────────

describe('getMonthSummaries', () => {
  it('returns summary for months that have files', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')                                                               // expense: 150
    const income: Transaction = { date: '03/01', type: 'income', wallet: 'Default Wallet', category: 'salary', note: '', amount: 5000 }
    await wf.writeTransaction(income, '2026-03')

    const summaries = await wf.getMonthSummaries(['2026-03', '2026-04'])

    expect(summaries.get('2026-04')?.expense).toBe(150)
    expect(summaries.get('2026-04')?.income).toBe(0)
    expect(summaries.get('2026-03')?.income).toBe(5000)
  })

  it('skips months with no file', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')

    const summaries = await wf.getMonthSummaries(['2026-03', '2026-04'])
    expect(summaries.has('2026-03')).toBe(false)
    expect(summaries.has('2026-04')).toBe(true)
  })
})

// ── getLocaleCashName (via loadConfig first-launch) ───────────────────────────

describe('getLocaleCashName', () => {
  beforeEach(() => {
    // @ts-expect-error window.moment is set in test setup
    window.moment = { locale: () => 'zh-TW' }
  })
  afterEach(() => {
    // @ts-expect-error
    window.moment = { locale: () => 'en' }
  })

  it('uses Chinese wallet name when locale is zh', async () => {
    const { app } = createMockApp()   // no config file → first launch
    const wf = new WalletFile(app)
    await wf.loadConfig()
    const config = wf.getConfig()
    expect(config.wallets[0].name).toBe('預設錢包')
    expect(config.defaultWallet).toBe('預設錢包')
  })
})

// ── findTransactionsByTag ─────────────────────────────────────────────────────

describe('findTransactionsByTag', () => {
  it('finds tagged transactions across months, oldest first, with their month', async () => {
    const config = {
      ...DEFAULT_CONFIG,
      folderName: 'Ledgers',
      wallets: [{ name: 'Bank', type: 'bank' as const, initialBalance: 0, status: 'active' as const, includeInNetAsset: true }],
    }
    const { app } = createMockApp({ '.penny-wallet.json': JSON.stringify(config) })
    const wf = new WalletFile(app)
    await wf.loadConfig()
    const tx = (date: string, note: string, tags?: string[]): Transaction =>
      ({ date, type: 'expense', wallet: 'Bank', category: 'food', note, amount: 10, tags })

    await wf.writeTransaction(tx('01/05', 'jan', ['follow_up']), '2026-01')
    await wf.writeTransaction(tx('01/20', 'jan untagged'), '2026-01')
    await wf.writeTransaction(tx('03/02', 'mar early', ['Follow-Up', 'work']), '2026-03')
    await wf.writeTransaction(tx('03/09', 'mar late', ['follow_up']), '2026-03')
    await wf.writeTransaction(tx('02/14', 'feb other tag', ['work']), '2026-02')

    const found = await wf.findTransactionsByTag('follow_up')
    expect(found.map(f => [f.yearMonth, f.tx.note])).toEqual([
      ['2026-01', 'jan'],
      ['2026-03', 'mar early'],
      ['2026-03', 'mar late'],
    ])
  })

  it('returns nothing for an empty tag', async () => {
    const { app } = createMockApp()
    const wf = new WalletFile(app)
    await wf.loadConfig()
    expect(await wf.findTransactionsByTag('  ')).toEqual([])
  })
})

// ── | in text, and content the plugin can't read ──────────────────────────────

describe('| in text', () => {
  const PATH = 'Ledgers/2026-04.md'
  const LINK = '[[Dinner|dinner out]]'

  it('survives saving, later saves, editing and deleting', async () => {
    const { wf, store } = await makeWalletFile()
    await wf.writeTransaction({ ...EXPENSE, note: LINK, budget: 'Food|Fun', tags: ['a|b'] }, '2026-04')
    expect(store.get(PATH)).toContain('[[Dinner\\|dinner out]]')
    await wf.writeTransaction({ ...EXPENSE, note: 'Other' }, '2026-04')

    const saved = (await wf.readMonth('2026-04')).find(tx => tx.note === LINK)!
    expect(saved).toMatchObject({ amount: 150, budget: 'Food|Fun', tags: ['a|b'] })

    await wf.updateTransaction(saved, '2026-04', { ...saved, amount: 90 }, '2026-04')
    const edited = (await wf.readMonth('2026-04')).find(tx => tx.note === LINK)!
    expect(edited.amount).toBe(90)
    await wf.deleteTransaction(edited, '2026-04')
    expect((await wf.readMonth('2026-04')).map(tx => tx.note)).toEqual(['Other'])
  })

  it.each([
    ['[[Dinner\\|dinner out]]', LINK],
    ['a || b |', 'a || b |'],
    ['ends in \\', 'ends in \\'],
    ['two\nlines', 'two lines'],
    ['  ', ''],
  ])('writes %j as one readable row', async (note, read) => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction({ ...EXPENSE, note }, '2026-04')
    expect((await wf.readMonth('2026-04')).map(tx => tx.note)).toEqual([read])
  })

  it("recognises a subscription's charge when its name has a |", async () => {
    const { wf } = await makeWalletFile()
    const charge = { ...EXPENSE, note: '[[TV\\|Streaming]]' }
    await wf.writeTransaction(charge, '2026-04')
    expect(hasMatchingCharge(await wf.readMonth('2026-04'), charge)).toBe(true)
  })
})

describe('saving a month file', () => {
  const PATH = 'Ledgers/2026-04.md'
  const BROKEN = '| 04/02 | expense | Default Wallet | - | - | food | [[Dinner|dinner out]] | - | 80 | - |'
  const TABLE = '| Date | Type | Wallet | From | To | Category | Note | Tags | Amount | CreatedAt | Budget |\n| ---- | :--- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'

  it('keeps unreadable rows, other text and other properties, however often it saves', async () => {
    const { wf, store } = await makeWalletFile({
      [PATH]: `---\nincome: 0\ntags:\n  - money\nexpense: 0\nnetAsset: 0\n---\n\n## April\n\nMy intro\n\n${TABLE}\n${BROKEN}\n\nMy thoughts\n\n- one\n`,
    })
    await wf.writeTransaction(EXPENSE, '2026-04')
    const once = store.get(PATH)!
    for (const kept of ['tags:\n  - money\n---', '## April\n\nMy intro\n\n| Date', `\n${BROKEN}\n\nMy thoughts\n\n- one\n`]) {
      expect(once).toContain(kept)
    }
    expect(once).not.toContain('| ---- |')
    expect(once).toContain('expense: 150')
    await wf.recalculateFrontmatter('2026-04')
    expect(store.get(PATH)).toBe(once)
  })

  it("keeps a note that has a month's name but no table", async () => {
    const { wf, store } = await makeWalletFile({ [PATH]: 'Just my plans\r\nfor April\r\n' })
    await wf.bootstrapFrontmatter()
    expect(store.get(PATH)).toContain('Just my plans\nfor April')
  })

  it('reports unreadable rows and rows below a gap', async () => {
    const lost = '| 04/03 | expense | Default Wallet | - | - | food | b | - | 20 | - |'
    const { wf } = await makeWalletFile({ [PATH]: `${TABLE}\n${BROKEN}\n\n${lost}\n\nText\n` })
    expect(await wf.validateAllData()).toEqual([{ type: 'unreadableRows', yearMonth: '2026-04', rows: [BROKEN, lost] }])
  })

  it('reports nothing for a normal file', async () => {
    const { wf } = await makeWalletFile()
    await wf.writeTransaction(EXPENSE, '2026-04')
    expect(await wf.validateAllData()).toEqual([])
  })
})
