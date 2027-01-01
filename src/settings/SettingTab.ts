import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian'
import { WalletFile } from '../io/WalletFile'
import { ConfirmModal } from '../modal/ConfirmModal'
import { SubscriptionModal } from '../modal/SubscriptionModal'
import { Budget, BudgetPeriod, Subscription } from '../types'
import { isYearly, validateBudgetName } from '../budget'
import { monthlyCost, nextChargeDate } from '../subscriptions'
import { saveSubscription } from '../subscriptionRecorder'
import { backgroundTasksEnabled, setBackgroundTasksEnabled } from '../device'
import { formatAmount } from '../utils'
import { t, tn, translateCategory } from '../i18n'
import { FoldingHeadings } from './headings'

export class PennyWalletSettingTab extends PluginSettingTab {
  private walletFile: WalletFile
  private headings: FoldingHeadings

  constructor(app: App, plugin: Plugin, walletFile: WalletFile) {
    super(app, plugin)
    this.walletFile = walletFile
    this.headings = new FoldingHeadings(app, ['advanced'], {
      expand: t('settings.expandAll'), collapse: t('settings.collapseAll'), more: t('settings.more'),
    })
  }

  display(restoreScrollTop?: number): void {
    const { containerEl } = this
    containerEl.empty()

    // Spending on one account only: no account, income or transfer settings.
    this.headings.begin(containerEl)
    const part = (key: string, name: string, desc = '') => this.headings.add(containerEl, key, name, { desc })
    this.renderThisDevice(part('device', t('settings.thisDevice'), t('settings.thisDeviceDesc')))
    this.renderBudgets(part('budgets', t('settings.budgets'), t('settings.budgetsDesc')))
    this.renderSubscriptions(part('subscriptions', t('settings.subscriptions'), t('settings.subscriptionsDesc')))
    this.renderTags(part('tags', t('settings.tags'), t('settings.tagsDesc')))
    this.renderCategories(part('categories', t('settings.customCategories'), t('settings.categoriesDesc')))
    this.renderAdvanced(part('advanced', t('settings.advanced')))

    if (restoreScrollTop !== undefined) {
      const scrollEl = containerEl.closest<HTMLElement>('.vertical-tab-content')
      if (scrollEl) scrollEl.scrollTop = restoreScrollTop
    }
  }

  private getSettingsScrollTop(): number {
    return this.containerEl.closest<HTMLElement>('.vertical-tab-content')?.scrollTop ?? 0
  }

  /** Settings kept in this device's local storage, not in the synced data.json. */
  private renderThisDevice(containerEl: HTMLElement) {
    const group = containerEl.createDiv('pw-settings-group')
    new Setting(group)
      .setName(t('settings.backgroundTasks'))
      .setDesc(t('settings.backgroundTasksDesc'))
      .addToggle(toggle => toggle
        .setValue(backgroundTasksEnabled(this.app))
        .onChange((value) => {
          setBackgroundTasksEnabled(this.app, value)
          if (value) this.app.workspace.trigger('penny-wallet-mod:subscriptions-changed')
        }))
  }

  /** What affects the whole plugin and is rarely changed. */
  private renderAdvanced(containerEl: HTMLElement) {
    const config = this.walletFile.getConfig()

    const group = containerEl.createDiv('pw-settings-group')

    new Setting(group)
      .setName(t('settings.folderName'))
      .setDesc(t('settings.folderNameDesc'))
      .addText(text => text
        .setValue(config.folderName)
        .onChange((value) => {
          if (value.trim()) {
            this.walletFile.updateConfig({ folderName: value.trim() })
            void this.walletFile.saveConfig()
          }
        }))

    new Setting(group)
      .setName(t('settings.decimalPlaces'))
      .setDesc(t('settings.decimalPlacesDesc'))
      .addDropdown(drop => {
        drop.addOption('0', t('settings.dp0'))
        drop.addOption('2', t('settings.dp2'))
        drop.setValue(String(config.decimalPlaces ?? 0))
        drop.onChange((value) => {
          this.walletFile.updateConfig({ decimalPlaces: Number(value) as 0 | 2 })
          void this.walletFile.saveConfig()
          this.app.workspace.trigger('penny-wallet-mod:refresh')
        })
      })

    new Setting(group)
      .setName(t('settings.autoValidate'))
      .setDesc(t('settings.autoValidateDesc'))
      .addToggle(toggle => toggle
        .setValue(config.autoValidateOnLoad)
        .onChange(async (value) => {
          this.walletFile.updateConfig({ autoValidateOnLoad: value })
          await this.walletFile.saveConfig()
        }),
      )
  }

  private async saveBudgets(budgets: Budget[]): Promise<void> {
    this.walletFile.updateConfig({ budgets })
    await this.walletFile.saveConfig()
    this.app.workspace.trigger('penny-wallet-mod:refresh')
  }

  private renderBudgets(containerEl: HTMLElement) {
    const budgets = this.walletFile.getConfig().budgets ?? []
    const group = containerEl.createDiv('pw-settings-group pw-budget-list')
    if (budgets.length === 0) {
      group.createEl('p', { text: t('settings.noBudgets'), cls: 'pw-settings-empty' })
    }

    for (const budget of budgets) {
      const setting = new Setting(group).setClass('pw-budget-row-setting')
      setting.addText(text => {
        text.setPlaceholder(t('settings.budgetName')).setValue(budget.name)
        text.inputEl.addClass('pw-budget-name-input')
        text.inputEl.addEventListener('change', () => {
          const newName = text.getValue().trim()
          if (newName === budget.name) return
          const current = this.walletFile.getConfig().budgets ?? []
          const err = validateBudgetName(newName, current.map(b => b.name))
          if (err) {
            new Notice(t(err))
            text.setValue(budget.name)
            return
          }
          void (async () => {
            const scrollTop = this.getSettingsScrollTop()
            await this.saveBudgets(current.map(b => b.name === budget.name ? { ...b, name: newName } : b))
            await this.walletFile.renameBudgetInTransactions(budget.name, newName)
            this.app.workspace.trigger('penny-wallet-mod:refresh')
            this.display(scrollTop)
          })()
        })
      })
      setting.addText(text => {
        text.inputEl.type = 'number'
        text.inputEl.min = '0'
        text.inputEl.addClass('pw-budget-amount-input')
        text.setPlaceholder(t('settings.budgetAmount')).setValue(String(budget.amount))
        text.inputEl.addEventListener('change', () => {
          const amount = parseFloat(text.getValue())
          if (!Number.isFinite(amount) || amount < 0) {
            new Notice(t('err.budgetAmountInvalid'))
            text.setValue(String(budget.amount))
            return
          }
          const current = this.walletFile.getConfig().budgets ?? []
          void this.saveBudgets(current.map(b => b.name === budget.name ? { ...b, amount } : b))
          budget.amount = amount
        })
      })
      setting.addDropdown(drop => {
        drop.selectEl.addClass('pw-budget-period-select')
        drop.addOption('monthly', t('budget.monthly'))
        drop.addOption('yearly', t('budget.yearly'))
        drop.setValue(isYearly(budget) ? 'yearly' : 'monthly')
        drop.onChange((value) => {
          const current = this.walletFile.getConfig().budgets ?? []
          void this.saveBudgets(current.map(b => b.name === budget.name ? withPeriod(b, value as BudgetPeriod) : b))
          budget.period = value as BudgetPeriod
        })
      })
      setting.addButton(btn => btn
        .setButtonText(t('ui.delete'))
        .setWarning()
        .onClick(() => {
          new ConfirmModal(this.app, t('confirm.deleteBudget'), async () => {
            const scrollTop = this.getSettingsScrollTop()
            const current = this.walletFile.getConfig().budgets ?? []
            await this.saveBudgets(current.filter(b => b.name !== budget.name))
            this.display(scrollTop)
          }).open()
        }))
    }

    const cardEl = containerEl.createDiv('pw-card pw-add-wallet-card')
    const formEl = cardEl.createDiv('pw-add-wallet-form')

    const nameField = formEl.createDiv('pw-add-wallet-field')
    nameField.createEl('label', { text: t('settings.budgetName'), cls: 'pw-setting-input-subtitle' })
    const nameInput = nameField.createEl('input', {
      type: 'text', placeholder: t('settings.budgetName'), cls: 'pw-add-wallet-input',
    })

    const amountField = formEl.createDiv('pw-add-wallet-field')
    amountField.createEl('label', { text: t('settings.budgetAmount'), cls: 'pw-setting-input-subtitle' })
    const amountInput = amountField.createEl('input', {
      type: 'number', placeholder: '0', cls: 'pw-add-wallet-input', attr: { min: '0' },
    })

    const periodField = formEl.createDiv('pw-add-wallet-field')
    periodField.createEl('label', { text: t('settings.budgetPeriod'), cls: 'pw-setting-input-subtitle' })
    const periodSelect = periodField.createEl('select', { cls: 'pw-add-wallet-input dropdown' })
    periodSelect.createEl('option', { value: 'monthly', text: t('budget.monthly') })
    periodSelect.createEl('option', { value: 'yearly', text: t('budget.yearly') })

    const submitRow = cardEl.createDiv('pw-add-wallet-submit')
    const addBtn = submitRow.createEl('button', { text: t('settings.addBudget'), cls: 'mod-cta' })

    const submit = async () => {
      const name = nameInput.value.trim()
      const amount = parseFloat(amountInput.value || '0')
      const current = this.walletFile.getConfig().budgets ?? []
      const err = validateBudgetName(name, current.map(b => b.name))
      if (err) { new Notice(t(err)); return }
      if (!Number.isFinite(amount) || amount < 0) { new Notice(t('err.budgetAmountInvalid')); return }
      const scrollTop = this.getSettingsScrollTop()
      await this.saveBudgets([...current, withPeriod({ name, amount }, periodSelect.value as BudgetPeriod)])
      new Notice(tn('notice.budgetAdded', { name }))
      this.display(scrollTop)
    }
    addBtn.addEventListener('click', () => { void submit() })
    for (const el of [nameInput, amountInput]) {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); void submit() }
      })
    }
  }

  private async saveSubscriptions(subscriptions: Subscription[]): Promise<void> {
    this.walletFile.updateConfig({ subscriptions })
    await this.walletFile.saveConfig()
    this.app.workspace.trigger('penny-wallet-mod:subscriptions-changed')
    this.app.workspace.trigger('penny-wallet-mod:refresh')
  }

  private renderSubscriptions(containerEl: HTMLElement) {
    const config = this.walletFile.getConfig()
    const dp = config.decimalPlaces ?? 0
    const subs = [...(config.subscriptions ?? [])].sort((a, b) =>
      (nextChargeDate(a) ?? '').localeCompare(nextChargeDate(b) ?? '') || a.name.localeCompare(b.name))
    const group = containerEl.createDiv('pw-settings-group pw-subscription-list')
    if (subs.length === 0) {
      group.createEl('p', { text: t('settings.noSubscriptions'), cls: 'pw-settings-empty' })
    }

    for (const sub of subs) {
      const amount = formatAmount(sub.amount, dp)
      const per = sub.frequency === 'yearly' ? 'sub.perYearly' : sub.frequency === 'quarterly' ? 'sub.perQuarterly' : 'sub.perMonthly'
      const next = nextChargeDate(sub)
      const desc = [tn(per, { amount }), next ? tn('settings.subscriptionNext', { date: next }) : '']
      if (!sub.autoRecord) desc.push(t('settings.subscriptionManual'))
      new Setting(group)
        .setName(sub.name)
        .setDesc(desc.filter(Boolean).join(' · '))
        .addButton(btn => btn
          .setButtonText(t('ui.edit'))
          .onClick(() => this.openSubscriptionModal(sub)))
        .addButton(btn => btn
          .setButtonText(t('ui.delete'))
          .setWarning()
          .onClick(() => {
            new ConfirmModal(this.app, t('confirm.deleteSubscription'), async () => {
              const scrollTop = this.getSettingsScrollTop()
              await this.saveSubscriptions((this.walletFile.getConfig().subscriptions ?? []).filter(s => s.id !== sub.id))
              this.display(scrollTop)
            }).open()
          }))
    }

    if (subs.length > 0) {
      const total = subs.reduce((sum, s) => sum + monthlyCost(s), 0)
      group.createEl('p', {
        text: tn('settings.subscriptionsTotal', { amount: formatAmount(total, dp) }),
        cls: 'pw-settings-empty pw-subscription-total',
      })
    }

    new Setting(group)
      .addButton(btn => btn
        .setButtonText(t('settings.addSubscription'))
        .setCta()
        .onClick(() => this.openSubscriptionModal(null)))

    new Setting(group)
      .setName(t('settings.billReminderDays'))
      .setDesc(t('settings.billReminderDaysDesc'))
      .addDropdown(drop => {
        for (let d = 0; d <= 14; d++) drop.addOption(String(d), String(d))
        drop.setValue(String(config.billReminderDays ?? 3))
        drop.onChange(async (value) => {
          this.walletFile.updateConfig({ billReminderDays: Number(value) })
          await this.walletFile.saveConfig()
          this.app.workspace.trigger('penny-wallet-mod:refresh')
        })
      })
  }

  private openSubscriptionModal(sub: Subscription | null) {
    new SubscriptionModal(this.app, this.walletFile, sub, async (saved) => {
      const scrollTop = this.getSettingsScrollTop()
      await saveSubscription(this.walletFile, saved)
      this.app.workspace.trigger('penny-wallet-mod:subscriptions-changed')
      this.app.workspace.trigger('penny-wallet-mod:refresh')
      new Notice(tn('notice.subscriptionSaved', { name: saved.name }))
      this.display(scrollTop)
    }).open()
  }

  private renderTags(containerEl: HTMLElement) {
    this.renderTagList(containerEl.createDiv('pw-card pw-category-card'))

    const config = this.walletFile.getConfig()
    const group = containerEl.createDiv('pw-settings-group')
    new Setting(group)
      .setName(t('settings.followUpTag'))
      .setDesc(t('settings.followUpTagDesc'))
      .addText(text => {
        text.setPlaceholder(t('settings.followUpTagPlaceholder')).setValue(config.followUpTag ?? '')
        text.inputEl.addEventListener('change', () => {
          const tag = text.getValue().trim().replace(/^#/, '')
          text.setValue(tag)
          this.walletFile.updateConfig({ followUpTag: tag })
          void this.walletFile.saveConfig().then(() => this.app.workspace.trigger('penny-wallet-mod:refresh'))
        })
      })

    const moreGroup = this.headings.more(containerEl, 'tags').createDiv('pw-settings-group')
    new Setting(moreGroup)
      .setName(t('settings.chartExcludedTags'))
      .setDesc(t('settings.chartExcludedTagsDesc'))
      .addText(text => {
        text.setPlaceholder(t('settings.chartExcludedTagsPlaceholder')).setValue((config.chartExcludedTags ?? []).join(', '))
        text.inputEl.addEventListener('change', () => {
          const tags = [...new Set(text.getValue().split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean))]
          text.setValue(tags.join(', '))
          this.walletFile.updateConfig({ chartExcludedTags: tags })
          void this.walletFile.saveConfig().then(() => this.app.workspace.trigger('penny-wallet-mod:refresh'))
        })
      })
  }

  private renderTagList(cardEl: HTMLElement) {
    const tags = this.walletFile.getConfig().tags ?? []
    if (tags.length === 0) {
      cardEl.createEl('p', { text: t('settings.noTags'), cls: 'pw-settings-empty' })
      return
    }
    const tagsEl = cardEl.createDiv('pw-category-tags')
    for (const tag of tags) {
      const chip = tagsEl.createDiv('pw-category-tag')
      chip.dataset['testid'] = 'settings-tag'
      chip.createEl('span', { text: `#${tag}` })
      const removeBtn = chip.createEl('button', { cls: 'pw-tag-remove' })
      removeBtn.setAttribute('aria-label', t('ui.delete'))
      const svg = removeBtn.createSvg('svg', { attr: { viewBox: '0 0 10 10', width: '10', height: '10', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' } })
      svg.createSvg('line', { attr: { x1: '2', y1: '2', x2: '8', y2: '8' } })
      svg.createSvg('line', { attr: { x1: '8', y1: '2', x2: '2', y2: '8' } })
      removeBtn.addEventListener('click', () => {
        void (async () => {
          const scrollTop = this.getSettingsScrollTop()
          await this.walletFile.removeTag(tag)
          this.display(scrollTop)
        })()
      })
    }
  }

  private renderCategories(containerEl: HTMLElement) {
    const config = this.walletFile.getConfig()

    const cardEl = containerEl.createDiv('pw-card pw-category-card')

    const cats = config.options.categories
    // Spending only: just the expense categories (income and transfer lists stay in the data, unused)
    const sections: { type: 'expense'; title: string; others: string[] }[] = [
      { type: 'expense', title: t('settings.expenseCategories'), others: [] },
    ]

    sections.forEach(({ type, title, others }, i) => {
      if (i > 0) cardEl.createEl('hr', { cls: 'pw-category-divider' })
      const save = async (apply: () => void) => {
        const scrollTop = this.getSettingsScrollTop()
        apply()
        await this.walletFile.saveConfig()
        this.app.workspace.trigger('penny-wallet-mod:refresh')
        this.display(scrollTop)
      }
      this.renderCategorySection(
        cardEl,
        title,
        cats[type].custom,
        others,
        cats[type].default,
        cats[type].hidden ?? [],
        (updated) => save(() => this.walletFile.updateCustomCategories(type, updated)),
        (hidden) => save(() => this.walletFile.updateHiddenCategories(type, hidden)),
      )
    })
  }

  private renderCategorySection(
    container: HTMLElement,
    title: string,
    categories: string[],
    otherCategories: string[],
    defaultKeys: readonly string[],
    hidden: string[],
    onChange: (updated: string[]) => void | Promise<void>,
    onHiddenChange: (hidden: string[]) => void | Promise<void>,
  ) {
    container.createEl('div', { text: title, cls: 'pw-setting-input-subtitle' })

    const addChip = (parent: HTMLElement, label: string, cls: string, onRemove: () => void) => {
      const tag = parent.createDiv('pw-category-tag ' + cls)
      tag.createEl('span', { text: label })
      const removeBtn = tag.createEl('button', { cls: 'pw-tag-remove' })
      removeBtn.setAttribute('aria-label', t('ui.delete'))
      const svg = removeBtn.createSvg('svg', { attr: { viewBox: '0 0 10 10', width: '10', height: '10', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' } })
      svg.createSvg('line', { attr: { x1: '2', y1: '2', x2: '8', y2: '8' } })
      svg.createSvg('line', { attr: { x1: '8', y1: '2', x2: '2', y2: '8' } })
      removeBtn.addEventListener('click', onRemove)
    }

    const tagsEl = container.createDiv('pw-category-tags')
    // Built-in categories: removing one hides it from the pickers.
    for (const key of defaultKeys) {
      if (hidden.includes(key)) continue
      addChip(tagsEl, translateCategory(key), 'is-builtin', () => { void onHiddenChange([...hidden, key]) })
    }
    for (const cat of categories) {
      addChip(tagsEl, cat, '', () => { void onChange(categories.filter(c => c !== cat)) })
    }

    if (hidden.length > 0) {
      const removedEl = container.createDiv('pw-category-removed')
      removedEl.createSpan({ text: t('settings.removedCategories'), cls: 'pw-category-removed-label' })
      for (const key of hidden) {
        const restoreBtn = removedEl.createEl('button', {
          text: '↺ ' + translateCategory(key),
          cls: 'pw-category-restore',
        })
        restoreBtn.setAttribute('aria-label', t('settings.restoreCategory'))
        restoreBtn.addEventListener('click', () => { void onHiddenChange(hidden.filter(k => k !== key)) })
      }
    }

    const addRow = container.createDiv('pw-category-add-row')
    const input = addRow.createEl('input', {
      type: 'text',
      placeholder: t('settings.categoryPlaceholder'),
      cls: 'pw-category-input',
    })
    const addBtn = addRow.createEl('button', { text: t('settings.addCategory'), cls: 'mod-cta' })
    addBtn.addEventListener('click', () => {
      const val = input.value.trim()
      if (!val) return
      if (defaultKeys.includes(val))     { new Notice(t('err.categoryExists')); return }
      if (categories.includes(val))      { new Notice(t('err.categoryExists')); return }
      if (otherCategories.includes(val)) { new Notice(t('err.categoryExistsInOtherList')); return }
      void onChange([...categories, val])
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addBtn.click()
    })
  }
}

/** A monthly budget is stored without a period, as budgets were before yearly ones existed. */
function withPeriod(budget: Budget, period: BudgetPeriod): Budget {
  const { period: _old, ...rest } = budget
  return period === 'yearly' ? { ...rest, period } : rest
}
