import { App, TFile, normalizePath } from 'obsidian'
import {
  Transaction,
  TransactionType,
  WalletBalance,
  MonthSummary,
  PennyWalletConfig,
  PennyWalletOptions,
  DEFAULT_CONFIG,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TRANSFER_CATEGORIES,
} from '../types'
import { cellText, tagKey } from '../utils'
import type { FrontmatterIssue, UnreadableRowsIssue, ValidationIssue, DuplicateChargeIssue, Subscription } from '../types'
import { liveConfig, mergeStored, sameStored, stampChanges, toStored, type StoredConfig } from '../configMerge'
import { t } from '../i18n'

/** A row being edited or deleted is no longer in its month file, e.g. changed on another device. */
export class TransactionChangedError extends Error {
  constructor() {
    super(t('err.transactionChanged'))
    this.name = 'TransactionChangedError'
  }
}

const ROOT_CONFIG_PATH = normalizePath('.penny-wallet.json')
const TABLE_HEADER = `| Date | Type | Wallet | From | To | Category | Note | Tags | Amount | CreatedAt | Budget |
|------|------|--------|------|----|----------|------|------|--------|-----------|--------|`

/** Hidden built-in category keys, dropping anything that isn't a built-in key. */
function keepKnown(hidden: unknown, defaults: readonly string[]): string[] {
  if (!Array.isArray(hidden)) return []
  return (hidden as unknown[]).filter((k): k is string => typeof k === 'string' && defaults.includes(k))
}

// ─── Markdown Table Parsing ───────────────────────────────────────────────────

/** Text for one table cell: a | inside it is written \|, as Obsidian does. */
function toCell(text: string): string {
  return cellText(text).replace(/\|/g, '\\|')
}

export function parseRow(line: string): Transaction | null {
  // An escaped \| belongs to the cell's text
  const cols = line.split(/(?<!\\)\|/).map(cellText).filter((_, i, a) => i > 0 && i < a.length - 1)
  if (cols.length < 8 || cols.length > 11) return null
  const [date, type, wallet, fromWallet, toWallet, category, note] = cols
  if (!date || !type) return null

  let tagsStr: string | undefined
  let amountStr: string
  let createdAtStr: string | undefined
  let budgetStr: string | undefined

  if (cols.length === 8) {
    // old: no tags, no createdAt
    amountStr = cols[7]
  } else if (cols.length === 9) {
    // col[7] numeric → old format (amount, createdAt); non-numeric → tags present (no createdAt)
    if (/^-?\d+(\.\d+)?$/.test(cols[7])) {
      amountStr = cols[7]
      createdAtStr = cols[8]
    } else {
      tagsStr = cols[7]
      amountStr = cols[8]
    }
  } else {
    // 10 cols: date type wallet from to category note tags amount createdAt
    // 11 cols: ... + budget
    tagsStr = cols[7]
    amountStr = cols[8]
    createdAtStr = cols[9]
    budgetStr = cols[10]
  }

  const amount = parseFloat(amountStr)
  if (isNaN(amount)) return null

  // Legacy type mapping
  let txType = type as TransactionType
  let txCategory: string | undefined = category === '-' ? undefined : category
  if (type === 'payment' || type === 'repayment') {
    txType = 'transfer'
    txCategory = 'credit_card_payment'
  }

  return {
    date,
    type: txType,
    wallet:     wallet     === '-' ? undefined : wallet,
    fromWallet: fromWallet === '-' ? undefined : fromWallet,
    toWallet:   toWallet   === '-' ? undefined : toWallet,
    category:   txCategory,
    note:       note       === '-' ? '' : note,
    tags:       (tagsStr && tagsStr !== '-') ? tagsStr.split(',').filter(t => t.length > 0) : undefined,
    amount,
    createdAt:  (createdAtStr && createdAtStr !== '-') ? createdAtStr : undefined,
    ...(budgetStr && budgetStr !== '-' ? { budget: budgetStr } : {}),
  }
}

export function formatRow(tx: Transaction): string {
  const d = tx.date
  const type = tx.type
  const wallet = toCell(tx.wallet ?? '-')
  const from = toCell(tx.fromWallet ?? '-')
  const to = toCell(tx.toWallet ?? '-')
  const cat = toCell(tx.category ?? '-')
  const note = toCell(tx.note) || '-'
  const tags = tx.tags?.length ? toCell(tx.tags.join(',')) : '-'
  const amount = tx.amount
  const createdAt = tx.createdAt ?? '-'
  // Budget column is only written when set, so unbudgeted rows stay readable
  // by the original PennyWallet plugin (which rejects rows with > 10 columns).
  const budget = tx.budget ? ` ${toCell(tx.budget)} |` : ''
  return `| ${d} | ${type} | ${wallet} | ${from} | ${to} | ${cat} | ${note} | ${tags} | ${amount} | ${createdAt} |${budget}`
}

/** A month file taken apart, so that saving it keeps what isn't a readable row. */
export interface MonthParts {
  /** Properties other than the summary, as written. */
  properties: string[]
  /** Text between the properties and the table, heading included. */
  before: string
  transactions: Transaction[]
  /** Lines of the table that couldn't be read. */
  unreadable: string[]
  /** Text after the blank line that ends the table. */
  after: string
}

export function splitMonthFile(content: string): MonthParts {
  const lines = content.split(/\r?\n/)
  let properties: string[] = []
  let start = 0
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1)
    if (end !== -1) {
      properties = lines.slice(1, end).filter(l => l.trim() !== '' && !/^(income|expense|netAsset)\s*:/.test(l))
      start = end + 1
    }
  }

  // Match both English and Chinese table headers
  const header = lines.findIndex((l, i) => i >= start && /^\| (Date|日期)/.test(l.trim()))
  const transactions: Transaction[] = []
  const unreadable: string[] = []
  let i = header === -1 ? lines.length : header + 1
  // An empty line ends the table; stop parsing entirely
  for (; i < lines.length && lines[i].trim() !== ''; i++) {
    const line = lines[i].trim()
    if (/^\|[\s|:-]*$/.test(line)) continue  // the line under the header
    const tx = line.startsWith('|') ? parseRow(line) : null
    if (tx) transactions.push(tx)
    else unreadable.push(line)
  }
  return {
    properties,
    before: lines.slice(start, header === -1 ? undefined : header).join('\n').trim(),
    transactions,
    unreadable,
    after: lines.slice(i).join('\n').trim(),
  }
}

export function parseMonthFile(content: string): Transaction[] {
  return splitMonthFile(content).transactions
}

/** Lines that look like transactions but aren't counted: unreadable, or below a gap in the table. */
export function findUncountedRows(content: string): string[] {
  const { unreadable, after } = splitMonthFile(content)
  return [...unreadable, ...after.split('\n').filter(l => parseRow(l.trim()) !== null)]
}

export function parseFrontmatter(content: string): Partial<MonthSummary> {
  const match = content.match(/^---\n([\s\S]*?)\n---/)
  if (!match) return {}
  const fm: Record<string, number> = {}
  for (const line of match[1].split('\n')) {
    const [key, val] = line.split(':').map(s => s.trim())
    if (key && val) fm[key] = parseFloat(val)
  }
  return { income: fm['income'], expense: fm['expense'], netAsset: fm['netAsset'] }
}

export function buildMonthContent(
  yearMonth: string,
  transactions: Transaction[],
  summary: MonthSummary,
  kept?: Omit<MonthParts, 'transactions'>,
): string {
  const properties = (kept?.properties ?? []).map(l => `${l}\n`).join('')
  const frontmatter = `---\nincome: ${summary.income}\nexpense: ${summary.expense}\nnetAsset: ${summary.netAsset}\n${properties}---\n`
  const heading = `\n${kept?.before || `## ${yearMonth}`}\n\n`
  const rows = [...transactions.map(formatRow), ...(kept?.unreadable ?? [])].join('\n')
  const after = kept?.after ? `\n${kept.after}\n` : ''
  return frontmatter + heading + TABLE_HEADER + (rows ? '\n' + rows : '') + '\n' + after
}

// ─── Validation Helpers (pure functions) ─────────────────────────────────────

export function detectFrontmatterIssues(
  yearMonth: string,
  transactions: Transaction[],
  stored: { income: number; expense: number },
): FrontmatterIssue[] {
  let actualIncome = 0
  let actualExpense = 0
  for (const tx of transactions) {
    if (tx.type === 'income') actualIncome += tx.amount
    else if (tx.type === 'expense') actualExpense += tx.amount
  }
  if (actualIncome === stored.income && actualExpense === stored.expense) return []
  return [{
    type: 'frontmatter',
    yearMonth,
    storedIncome: stored.income,
    storedExpense: stored.expense,
    actualIncome,
    actualExpense,
  }]
}

/**
 * Subscription charges recorded more than once: expenses on the same date whose
 * note is the same subscription's name (any amount). Only flagged, never removed.
 */
export function detectDuplicateCharges(
  monthData: Map<string, Transaction[]>,
  subscriptions: readonly Subscription[],
): DuplicateChargeIssue[] {
  const names = new Set(subscriptions.map(s => cellText(s.name)))
  const issues: DuplicateChargeIssue[] = []
  for (const [yearMonth, txs] of [...monthData].sort(([a], [b]) => a.localeCompare(b))) {
    const groups = new Map<string, Transaction[]>()
    for (const tx of txs) {
      if (tx.type !== 'expense' || !names.has(tx.note)) continue
      const key = `${tx.date}\u0000${tx.note}`
      groups.set(key, [...(groups.get(key) ?? []), tx])
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue
      issues.push({ type: 'duplicateCharge', yearMonth, date: group[0].date, name: group[0].note, transactions: group })
    }
  }
  return issues
}

// ─── WalletFile class ─────────────────────────────────────────────────────────

function txDateOrder(a: Transaction, b: Transaction): number {
  const d = a.date.localeCompare(b.date)
  return d !== 0 ? d : (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
}

/**
 * Where settings are persisted; the plugin passes its loadData/saveData (data.json).
 * The backup is this device's own copy of the last merged settings (not synced),
 * so edits that only this device's memory held survive a restart after Sync
 * replaced data.json with another device's older copy.
 */
export interface ConfigStore {
  load(): Promise<unknown>
  save(config: StoredConfig): Promise<void>
  loadBackup?(): unknown
  saveBackup?(config: StoredConfig): void
}

export class WalletFile {
  private app: App
  private configStore: ConfigStore | null
  private config: PennyWalletConfig = { ...DEFAULT_CONFIG }
  /** The last saved or merged copy, with edit times and tombstones (see configMerge). */
  private stored: StoredConfig = toStored(DEFAULT_CONFIG)
  private configQueue: Promise<unknown> = Promise.resolve()
  private createdDefaultConfigOnLastLoad = false

  /** Without a store, settings live in the legacy .penny-wallet.json (used by tests). */
  constructor(app: App, configStore: ConfigStore | null = null) {
    this.app = app
    this.configStore = configStore
  }

  get folderName(): string {
    return this.config.folderName
  }

  // ── Config ──────────────────────────────────────────────────────────────────

  async loadConfig(): Promise<PennyWalletConfig> {
    this.createdDefaultConfigOnLastLoad = false

    // 1. Plugin data (data.json) — the synced location — merged with this
    //    device's backup of the last merged copy.
    if (this.configStore) {
      const disk = await this.readStored()
      if (disk) {
        const backup = this.readBackup()
        const merged = backup ? mergeStored(disk, backup) : disk
        this.adopt(merged)
        if (!sameStored(merged, disk)) await this.writeStored(merged)
        return this.config
      }
    }

    // 2. Legacy .penny-wallet.json at the vault root. Obsidian Sync skips dotfiles,
    //    so with a config store this is migrated into plugin data once.
    const legacy = await this.readLegacyConfig()
    if (legacy !== null) {
      if (legacy === 'malformed') {
        this.adopt(toStored(DEFAULT_CONFIG))
        return this.config
      }
      this.adopt(this.normalizeStored(legacy))
      if (this.configStore) await this.writeStored(this.stored)
      return this.config
    }

    // 3. Truly first launch: locale-aware defaults. With a config store they are
    //    not saved until something is edited: on a new device whose data.json
    //    hasn't synced in yet, a saved default copy could replace the real one.
    await this.ensureFolder()
    const cashName = this.getLocaleCashName()
    this.adopt(toStored({
      ...DEFAULT_CONFIG,
      wallets: [{ ...DEFAULT_CONFIG.wallets[0], name: cashName }],
      defaultWallet: cashName,
    }))
    if (!this.configStore) await this.writeStored(this.stored)
    this.createdDefaultConfigOnLastLoad = true
    return this.config
  }

  /** A stored copy from data.json or the legacy file, normalized like any loaded config. */
  private normalizeStored(raw: unknown): StoredConfig {
    return toStored(this.fromParsed(raw as Partial<PennyWalletConfig>) as unknown as StoredConfig)
  }

  /** What is saved now, or null if nothing (or nothing readable) is. */
  private async readStored(): Promise<StoredConfig | null> {
    if (this.configStore) {
      const raw = await this.configStore.load()
      return raw && typeof raw === 'object' && Object.keys(raw).length > 0 ? this.normalizeStored(raw) : null
    }
    const legacy = await this.readLegacyConfig()
    return legacy && legacy !== 'malformed' ? this.normalizeStored(legacy) : null
  }

  private readBackup(): StoredConfig | null {
    try {
      const raw = this.configStore?.loadBackup?.()
      return raw && typeof raw === 'object' && Object.keys(raw).length > 0 ? this.normalizeStored(raw) : null
    } catch {
      return null
    }
  }

  private async writeStored(stored: StoredConfig): Promise<void> {
    if (this.configStore) {
      await this.configStore.save(stored)
      return
    }
    await this.vaultWrite(ROOT_CONFIG_PATH, JSON.stringify(stored, null, 2), true)
  }

  private adopt(stored: StoredConfig): void {
    this.stored = stored
    this.config = liveConfig(stored)
    try { this.configStore?.saveBackup?.(stored) } catch { /* backup is best effort */ }
  }

  private fromParsed(parsed: Partial<PennyWalletConfig>): PennyWalletConfig {
    const config = { ...DEFAULT_CONFIG, ...parsed, options: this.normalizeOptions(parsed) }
    // 0.0.31–0.0.34 defaulted to the misspelled "follow-up"; the real tag is follow_up.
    if (config.chartExcludedTags?.length === 1 && config.chartExcludedTags[0] === 'follow-up') {
      config.chartExcludedTags = ['follow_up']
    }
    return config
  }

  /** Parsed legacy config, 'malformed' if it exists but isn't valid JSON, null if absent. */
  private async readLegacyConfig(): Promise<Partial<PennyWalletConfig> | 'malformed' | null> {
    const path = ROOT_CONFIG_PATH
    let raw: string
    const file = this.app.vault.getFileByPath(path)
    if (file) {
      raw = await this.app.vault.read(file)
    } else {
      // Root dotfiles may be omitted from Obsidian's vault index; adapter access keeps existing configs readable.
      if (!(await this.app.vault.adapter.exists(path))) return null
      raw = await this.app.vault.adapter.read(path)
    }
    try {
      return JSON.parse(raw) as Partial<PennyWalletConfig>
    } catch {
      return 'malformed'
    }
  }

  didCreateDefaultConfigOnLastLoad(): boolean {
    return this.createdDefaultConfigOnLastLoad
  }

  updateHiddenCategories(type: 'expense' | 'income' | 'transfer', hidden: string[]): void {
    const { options } = this.config
    this.config = {
      ...this.config,
      options: {
        ...options,
        categories: {
          ...options.categories,
          [type]: { ...options.categories[type], hidden },
        },
      },
    }
  }

  updateCustomCategories(type: 'expense' | 'income' | 'transfer', custom: string[]): void {
    const { options } = this.config
    this.config = {
      ...this.config,
      options: {
        ...options,
        categories: {
          ...options.categories,
          [type]: { ...options.categories[type], custom },
        },
      },
    }
  }

  private normalizeOptions(parsed: Partial<PennyWalletConfig>): PennyWalletOptions {
    const p = parsed.options
    return {
      types: {
        default: ['expense', 'income', 'transfer'],
        custom: p?.types?.custom ?? [],
      },
      categories: {
        expense:  { default: [...DEFAULT_EXPENSE_CATEGORIES],  custom: p?.categories?.expense?.custom  ?? [],
          hidden: keepKnown(p?.categories?.expense?.hidden, DEFAULT_EXPENSE_CATEGORIES) },
        income:   { default: [...DEFAULT_INCOME_CATEGORIES],   custom: p?.categories?.income?.custom   ?? [],
          hidden: keepKnown(p?.categories?.income?.hidden, DEFAULT_INCOME_CATEGORIES) },
        transfer: { default: [...DEFAULT_TRANSFER_CATEGORIES], custom: (p?.categories as Record<string, { custom?: string[] }>)?.['transfer']?.custom ?? [],
          hidden: keepKnown((p?.categories as Record<string, { hidden?: string[] }>)?.['transfer']?.hidden, DEFAULT_TRANSFER_CATEGORIES) },
      },
    }
  }

  private mergeTags(newTags: string[]): void {
    if (!newTags.length) return
    const existing = new Set(this.config.tags)
    for (const tag of newTags) {
      existing.add(tag)
    }
    this.config = { ...this.config, tags: [...existing].sort() }
  }

  async addTag(name: string): Promise<{ ok: true } | { ok: false, reason: 'empty' | 'duplicate' }> {
    const trimmed = name.trim().replace(/^#/, '').trim()
    if (!trimmed) return { ok: false, reason: 'empty' }
    if (this.config.tags.includes(trimmed)) return { ok: false, reason: 'duplicate' }
    this.config = { ...this.config, tags: [...this.config.tags, trimmed].sort() }
    await this.saveConfig()
    return { ok: true }
  }

  /**
   * Remove a tag from the saved tag list (the suggestions). Transactions that
   * use it keep it; using it again adds it back.
   */
  async removeTag(name: string): Promise<void> {
    this.config = { ...this.config, tags: this.config.tags.filter(tag => tag !== name) }
    await this.saveConfig()
  }

  /**
   * Saves the config: stamps what changed since the last save, reads what is
   * saved now (another device's copy may have synced in), merges the two per
   * entry, and writes the result if it differs from what is saved.
   */
  saveConfig(): Promise<void> {
    return this.syncConfig()
  }

  /**
   * After data.json changed on disk (synced from another device): merges it with
   * this device's settings instead of replacing them, and saves the result if it
   * differs, so this device's newer edits aren't lost to an older copy.
   */
  reconcileConfig(): Promise<void> {
    return this.syncConfig()
  }

  private syncConfig(): Promise<void> {
    const run = this.configQueue.then(async () => {
      const start = this.config
      const local = stampChanges(this.stored, start, Date.now())
      const disk = await this.readStored()
      let merged = disk ? mergeStored(local, disk) : local
      if (!disk || !sameStored(merged, disk)) await this.writeStored(merged)
      // Edited while this ran: keep that edit (the save that follows it writes it).
      if (this.config !== start) merged = mergeStored(merged, stampChanges(local, this.config, Date.now()))
      this.adopt(merged)
    })
    this.configQueue = run.catch(() => undefined)
    return run
  }

  getConfig(): PennyWalletConfig {
    return this.config
  }

  updateConfig(patch: Partial<PennyWalletConfig>): void {
    this.config = { ...this.config, ...patch }
  }

  // ── Month file helpers ───────────────────────────────────────────────────────

  monthFilePath(yearMonth: string): string {
    return normalizePath(`${this.config.folderName}/${yearMonth}.md`)
  }

  // List month files within the plugin folder only (avoids enumerating the whole vault).
  private listMonthFiles(): TFile[] {
    const folder = this.app.vault.getFolderByPath(this.config.folderName)
    if (!folder) return []
    return folder.children.filter((f): f is TFile =>
      f instanceof TFile &&
      f.extension === 'md' &&
      /^\d{4}-\d{2}$/.test(f.basename),
    )
  }

  private async ensureFolder(): Promise<void> {
    const folder = this.config.folderName
    if (!this.app.vault.getFolderByPath(folder)) {
      try {
        await this.app.vault.createFolder(folder)
      } catch (e: unknown) {
        // Ignore "Folder already exists" error from race condition
        if (!(e instanceof Error) || !e.message?.includes('already exists')) {
          throw e
        }
      }
    }
  }

  private async readMonthFile(yearMonth: string): Promise<string | null> {
    const path = this.monthFilePath(yearMonth)
    const file = this.app.vault.getFileByPath(path)
    if (file) {
      return await this.app.vault.read(file)
    }
    return null
  }

  /**
   * Edits a month file in one step against its current content (vault.process),
   * so rows that Sync wrote in meanwhile are kept. `edit` gets the month's rows
   * and returns the new rows, or null to leave the file as it is. Everything else
   * in the file, unreadable rows included, is kept. It must not
   * have side effects other than recording what it saw: it can run twice.
   */
  private async modifyMonth(yearMonth: string, edit: (transactions: Transaction[]) => Transaction[] | null): Promise<void> {
    const apply = (data: string): string => {
      const { transactions, ...kept } = splitMonthFile(data)
      const updated = edit(transactions)
      return updated === null ? data : buildMonthContent(yearMonth, updated, this.computeSummary(updated), kept)
    }
    const path = this.monthFilePath(yearMonth)
    const file = this.app.vault.getFileByPath(path)
    if (file) {
      await this.app.vault.process(file, apply)
      return
    }
    const content = apply('')
    if (!content) return
    await this.ensureFolder()
    try {
      await this.app.vault.create(path, content)
    } catch (e: unknown) {
      if (!(e instanceof Error) || !e.message?.includes('already exists')) throw e
      const retryFile = this.app.vault.getFileByPath(path)
      if (retryFile) await this.app.vault.process(retryFile, apply)
    }
  }

  private async vaultWrite(path: string, content: string, adapterFallback = false): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (file) {
      await this.app.vault.process(file, () => content)
      return
    }
    try {
      await this.app.vault.create(path, content)
    } catch (e: unknown) {
      if (!(e instanceof Error) || !e.message?.includes('already exists')) throw e
      const retryFile = this.app.vault.getFileByPath(path)
      if (retryFile) {
        await this.app.vault.process(retryFile, () => content)
      } else if (adapterFallback) {
        await this.app.vault.adapter.write(path, content)
      }
    }
  }

  // ── Read Transactions ────────────────────────────────────────────────────────

  async readMonth(yearMonth: string): Promise<Transaction[]> {
    const content = await this.readMonthFile(yearMonth)
    if (!content) return []
    return parseMonthFile(content)
  }

  /** Every transaction of a calendar year ("yyyy"), for yearly budgets. */
  async readYear(year: string): Promise<Transaction[]> {
    const months = this.getAllYearMonths().filter(ym => ym.startsWith(`${year}-`))
    return (await Promise.all(months.map(ym => this.readMonth(ym)))).flat()
  }

  async readMonthSummary(yearMonth: string): Promise<MonthSummary | null> {
    const content = await this.readMonthFile(yearMonth)
    if (!content) return null
    const fm = parseFrontmatter(content)
    if (fm.income === undefined || fm.expense === undefined || fm.netAsset === undefined) return null
    return { income: fm.income, expense: fm.expense, netAsset: fm.netAsset }
  }

  // ── Write / Edit / Delete ────────────────────────────────────────────────────

  /**
   * Write a new transaction. `tx.date` must be "MM/DD" format.
   * `yearMonth` is "yyyy-mm".
   */
  async writeTransaction(tx: Transaction, yearMonth: string): Promise<void> {
    const added = { ...tx, createdAt: tx.createdAt ?? new Date().toISOString() }
    await this.modifyMonth(yearMonth, transactions => [...transactions, added].sort(txDateOrder))
    if (tx.tags?.length) {
      this.mergeTags(tx.tags)
      await this.saveConfig()
    }
  }

  /**
   * Writes `tx` unless `isPresent` finds it among the month's rows, checked in the
   * same step as the write. Returns whether it was written.
   */
  async writeTransactionIfAbsent(
    tx: Transaction,
    yearMonth: string,
    isPresent: (transactions: Transaction[]) => boolean,
  ): Promise<boolean> {
    const added = { ...tx, createdAt: tx.createdAt ?? new Date().toISOString() }
    let written = false
    await this.modifyMonth(yearMonth, transactions => {
      written = !isPresent(transactions)
      return written ? [...transactions, added].sort(txDateOrder) : null
    })
    if (written && tx.tags?.length) {
      this.mergeTags(tx.tags)
      await this.saveConfig()
    }
    return written
  }

  /**
   * Update an existing transaction. Handles cross-month moves automatically.
   * `oldYearMonth` and `newYearMonth` are "yyyy-mm".
   */
  async updateTransaction(
    oldTx: Transaction,
    oldYearMonth: string,
    newTx: Transaction,
    newYearMonth: string,
  ): Promise<void> {
    if (oldYearMonth === newYearMonth) {
      // Same month: replace in-place
      const replacement = { ...newTx, createdAt: newTx.createdAt ?? oldTx.createdAt ?? new Date().toISOString() }
      let found = false
      await this.modifyMonth(oldYearMonth, transactions => {
        const idx = this.findTransactionIndex(transactions, oldTx)
        found = idx !== -1
        if (!found) return null
        const updated = [...transactions]
        updated[idx] = replacement
        return updated.sort(txDateOrder)
      })
      if (!found) throw new TransactionChangedError()
      if (newTx.tags?.length) {
        this.mergeTags(newTx.tags)
        await this.saveConfig()
      }
    } else {
      // Cross-month: delete from old (throws if it's gone), then insert into new
      await this.deleteTransactionFromMonth(oldTx, oldYearMonth)
      await this.writeTransaction(newTx, newYearMonth)
    }
  }

  async deleteTransaction(tx: Transaction, yearMonth: string): Promise<void> {
    await this.deleteTransactionFromMonth(tx, yearMonth)
  }

  async renameBudgetInTransactions(oldName: string, newName: string): Promise<void> {
    const months = this.getAllYearMonths()
    await Promise.all(months.map(ym => this.modifyMonth(ym, transactions => {
      if (!transactions.some(tx => tx.budget === oldName)) return null
      return transactions.map(tx => tx.budget === oldName ? { ...tx, budget: newName } : tx)
    })))
  }

  async renameWalletInTransactions(oldName: string, newName: string): Promise<void> {
    const months = this.getAllYearMonths()
    await Promise.all(months.map(ym => this.modifyMonth(ym, transactions => {
      const updated = transactions.map(tx => ({
        ...tx,
        wallet:     tx.wallet     === oldName ? newName : tx.wallet,
        fromWallet: tx.fromWallet === oldName ? newName : tx.fromWallet,
        toWallet:   tx.toWallet   === oldName ? newName : tx.toWallet,
      }))
      const hasChange = updated.some((tx, i) =>
        tx.wallet !== transactions[i].wallet ||
        tx.fromWallet !== transactions[i].fromWallet ||
        tx.toWallet !== transactions[i].toWallet,
      )
      return hasChange ? updated : null
    })))
  }

  private async deleteTransactionFromMonth(tx: Transaction, yearMonth: string): Promise<void> {
    let found = false
    await this.modifyMonth(yearMonth, transactions => {
      const idx = this.findTransactionIndex(transactions, tx)
      found = idx !== -1
      return found ? transactions.filter((_, i) => i !== idx) : null
    })
    if (!found) throw new TransactionChangedError()
  }

  private findTransactionIndex(transactions: Transaction[], target: Transaction): number {
    return transactions.findIndex(tx =>
      tx.date === target.date &&
      tx.type === target.type &&
      tx.amount === target.amount &&
      tx.note === target.note &&
      (tx.wallet ?? '') === (target.wallet ?? '') &&
      (tx.fromWallet ?? '') === (target.fromWallet ?? '') &&
      (tx.toWallet ?? '') === (target.toWallet ?? '') &&
      (tx.category ?? '') === (target.category ?? '') &&
      (tx.tags ?? []).join(',') === (target.tags ?? []).join(',') &&
      (tx.budget ?? '') === (target.budget ?? '') &&
      (tx.createdAt === undefined || target.createdAt === undefined || tx.createdAt === target.createdAt),
    )
  }

  // ── Frontmatter Cache ────────────────────────────────────────────────────────

  /**
   * On plugin load: only recalculate months that are missing frontmatter.
   */
  async bootstrapFrontmatter(): Promise<void> {
    const files = this.listMonthFiles()
    if (files.length === 0) return

    for (const file of files) {
      const content = await this.app.vault.read(file)
      const fm = parseFrontmatter(content)
      if (fm.netAsset === undefined) {
        const yearMonth = file.basename
        await this.recalculateFrontmatter(yearMonth)
      }
    }
  }

  /**
   * Recompute income/expense/netAsset for a given month and persist to frontmatter.
   */
  async recalculateFrontmatter(yearMonth: string): Promise<void> {
    if (!this.app.vault.getFileByPath(this.monthFilePath(yearMonth))) return
    await this.modifyMonth(yearMonth, transactions => transactions)
  }

  // ── Data Validation ──────────────────────────────────────────────────────────

  async validateAllData(): Promise<ValidationIssue[]> {
    const issues: ValidationIssue[] = []
    const files = this.listMonthFiles()

    const monthData = new Map<string, Transaction[]>()

    for (const file of files) {
      const content = await this.app.vault.read(file)
      const ym = file.basename
      const transactions = parseMonthFile(content)
      monthData.set(ym, transactions)

      const rows = findUncountedRows(content)
      if (rows.length > 0) issues.push({ type: 'unreadableRows', yearMonth: ym, rows } satisfies UnreadableRowsIssue)

      const fm = parseFrontmatter(content)
      if (fm.income !== undefined && fm.expense !== undefined && fm.netAsset !== undefined) {
        const fmIssues = detectFrontmatterIssues(ym, transactions, {
          income: fm.income,
          expense: fm.expense,
        })
        issues.push(...fmIssues)
      }
    }

    issues.push(...detectDuplicateCharges(monthData, this.config.subscriptions ?? []))

    return issues
  }

  // ── Net Asset & Wallet Balance Calculation ────────────────────────────────────

  /**
   * Compute the current balance of every wallet across all available months.
   */
  async calculateAllWalletBalances(): Promise<WalletBalance[]> {
    const { balances } = await this.calculateWalletData()
    return balances
  }

  async calculateWalletData(): Promise<{ balances: WalletBalance[]; walletsWithTransactions: Set<string> }> {
    const allMonths = this.getAllYearMonths()
    const monthTransactions = await Promise.all(allMonths.map(ym => this.readMonth(ym)))
    const allTransactions: Transaction[] = []
    for (const txs of monthTransactions) allTransactions.push(...txs)

    const walletsWithTransactions = new Set<string>()
    for (const tx of allTransactions) {
      if (tx.wallet)      walletsWithTransactions.add(tx.wallet)
      if (tx.fromWallet)  walletsWithTransactions.add(tx.fromWallet)
      if (tx.toWallet)    walletsWithTransactions.add(tx.toWallet)
    }

    return { balances: this.computeWalletBalances(allTransactions), walletsWithTransactions }
  }

  computeWalletBalances(transactions: Transaction[]): WalletBalance[] {
    const { wallets } = this.config

    const balanceMap = new Map<string, number>()
    for (const w of wallets) {
      balanceMap.set(w.name, w.initialBalance)
    }

    for (const tx of transactions) {
      this.applyTxToBalanceMap(tx, balanceMap)
    }

    return wallets.map(w => ({
      wallet: w,
      balance: balanceMap.get(w.name) ?? w.initialBalance,
    }))
  }

  computeNetAsset(walletBalances: WalletBalance[]): number {
    let net = 0
    for (const { wallet, balance } of walletBalances) {
      if (!wallet.includeInNetAsset) continue
      if (wallet.type === 'creditCard') {
        net -= balance  // creditCard balance = outstanding debt
      } else {
        net += balance
      }
    }
    return net
  }

  // ── Summary for a single month ───────────────────────────────────────────────

  computeSummary(transactions: Transaction[]): MonthSummary {
    let income = 0
    let expense = 0
    for (const tx of transactions) {
      if (tx.type === 'income') income += tx.amount
      if (tx.type === 'expense') expense += tx.amount
    }
    // netAsset in monthly frontmatter = approximation; Dashboard re-computes from walletBalances
    return { income, expense, netAsset: 0 }
  }

  /** Group transactions by category for pie chart */
  groupByCategory(transactions: Transaction[], type: 'expense' | 'income'): Map<string, number> {
    const map = new Map<string, number>()
    for (const tx of transactions) {
      if (tx.type !== type) continue
      const key = tx.category ?? ''
      map.set(key, (map.get(key) ?? 0) + tx.amount)
    }
    return map
  }

  /**
   * Expense totals per tag ('' = untagged). A transaction with several tags
   * counts in full toward each, so slices can add up to more than total
   * spending. Tags whose refunds outweigh spending (total <= 0) are dropped.
   * `excluded` tags (matched with tagKey) are ignored; an expense whose only
   * tags are excluded is left out. Only expenses with no tags are untagged.
   */
  groupExpensesByTag(transactions: Transaction[], excluded: readonly string[] = []): Map<string, number> {
    const skip = new Set(excluded.map(tagKey))
    const map = new Map<string, number>()
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue
      const all = tx.tags ?? []
      const kept = all.filter(tag => !skip.has(tagKey(tag)))
      if (all.length && !kept.length) continue
      const tags = kept.length ? kept : ['']
      for (const tag of new Set(tags)) map.set(tag, (map.get(tag) ?? 0) + tx.amount)
    }
    for (const [tag, total] of map) if (total <= 0) map.delete(tag)
    return map
  }

  /**
   * Every transaction carrying `tag` (matched with tagKey), across all months,
   * oldest first, with the month it lives in (needed to edit it).
   */
  async findTransactionsByTag(tag: string): Promise<{ tx: Transaction; yearMonth: string }[]> {
    const key = tagKey(tag)
    if (!key) return []
    const months = this.getAllYearMonths()
    const perMonth = await Promise.all(months.map(async ym => ({ ym, txs: await this.readMonth(ym) })))
    const found: { tx: Transaction; yearMonth: string }[] = []
    for (const { ym, txs } of perMonth) {
      for (const tx of txs) {
        // Spending only: income and transfer rows from before aren't listed
        if (tx.type === 'expense' && tx.tags?.some(t => tagKey(t) === key)) found.push({ tx, yearMonth: ym })
      }
    }
    return found.sort((a, b) =>
      a.yearMonth.localeCompare(b.yearMonth)
      || a.tx.date.localeCompare(b.tx.date)
      || (a.tx.createdAt ?? '').localeCompare(b.tx.createdAt ?? ''))
  }

  /** Per-wallet balance at each target month end — cash + bank only */
  async getWalletBalanceTrend(targetMonths: string[]): Promise<Map<string, Map<string, number>>> {
    const trackedWallets = this.config.wallets.filter(
      w => w.status === 'active' && (w.type === 'cash' || w.type === 'bank')
    )
    const allAvailableMonths = this.getAllYearMonths()
    const lastTarget = targetMonths[targetMonths.length - 1]
    const relevantMonths = allAvailableMonths.filter(m => m <= lastTarget).sort()
    const monthTransactions = await Promise.all(relevantMonths.map(ym => this.readMonth(ym)))

    const balanceMap = new Map<string, number>()
    for (const w of this.config.wallets) balanceMap.set(w.name, w.initialBalance)

    // result: walletName → (yearMonth → balance)
    const result = new Map<string, Map<string, number>>()
    for (const w of trackedWallets) result.set(w.name, new Map())

    for (let i = 0; i < relevantMonths.length; i++) {
      for (const tx of monthTransactions[i]) this.applyTxToBalanceMap(tx, balanceMap)
      if (targetMonths.includes(relevantMonths[i])) {
        for (const w of trackedWallets) {
          result.get(w.name)!.set(relevantMonths[i], balanceMap.get(w.name) ?? 0)
        }
      }
    }

    return result
  }

  async getCategoryTrend(yearMonths: string[], category: string): Promise<Map<string, number>> {
    const allTxs = await Promise.all(yearMonths.map(ym => this.readMonth(ym)))
    const result = new Map<string, number>()
    yearMonths.forEach((ym, i) => {
      const total = allTxs[i]
        .filter(tx => tx.category === category)
        .reduce((sum, tx) => sum + tx.amount, 0)
      result.set(ym, total)
    })
    return result
  }

  // ── Utility ──────────────────────────────────────────────────────────────────

  /** Check if a wallet name is used in any transaction */
  async walletHasTransactions(walletName: string): Promise<boolean> {
    const months = this.getAllYearMonths()
    for (const ym of months) {
      const txs = await this.readMonth(ym)
      const found = txs.some(tx =>
        tx.wallet === walletName ||
        tx.fromWallet === walletName ||
        tx.toWallet === walletName,
      )
      if (found) return true
    }
    return false
  }

  getAllYearMonths(): string[] {
    return this.listMonthFiles().map((f: TFile) => f.basename).sort()
  }

  /** Get all month summaries for trend view (reads frontmatter only) */
  async getMonthSummaries(yearMonths: string[]): Promise<Map<string, MonthSummary>> {
    const result = new Map<string, MonthSummary>()
    for (const ym of yearMonths) {
      const summary = await this.readMonthSummary(ym)
      if (summary) result.set(ym, summary)
    }
    return result
  }

  async getNetAssetTimeline(targetMonths: string[]): Promise<Map<string, number>> {
    const allAvailableMonths = this.getAllYearMonths()
    const lastTarget = targetMonths[targetMonths.length - 1]
    const relevantMonths = allAvailableMonths.filter(m => m <= lastTarget).sort()

    const monthTransactions = await Promise.all(relevantMonths.map(ym => this.readMonth(ym)))

    // Seed the balance map from each wallet's initialBalance
    const balanceMap = new Map<string, number>()
    for (const w of this.config.wallets) {
      balanceMap.set(w.name, w.initialBalance)
    }

    const result = new Map<string, number>()

    for (let i = 0; i < relevantMonths.length; i++) {
      for (const tx of monthTransactions[i]) {
        this.applyTxToBalanceMap(tx, balanceMap)
      }
      if (targetMonths.includes(relevantMonths[i])) {
        result.set(relevantMonths[i], this.computeNetAssetFromMap(balanceMap))
      }
    }

    return result
  }

  private applyTxToBalanceMap(tx: Transaction, map: Map<string, number>): void {
    const walletType = (name: string) => this.config.wallets.find(w => w.name === name)?.type
    switch (tx.type) {
      case 'expense':
        if (tx.wallet && map.has(tx.wallet)) {
          const delta = walletType(tx.wallet) === 'creditCard' ? tx.amount : -tx.amount
          map.set(tx.wallet, (map.get(tx.wallet) ?? 0) + delta)
        }
        break
      case 'income':
        if (tx.wallet && map.has(tx.wallet)) {
          map.set(tx.wallet, (map.get(tx.wallet) ?? 0) + tx.amount)
        }
        break
      case 'transfer':
        if (tx.category === 'credit_card_payment') {
          if (tx.fromWallet && map.has(tx.fromWallet))
            map.set(tx.fromWallet, (map.get(tx.fromWallet) ?? 0) - tx.amount)
          if (tx.toWallet && map.has(tx.toWallet))
            map.set(tx.toWallet, (map.get(tx.toWallet) ?? 0) - tx.amount)
        } else {
          if (tx.fromWallet && map.has(tx.fromWallet))
            map.set(tx.fromWallet, (map.get(tx.fromWallet) ?? 0) - tx.amount)
          if (tx.toWallet && map.has(tx.toWallet))
            map.set(tx.toWallet, (map.get(tx.toWallet) ?? 0) + tx.amount)
        }
        break
    }
  }

  private computeNetAssetFromMap(map: Map<string, number>): number {
    let net = 0
    for (const w of this.config.wallets) {
      if (!w.includeInNetAsset) continue
      const balance = map.get(w.name) ?? 0
      net += w.type === 'creditCard' ? -balance : balance
    }
    return net
  }

  private getLocaleCashName(): string {
    try {
      const lang = (window as Window & { moment?: { locale?: () => string } }).moment?.locale?.() ?? ''
      if (lang.startsWith('zh')) return '預設錢包'
    } catch { /* ignore */ }
    return 'Default Wallet'
  }

}
