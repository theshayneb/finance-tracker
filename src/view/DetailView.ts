import { Events, ItemView, Platform, ViewStateResult, WorkspaceLeaf } from 'obsidian'
import { WalletFile } from '../io/WalletFile'
import { openFilterSheet } from '../modal/BottomSheetPicker'
import { t, tn, translateCategory } from '../i18n'
import { Transaction } from '../types'
import { currentYearMonth, formatAmount } from '../utils'
import { renderSharedHeader } from './SharedHeader'
import { openTransactionEditor, renderNoteWithLinks, renderTransactionRow } from './txShared'

export const DETAIL_VIEW_TYPE = 'penny-wallet-mod-detail'

export class DetailView extends ItemView {
  private walletFile: WalletFile
  private currentYearMonth: string
  private filterCategories: Set<string> = new Set()       // empty = all
  private filterDateFrom: string | null = null            // YYYY-MM-DD; null = no lower bound
  private filterDateTo: string | null = null              // YYYY-MM-DD; null = no upper bound
  private filterSearch: string = ''
  private filterBudget: string | null = null                // set from the overview's budget card
  private filterTag: string | null = null                   // set from the overview's tag chart
  private filterUntagged = false                            // the tag chart's "Untagged" slice
  private wholeYear = false                                 // the whole year of currentYearMonth (yearly budgets)
  private catPanelOpen: boolean = false

  private viewportCleanup: (() => void) | undefined

  // Refs for lightweight list updates (search)
  private cachedTransactions: Transaction[] = []
  private cachedMonthOf = new Map<Transaction, string>()   // each cached row's month ("yyyy-mm")
  private cachedDp: 0 | 2 = 0
  private listEl: HTMLElement | null = null
  private listWrapEl: HTMLElement | null = null
  private subtotalEl: HTMLElement | null = null

  constructor(leaf: WorkspaceLeaf, walletFile: WalletFile) {
    super(leaf)
    this.walletFile = walletFile
    this.currentYearMonth = currentYearMonth()
  }

  getViewType() { return DETAIL_VIEW_TYPE }
  getDisplayText() { return t('detail.title') }
  getIcon() { return 'wallet' }

  async setState(state: Record<string, unknown>, result: ViewStateResult) {
    if (state?.resetFilters) {
      this.filterCategories.clear()
      this.filterDateFrom = null
      this.filterDateTo = null
      this.filterSearch = ''
      this.filterBudget = null
      this.filterTag = null
      this.filterUntagged = false
      this.wholeYear = false
    }
    if (state?.yearMonth) this.currentYearMonth = state.yearMonth as string
    if (state?.wholeYear) this.wholeYear = true
    if (typeof state?.filterSearch === 'string') this.filterSearch = state.filterSearch
    if (state?.filterCategory) this.filterCategories = new Set([state.filterCategory as string])
    if (state?.filterBudget) this.filterBudget = state.filterBudget as string
    if (state?.filterTag) this.filterTag = state.filterTag as string
    if (state?.filterUntagged) this.filterUntagged = true
    await super.setState(state, result)
    await this.render()
  }

  async onOpen() {
    this.registerEvent(
      (this.app.workspace as Events).on('penny-wallet-mod:refresh', () => { void this.render() })
    )
    if (Platform.isMobile && window.visualViewport) {
      const el = this.contentEl
      const update = () => {
        const kbHeight = Math.max(0, window.innerHeight - window.visualViewport!.height)
        if (kbHeight > 50) {
          el.style.setProperty('--pw-keyboard-h', `${kbHeight}px`)
          el.addClass('pw-keyboard-open')
        } else {
          el.style.removeProperty('--pw-keyboard-h')
          el.removeClass('pw-keyboard-open')
        }
      }
      window.visualViewport.addEventListener('resize', update)
      this.viewportCleanup = () => window.visualViewport?.removeEventListener('resize', update)
    }
    await this.render()
  }

  onClose(): Promise<void> {
    this.viewportCleanup?.()
    this.viewportCleanup = undefined
    this.contentEl.empty()
    return Promise.resolve()
  }

  async render() {
    const { contentEl } = this
    const savedScroll = this.listWrapEl?.scrollTop ?? 0
    contentEl.empty()
    contentEl.addClass('pw-detail')

    await this.ensureCacheForCurrentFilter()
    this.cachedDp = this.walletFile.getConfig().decimalPlaces ?? 0

    renderSharedHeader(contentEl, {
      view: this,
      walletFile: this.walletFile,
      activeView: 'detail',
      yearMonth: this.currentYearMonth,
      yearOnly: this.wholeYear,
      onMonthChange: (ym) => {
        this.currentYearMonth = ym
        this.filterDateFrom = null
        this.filterDateTo = null
        void this.render()
      },
    })

    const filtersWrap = contentEl.createDiv('pw-detail-header')
    if (Platform.isMobile) {
      this.renderSearchRow(filtersWrap, true)
    } else {
      this.renderFilterRow(filtersWrap)
      this.renderDateRangeRow(filtersWrap)
      this.renderSearchRow(filtersWrap, false)
    }
    if (this.wholeYear) {
      this.renderFilterChip(filtersWrap, tn('detail.wholeYear', { year: this.currentYearMonth.slice(0, 4) }), () => {
        this.wholeYear = false
        this.filterDateFrom = null
        this.filterDateTo = null
      })
    }
    if (this.filterBudget !== null) {
      this.renderFilterChip(filtersWrap, tn('detail.budgetFilter', { name: this.filterBudget }), () => { this.filterBudget = null })
    }
    if (this.filterTag !== null) {
      this.renderFilterChip(filtersWrap, tn('detail.tagFilter', { name: this.filterTag }), () => { this.filterTag = null })
    }
    if (this.filterUntagged) {
      this.renderFilterChip(filtersWrap, t('dash.untagged'), () => { this.filterUntagged = false })
    }

    const listWrap = contentEl.createDiv('pw-detail-list-wrap')
    this.listWrapEl = listWrap
    this.listEl = listWrap.createDiv('pw-tx-list')
    this.subtotalEl = contentEl.createDiv('pw-subtotal-row')

    this.applyFilters()
    if (savedScroll > 0) listWrap.scrollTop = savedScroll
  }

  /** The month's expenses, or the whole year's in year mode, newest first; remembers each row's month. */
  private async ensureCacheForCurrentFilter() {
    const year = this.currentYearMonth.slice(0, 4)
    const months = this.wholeYear
      ? this.walletFile.getAllYearMonths().filter(ym => ym.startsWith(`${year}-`))
      : [this.currentYearMonth]
    const perMonth = await Promise.all(months.map(async ym => ({ ym, txs: await this.walletFile.readMonth(ym) })))
    this.cachedMonthOf = new Map()
    const rows: Transaction[] = []
    for (const { ym, txs } of perMonth) {
      // Spending only: income and transfer rows (from before) stay in the file, hidden here
      for (const tx of txs) {
        if (tx.type !== 'expense') continue
        this.cachedMonthOf.set(tx, ym)
        rows.push(tx)
      }
    }
    this.cachedTransactions = rows.sort((a, b) => {
      const monthCompare = this.monthOf(b).localeCompare(this.monthOf(a))
      if (monthCompare !== 0) return monthCompare
      const dateCompare = b.date.localeCompare(a.date)
      if (dateCompare !== 0) return dateCompare
      if (a.createdAt && b.createdAt) return b.createdAt.localeCompare(a.createdAt)
      return 0
    })
  }

  private monthOf(tx: Transaction): string {
    return this.cachedMonthOf.get(tx) ?? this.currentYearMonth
  }

  /** The date range filter's bounds: the month, or the year in year mode. */
  private getMonthDateDefaults(): { from: string; to: string } {
    if (this.wholeYear) {
      const year = this.currentYearMonth.slice(0, 4)
      return { from: `${year}-01-01`, to: `${year}-12-31` }
    }
    const [y, m] = this.currentYearMonth.split('-').map(Number)
    const last = new Date(y, m, 0).getDate()
    return {
      from: `${this.currentYearMonth}-01`,
      to: `${this.currentYearMonth}-${String(last).padStart(2, '0')}`,
    }
  }

  private renderCategoryDropdown(container: HTMLElement): void {
    const catSource = this.cachedTransactions
    const allCategories = new Set<string>()
    catSource.forEach(tx => { if (tx.category) allCategories.add(tx.category) })

    for (const cat of this.filterCategories) {
      if (!allCategories.has(cat)) this.filterCategories.delete(cat)
    }

    if (allCategories.size === 0) return

    const catDropdown = container.createDiv('pw-cat-dropdown')

    const catToggleBtn = catDropdown.createEl('button', { cls: 'pw-cat-toggle' })
    const updateToggleLabel = () => {
      const badge = this.filterCategories.size > 0 ? ` · ${this.filterCategories.size}` : ''
      catToggleBtn.setText(`${t('detail.filterCategory')}${badge} ${this.catPanelOpen ? '▴' : '▾'}`)
      catToggleBtn.toggleClass('is-active', this.filterCategories.size > 0)
    }
    updateToggleLabel()

    const catPanel = catDropdown.createDiv('pw-cat-panel')
    if (!this.catPanelOpen) catPanel.hide()

    const onOutsideClick = (e: MouseEvent) => {
      if (!catDropdown.contains(e.target as Node)) {
        this.catPanelOpen = false
        catPanel.hide()
        updateToggleLabel()
        document.removeEventListener('click', onOutsideClick)
      }
    }
    this.register(() => document.removeEventListener('click', onOutsideClick))

    if (this.catPanelOpen) {
      document.addEventListener('click', onOutsideClick)
    }

    catToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.catPanelOpen = !this.catPanelOpen
      if (this.catPanelOpen) {
        catPanel.show()
        document.addEventListener('click', onOutsideClick)
      } else {
        catPanel.hide()
        document.removeEventListener('click', onOutsideClick)
      }
      updateToggleLabel()
    })

    const allItem = catPanel.createDiv('pw-cat-item')
    const allCheck = allItem.createEl('span', { cls: 'pw-cat-check' + (this.filterCategories.size === 0 ? ' is-checked' : '') })
    if (this.filterCategories.size === 0) allCheck.setText('✓')
    allItem.createEl('span', { text: t('detail.filterAll') })
    allItem.addEventListener('click', () => {
      this.filterCategories.clear()
      catPanel.querySelectorAll('.pw-cat-check').forEach((el, i) => {
        if (i === 0) { el.addClass('is-checked'); el.setText('✓') }
        else { el.removeClass('is-checked'); el.setText('') }
      })
      updateToggleLabel()
      this.applyFilters()
    })

    for (const cat of allCategories) {
      const item = catPanel.createDiv('pw-cat-item')
      const isChecked = this.filterCategories.has(cat)
      const check = item.createEl('span', { cls: 'pw-cat-check' + (isChecked ? ' is-checked' : '') })
      if (isChecked) check.setText('✓')
      item.createEl('span', { text: translateCategory(cat) })
      item.addEventListener('click', () => {
        if (this.filterCategories.has(cat)) {
          this.filterCategories.delete(cat)
          check.removeClass('is-checked')
          check.setText('')
        } else {
          this.filterCategories.add(cat)
          check.addClass('is-checked')
          check.setText('✓')
        }
        const allCheckEl = catPanel.querySelector('.pw-cat-item:first-child .pw-cat-check')
        if (allCheckEl) {
          if (this.filterCategories.size === 0) { allCheckEl.addClass('is-checked'); allCheckEl.textContent = '✓' }
          else { allCheckEl.removeClass('is-checked'); allCheckEl.textContent = '' }
        }
        updateToggleLabel()
        this.applyFilters()
      })
    }
  }

  /** The filter row above the list: the category dropdown. */
  private renderFilterRow(header: HTMLElement): void {
    const row = header.createDiv('pw-type-pills')
    this.renderCategoryDropdown(row)
  }

  /** Removable chip for a filter set from the overview (budget, tag). */
  private renderFilterChip(header: HTMLElement, label: string, clear: () => void): void {
    const chip = header.createDiv('pw-budget-filter-chip')
    chip.createSpan({ text: label })
    const clearBtn = chip.createEl('button', { text: '✕', cls: 'pw-budget-filter-clear' })
    clearBtn.setAttribute('aria-label', t('ui.cancel'))
    clearBtn.addEventListener('click', () => {
      clear()
      void this.render()
    })
  }

  private renderSearchRow(header: HTMLElement, includeFilterButton: boolean): void {
    const row = header.createDiv('pw-detail-search-row')

    const searchInput = row.createEl('input', {
      cls: 'pw-search-input',
      placeholder: t('detail.searchPlaceholder'),
    })
    searchInput.dataset['testid'] = 'detail-search'
    searchInput.type = 'text'
    searchInput.setAttribute('enterkeyhint', 'done')
    searchInput.value = this.filterSearch
    searchInput.addEventListener('input', () => {
      this.filterSearch = searchInput.value
      this.applyFilters()
    })
    let imeJustEnded = false
    searchInput.addEventListener('compositionend', () => {
      imeJustEnded = true
      setTimeout(() => { imeJustEnded = false }, 0)
    })
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && !imeJustEnded) searchInput.blur()
    })
    if (Platform.isMobile) {
      searchInput.addEventListener('focus', () => this.contentEl.addClass('pw-keyboard-open'))
      searchInput.addEventListener('blur', () => this.contentEl.removeClass('pw-keyboard-open'))
    }

    if (includeFilterButton) {
      const activeCount = this.countActiveFilters()
      const label = activeCount > 0
        ? `${t('detail.filterButton')} (${activeCount}) ▾`
        : `${t('detail.filterButton')} ▾`
      const filterBtn = row.createEl('button', {
        cls: 'pw-filter-btn' + (activeCount > 0 ? ' is-active' : ''),
        text: label,
      })
      filterBtn.dataset['testid'] = 'detail-filter-btn'
      filterBtn.addEventListener('click', () => this.openFilterSheet())
    }
  }

  private countActiveFilters(): number {
    let n = 0
    if (this.filterCategories.size > 0) n++
    if (this.filterDateFrom !== null) n++
    if (this.filterDateTo !== null) n++
    if (this.filterSearch !== '') n++
    return n
  }

  private renderDateRangeRow(header: HTMLElement): void {
    const row = header.createDiv('pw-detail-date-row')
    const defaults = this.getMonthDateDefaults()

    const fromInput = row.createEl('input', { cls: 'pw-date-input' })
    fromInput.type = 'date'
    fromInput.min = defaults.from
    fromInput.max = defaults.to
    fromInput.value = this.filterDateFrom ?? defaults.from
    fromInput.dataset['testid'] = 'date-input-from'
    // Only refilter the list: re-rendering would replace this input, closing its
    // calendar and dropping focus after a single arrow key.
    fromInput.addEventListener('change', () => {
      this.filterDateFrom = fromInput.value || null
      this.applyFilters()
    })

    row.createEl('span', { text: '─', cls: 'pw-date-sep' })

    const toInput = row.createEl('input', { cls: 'pw-date-input' })
    toInput.type = 'date'
    toInput.min = defaults.from
    toInput.max = defaults.to
    toInput.value = this.filterDateTo ?? defaults.to
    toInput.dataset['testid'] = 'date-input-to'
    // Only refilter the list: re-rendering would replace this input, closing its
    // calendar and dropping focus after a single arrow key.
    toInput.addEventListener('change', () => {
      this.filterDateTo = toInput.value || null
      this.applyFilters()
    })

    const clearBtn = row.createEl('button', {
      cls: 'pw-action-btn pw-clear-btn',
      text: t('detail.filterClearAll'),
    })
    clearBtn.dataset['testid'] = 'detail-clear-filters'
    clearBtn.addEventListener('click', () => this.clearAllFilters())
  }

  private clearAllFilters() {
    this.filterCategories.clear()
    this.filterDateFrom = null
    this.filterDateTo = null
    this.filterSearch = ''
    this.filterBudget = null
    this.filterTag = null
    this.filterUntagged = false
    void this.render()
  }

  private openFilterSheet(): void {
    const snapshot = {
      categories: new Set(this.filterCategories),
      dateFrom: this.filterDateFrom,
      dateTo: this.filterDateTo,
      search: this.filterSearch,
    }

    let bodyEl: HTMLElement | null = null

    const rerenderBody = () => {
      if (!bodyEl) return
      bodyEl.empty()
      this.buildFilterSheetBody(bodyEl, rerenderBody)
    }

    openFilterSheet({
      containerEl: this.containerEl,
      title: t('detail.filterTitle'),
      buildBody: (sheet) => {
        bodyEl = sheet
        this.buildFilterSheetBody(sheet, rerenderBody)
      },
      onCancel: () => {
        this.filterCategories = snapshot.categories
        this.filterDateFrom = snapshot.dateFrom
        this.filterDateTo = snapshot.dateTo
        this.filterSearch = snapshot.search
      },
      onDone: () => {},
      onClose: () => { void this.render() },
    })
  }

  private buildFilterSheetBody(sheet: HTMLElement, rerender: () => void): void {
    // ── 分類 ──
    {
      const catSource = this.cachedTransactions
      const allCategories = new Set<string>()
      catSource.forEach(tx => { if (tx.category) allCategories.add(tx.category) })
      // 修剪掉已選但目前 type filter 下不存在的分類
      for (const cat of this.filterCategories) {
        if (!allCategories.has(cat)) this.filterCategories.delete(cat)
      }

      if (allCategories.size > 0) {
        const sec = sheet.createDiv('pw-filter-section')
        sec.createDiv({ cls: 'pw-filter-label', text: t('detail.filterCategory') })
        const group = sec.createDiv('pw-pill-group')

        const allPill = group.createEl('button', {
          cls: 'pw-pill pw-pill-color-neutral' + (this.filterCategories.size === 0 ? ' is-active' : ''),
          text: t('detail.filterAll'),
        })
        const allHandler = () => {
          this.filterCategories.clear()
          rerender()
          this.applyFilters()
        }
        allPill.addEventListener('touchend', (e) => { e.preventDefault(); allHandler() })
        allPill.addEventListener('click', allHandler)

        for (const cat of allCategories) {
          const isSelected = this.filterCategories.has(cat)
          const pill = group.createEl('button', {
            cls: 'pw-pill pw-pill-color-neutral' + (isSelected ? ' is-active' : ''),
            text: translateCategory(cat),
          })
          const handler = () => {
            if (this.filterCategories.has(cat)) this.filterCategories.delete(cat)
            else this.filterCategories.add(cat)
            rerender()
            this.applyFilters()
          }
          pill.addEventListener('touchend', (e) => { e.preventDefault(); handler() })
          pill.addEventListener('click', handler)
        }
      }
    }

    // ── 日期範圍 ──
    {
      const sec = sheet.createDiv('pw-filter-section')
      sec.createDiv({ cls: 'pw-filter-label', text: t('detail.filterDateRange') })

      const row = sec.createDiv('pw-detail-date-row')
      const defaults = this.getMonthDateDefaults()

      const fromInput = row.createEl('input', { cls: 'pw-date-input' })
      fromInput.type = 'date'
      fromInput.min = defaults.from
      fromInput.max = defaults.to
      fromInput.value = this.filterDateFrom ?? defaults.from
      fromInput.addEventListener('change', () => {
        this.filterDateFrom = fromInput.value || null
        this.applyFilters()
      })

      row.createEl('span', { text: '─', cls: 'pw-date-sep' })

      const toInput = row.createEl('input', { cls: 'pw-date-input' })
      toInput.type = 'date'
      toInput.min = defaults.from
      toInput.max = defaults.to
      toInput.value = this.filterDateTo ?? defaults.to
      toInput.addEventListener('change', () => {
        this.filterDateTo = toInput.value || null
        this.applyFilters()
      })
    }

    // Clear-all button — pinned at bottom of body
    const clearBtn = sheet.createEl('button', {
      cls: 'pw-action-btn pw-filter-clear-all',
      text: t('detail.filterClearAll'),
    })
    clearBtn.addEventListener('click', () => {
      this.filterCategories.clear()
      this.filterDateFrom = null
      this.filterDateTo = null
      this.filterSearch = ''
      rerender()
      this.applyFilters()
    })
  }

  private applyFilters() {
    if (!this.listEl || !this.subtotalEl) return

    const filtered = this.cachedTransactions.filter(tx => {
      if (this.filterCategories.size > 0 && !this.filterCategories.has(tx.category ?? '')) return false
      if (this.filterBudget !== null && tx.budget !== this.filterBudget) return false
      if (this.filterTag !== null && !(tx.tags ?? []).includes(this.filterTag)) return false
      if (this.filterUntagged && (tx.tags ?? []).length > 0) return false
      if (this.filterDateFrom || this.filterDateTo) {
        const txDay = tx.date.split('/')[1] ?? ''
        const txFullDate = `${this.monthOf(tx)}-${txDay}`
        if (this.filterDateFrom && txFullDate < this.filterDateFrom) return false
        if (this.filterDateTo   && txFullDate > this.filterDateTo)   return false
      }
      if (this.filterSearch) {
        const q = this.filterSearch.toLowerCase()
        const matchNote = tx.note?.toLowerCase().includes(q) ?? false
        const matchTags = tx.tags?.some(tag => tag.toLowerCase().includes(q)) ?? false
        const matchBudget = tx.budget?.toLowerCase().includes(q) ?? false
        if (!matchNote && !matchTags && !matchBudget) return false
      }
      return true
    })

    this.listEl.empty()
    if (filtered.length === 0) {
      this.listEl.createEl('p', { text: t('detail.noTransactions'), cls: 'pw-no-data' })
    } else {
      for (const tx of filtered) {
        this.renderTxRow(this.listEl, tx, this.cachedDp)
      }
    }

    let subExpense = 0
    for (const tx of filtered) subExpense += tx.amount
    this.subtotalEl.empty()
    this.subtotalEl.createEl('span', {
      text: `${t('detail.subtotalExpense')}: ${formatAmount(subExpense, this.cachedDp)}`,
      cls: 'pw-subtotal-expense',
    })
  }

  private renderTxRow(container: HTMLElement, tx: Transaction, dp: 0 | 2 = 0) {
    const ym = this.monthOf(tx)
    renderTransactionRow(container, tx, {
      dp,
      renderNote: (el, note) => this.renderNote(el, note, ym),
      onClick: () => openTransactionEditor(this.app, this.walletFile, tx, ym),
    })
  }

  private renderNote(el: HTMLElement, note: string, ym: string) {
    renderNoteWithLinks(el, note, {
      app: this.app,
      sourcePath: this.walletFile.monthFilePath(ym),
      hoverParent: this,
      source: DETAIL_VIEW_TYPE,
    })
  }
}
