import { Events, ItemView, Platform } from 'obsidian'
import { WalletFile } from '../io/WalletFile'
import { TransactionModal } from '../modal/TransactionModal'
import { MobileTransactionModal } from '../modal/MobileTransactionModal'
import { t } from '../i18n'
import { isLastPeriod, stepPeriod } from '../utils'
import { DASHBOARD_VIEW_TYPE } from './DashboardView'
import { DETAIL_VIEW_TYPE } from './DetailView'
import { BUDGET_VIEW_TYPE } from './BudgetView'

export type ActiveView = 'dashboard' | 'detail' | 'budget'

export type SharedHeaderOptions = {
  view: ItemView
  walletFile: WalletFile
  activeView: ActiveView
  yearMonth: string | null
  onMonthChange?: (newYearMonth: string) => void
  monthDisabled?: boolean
  /** Show the year only, and step a year at a time (a month that hasn't come yet becomes this month). */
  yearOnly?: boolean
}

export function renderSharedHeader(container: HTMLElement, opts: SharedHeaderOptions): void {
  const root = container.createDiv('pw-shared-header')

  const monthCell = root.createDiv('pw-shared-header-month')
  if (opts.yearMonth !== null) {
    const ym = opts.yearMonth
    const monthDisabled = opts.monthDisabled === true
    if (monthDisabled) monthCell.addClass('is-disabled')

    const yearOnly = opts.yearOnly === true
    const prevBtn = monthCell.createEl('button', { text: '‹', cls: 'pw-nav-btn' })
    monthCell.createEl('span', { text: yearOnly ? ym.slice(0, 4) : ym, cls: 'pw-month-label' })
    const nextBtn = monthCell.createEl('button', { text: '›', cls: 'pw-nav-btn' })
    prevBtn.disabled = monthDisabled
    nextBtn.disabled = monthDisabled || isLastPeriod(ym, yearOnly)

    prevBtn.addEventListener('click', () => {
      if (!prevBtn.disabled) opts.onMonthChange?.(stepPeriod(ym, -1, yearOnly))
    })
    nextBtn.addEventListener('click', () => {
      if (!nextBtn.disabled) opts.onMonthChange?.(stepPeriod(ym, 1, yearOnly))
    })
  } else {
    monthCell.addClass('is-empty')
  }

  const tabsCell = root.createDiv('pw-shared-header-tabs')
  const tabs: { id: ActiveView; label: string; targetType: string; state?: Record<string, unknown> }[] = [
    { id: 'dashboard', label: t('ui.overview'), targetType: DASHBOARD_VIEW_TYPE,
      state: opts.yearMonth ? { yearMonth: opts.yearMonth } : undefined },
    { id: 'detail',    label: t('ui.detail'),   targetType: DETAIL_VIEW_TYPE,
      state: opts.yearMonth ? { yearMonth: opts.yearMonth } : undefined },
    { id: 'budget',    label: t('ui.budgets'),  targetType: BUDGET_VIEW_TYPE,
      state: opts.yearMonth ? { yearMonth: opts.yearMonth } : undefined },
  ]
  for (const tab of tabs) {
    const isActive = opts.activeView === tab.id
    const btn = tabsCell.createEl('button', {
      text: tab.label,
      cls: 'pw-shared-header-tab' + (isActive ? ' is-active' : ''),
    })
    if (!isActive) {
      btn.addEventListener('click', () => {
        void switchView(opts.view, tab.targetType, tab.state)
      })
    }
  }

  const actionsCell = root.createDiv('pw-shared-header-actions')
  const addBtn = actionsCell.createEl('button', {
    text: '+ ' + t('ui.addTransaction'),
    cls: 'pw-action-btn pw-shared-header-add',
  })
  addBtn.addEventListener('click', () => {
    addBtn.disabled = true
    const ModalClass = Platform.isMobile ? MobileTransactionModal : TransactionModal
    new ModalClass(opts.view.app, opts.walletFile, {}, null, null,
      () => (opts.view.app.workspace as Events).trigger('penny-wallet-mod:refresh'),
      () => { addBtn.disabled = false },
    ).open()
  })
}

/** Navigate within the plugin by replacing the view in the current tab. */
export async function switchView(view: ItemView, type: string, state?: Record<string, unknown>) {
  await view.leaf.setViewState({ type, active: true, state })
}
