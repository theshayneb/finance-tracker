// @vitest-environment jsdom
import '../dom'
import { describe, expect, it, vi } from 'vitest'
import { controls, settingsPage } from '../obsidian-settings'
import { setLocale } from '../../src/i18n'
import { PennyWalletSettingTab } from '../../src/settings/SettingTab'

vi.mock('obsidian', () => import('../obsidian-settings'))

function setup() {
  setLocale('en')
  const config = {
    folderName: 'PennyWallet', decimalPlaces: 2, autoValidateOnLoad: true, followUpTag: 'follow_up',
    chartExcludedTags: ['follow_up'], tags: ['food'], budgets: [{ name: 'Trips', amount: 100 }],
    subscriptions: [{ id: 'a', name: 'Music', amount: 10, frequency: 'monthly', startDate: '2026-01-01', autoRecord: true }],
    options: { categories: { expense: { default: ['food'], custom: ['Yarn'], hidden: [] } } },
  }
  const local = new Map<string, unknown>()
  const app = {
    loadLocalStorage: (k: string) => local.get(k) ?? null,
    saveLocalStorage: (k: string, v: unknown) => { local.set(k, v) },
    workspace: { trigger: () => undefined },
  }
  const updates: unknown[] = []
  const walletFile = {
    getConfig: () => config,
    updateConfig: (patch: object) => { updates.push(patch); Object.assign(config, patch) },
    saveConfig: () => Promise.resolve(),
  }
  const tab = new PennyWalletSettingTab(app as never, {} as never, walletFile as never)
  document.body.replaceChildren(tab.containerEl)
  tab.display()
  return { tab, el: tab.containerEl, page: settingsPage(tab.containerEl, 'pw'), updates }
}

describe('settings screen', () => {
  it('has every setting, each under its heading', () => {
    const { el, page } = setup()
    expect(page.rows()).toEqual({
      'This device': ['Run background tasks on this device'],
      'Budgets': ['text, text, dropdown, button'],
      'Subscriptions and bills': ['Music', 'button', 'Days of notice'],
      'Tags': ['Follow-up tag'],
      'Tags > More': ['Tags hidden from the tag chart'],
      'Advanced': ['Folder name', 'Decimal places', 'Validate data on startup'],
    })
    expect(page.headings()).toEqual(['This device', 'Budgets', 'Subscriptions and bills', 'Tags', 'More', 'Categories', 'Advanced'])
    expect(el.textContent).toContain('#food')
    expect(el.textContent).toContain('Yarn')
  })

  it('folds every heading, remembers it, and opens or closes them all', () => {
    const { tab, page } = setup()
    expect(page.headings(false)).toEqual(['More', 'Advanced'])
    page.collapseAll()
    expect(page.headings(true)).toEqual([])
    page.press('Budgets')
    tab.display()
    expect(page.headings(true)).toEqual(['Budgets'])
    page.expandAll()
    expect(page.headings(false)).toEqual([])
  })

  it('a budget can be made yearly, and monthly again (stored without a period)', async () => {
    const { el, updates } = setup()
    const row = el.querySelector('.pw-budget-row-setting')!
    const period = controls.get(row)!.find(c => c.kind === 'dropdown')!
    expect(period.options).toEqual({ monthly: 'Monthly', yearly: 'Yearly' })
    expect(period.value).toBe('monthly')
    await period.use('yearly')
    expect(updates[updates.length - 1]).toEqual({ budgets: [{ name: 'Trips', amount: 100, period: 'yearly' }] })
    await period.use('monthly')
    expect(updates[updates.length - 1]).toEqual({ budgets: [{ name: 'Trips', amount: 100 }] })
  })

  it('saves a setting that moved', async () => {
    const { page, updates } = setup()
    await page.control('Validate data on startup').use(false)
    expect(updates).toEqual([{ autoValidateOnLoad: false }])
  })
})
