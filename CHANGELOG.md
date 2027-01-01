# Changelog

All notable changes to PennyWallet will be documented in this file.

## [0.0.64] - 2027-01-01

### Added

- Yearly budgets open the whole year. On the Budgets page their button is now **View this year's transactions**. Clicking a yearly budget on the Overview, or in a `finance-budget` block, does the same.
- Transactions has a whole-year view: every expense of that year, with a **Whole year** chip (✕ goes back to the month). The ‹ › arrows step a year at a time, and the date range covers the year. Editing a row works as usual.

## [0.0.63] - 2027-01-01

### Added

- Yearly budgets. In **Settings → Budgets**, each budget now has **Monthly** or **Yearly** (new budgets too). A yearly budget, such as Christmas gifts, counts every expense assigned to it from January to December and starts again each January. Existing budgets stay monthly.
- A yearly budget shows "Yearly" next to its name. Its "today" marker shows how far through the year you are, and the per-day figure on the Budgets page spreads what's left over the days left in the year. On the Budgets page its recent transactions come from the whole year, and its button opens this month's transactions.
- A `finance-budget` block for a yearly budget shows that year's spending.

### Changed

- The totals at the top of the Budgets page (budgeted, spent, left) count monthly budgets only. Expenses assigned to a yearly budget aren't counted as unbudgeted.

## [0.0.62] - 2026-12-29

### Changed

- The settings page has the same layout as the owner's other plugins. Every setting is still there, and nothing you've set changes. Every heading folds, and each device remembers which ones you've folded. "Expand all" and "Collapse all" are at the top.
- The follow-up tag is now under **Tags**, and the tags hidden from the chart under **Tags → More**. Folder name, decimal places and the startup check are under **Advanced**.

## [0.0.61] - 2026-12-29

Update every device before using `|` in a note: 0.0.60 and older can't read those rows and drop them the next time they save that month.

### Fixed

- A `|` in a note, such as `[[Dinner|dinner out]]`, no longer loses the transaction. It's saved as `\|` in the month file.
- Saving a transaction no longer erases rows that can't be read, or text and properties you added to the month file.

### Added

- "Validate data" lists rows that can't be read and so aren't in your totals, with a button that opens the month file.

## [0.0.60] - 2026-12-28

### Fixed

- "Run background tasks on this device" now stays off on a computer. Turning it off saved "false", which Obsidian's per-device storage throws away, so the switch went back to its default (on, for computers). It's now saved as "on"/"off". Turn it off once more on each computer where you want it off.

## [0.0.59] - 2026-12-23

Spending on one account only: income, transfers and accounts are gone from the app.

### Removed
- Transactions: the All / Expense / Income / Transfer pills, the account filter (desktop and phone) and the income subtotal. The list shows expenses only.
- Settings: the account sections (active, archived, add account), the default account, and the income and transfer category lists.
- The account choice in the subscription editor.
- "Orphaned wallet references" in the validation report.
- `obsidian://penny-wallet-mod` links ignore `type`, `wallet`, `fromWallet` and `toWallet`: the form always opens as an expense on your account.

### Changed
- Follow-ups list expenses only.
- The first-launch welcome suggests adding budgets instead of bank accounts and credit cards.

Nothing is deleted: income and transfer rows already in your month files stay in them, hidden. Refunds (negative expenses) work as before.

## [0.0.58] - 2026-12-02

### Changed
- Overview on a phone (or any Overview narrower than about 720px): **Follow-ups** is the first card, and its list shows five transactions, scrolling for the rest, instead of about one and a half.
- The `finance-followups` block in a note also shows five transactions before scrolling.

## [0.0.57] - 2026-11-29

### Added
- Phone transaction entry: long-press the amount at the top and choose **Paste** to paste a number instead of typing it. The keyboard stays closed and a tap still opens the number pad. Pasted text like `$1,234.56` or `Total: 21.78 USD` becomes the amount (the first number, without currency signs or thousands separators, rounded to your decimal places). After an operator, such as `100 +`, the pasted number goes after it and `=` works as usual. Text with no number shows "No number to paste".

## [0.0.56] - 2026-11-27

### Fixed
- Overview on phones and narrow panes: the pie charts no longer cover the budgets, follow-ups and expenses chart. When the Overview is narrower than about 720px it switches to one column (budgets, follow-ups, the expenses chart and upcoming bills, then the two pie charts), with slightly tighter card padding. This is based on the Overview's own width, so a narrow pane on a computer gets it too.

## [0.0.55] - 2026-11-24

### Added
- Follow-ups embed: put the Overview's **Follow-ups** card in any note with an empty `finance-followups` code block. It lists every transaction with your follow-up tag, from any month, and updates as you add, edit or untag them. Click a row to edit it. Write a tag inside the block (for example `reimburse`) to list that tag instead.

## [0.0.54] - 2026-11-21

### Fixed
- Overview charts going blank. Hovering the expenses chart over a month with no expenses caused an error that stopped all chart drawing, so the bar chart and both pie charts came up empty until Obsidian was restarted.

## [0.0.53] - 2026-11-18

Safer with Obsidian Sync across devices that sync at different times. Update every device to this version.

### Added
- **Settings → This device → Run background tasks on this device.** Only a device with this on records subscriptions automatically. It is on by default on a computer and off on a phone or tablet, and isn't synced. Background work also waits until Sync has caught up (a few minutes after Obsidian starts, with no file changes for a minute).
- **Validate data** now lists **possible duplicate charges**: expenses on the same date named after the same subscription. They are only flagged; nothing is deleted, and "Fix all" leaves them alone. **Show in transactions** opens that month filtered to the bill.

### Fixed
- Settings no longer overwrite each other between devices. Each subscription, budget, account, tag, category and setting keeps its newest edit, and deletions stick. A device's older copy arriving through Sync is merged instead of replacing newer changes, and a bill's "recorded up to" date can't go backwards.
- Adding, editing or deleting a transaction no longer drops rows that Sync wrote into the month just before.
- Editing or deleting a transaction that changed on another device now says so, instead of losing the edit or leaving a duplicate.
- A new device no longer saves default settings before your real ones have synced in.
- Auto-recording also skips a charge already in the month at a different amount.

### Changed
- Changing a bill's next charge date to before a charge already recorded no longer records that charge again.

## [0.0.52] - 2026-11-16

### Changed
- Overview cards line up in a grid. **Budgets** / **Follow-ups** and **Monthly expenses** / **Upcoming bills** split their row at the same point, and each row's cards share one height with the pie chart beside them. The expenses chart grows to fill its card.

## [0.0.51] - 2026-11-16

### Changed
- Overview: **Upcoming bills** now sits beside **Monthly expenses**, which is narrower. When the window is too narrow for both, the bills card moves below the chart.
- The bills card shows whenever you have subscriptions and are viewing the current month. With nothing due it says so and names the next charge; otherwise it lists what's due and the charge after that.
- The card updates when the date changes, even if Obsidian stays open.

### Removed
- The daily "Bills coming up" pop-up and its setting. The notice that a bill was just recorded automatically stays.

## [0.0.50] - 2026-11-16

### Fixed
- Transactions: the date range fields work again. Picking a day in the calendar and changing the date with the arrow keys no longer closes the calendar or drops focus after the first change.

## [0.0.49] - 2026-11-16

### Added
- Subscriptions and recurring bills. Add them under **Settings → Subscriptions and bills** (or with the "Add subscription or recurring bill" command): name, amount, monthly / every 3 months / yearly, next charge date, account, category, and optionally a budget and tags.
- Each charge is recorded as an expense on its date automatically, with the subscription's name as the note. Charges missed while Obsidian was closed are filled in the next time it opens. A charge that is already in the month (for example recorded on another device before syncing) isn't added twice.
- Bills can be set to remind only, for bills whose amount changes: they show on the overview with **Record** (opens the transaction form, pre-filled) and **Skip**, and stay there while overdue.
- **Upcoming bills** card on the overview lists bills due in the next few days (3 by default; change it in settings). A notice also lists them the first time Obsidian opens each day; it can be turned off.
- The settings list shows each bill's next charge date and the total cost per month.

## [0.0.48] - 2026-11-09

### Added
- Transaction notes show external links: markdown links such as `[shop](www.example.com)` or `[receipt](https://…)`, and bare `https://` addresses, open in the browser. A markdown link to a note (`[trip](Trips/Japan.md)`) opens that note.

## [0.0.47] - 2026-11-06

### Added
- `obsidian://penny-wallet-mod` links (and Meta Bind buttons that open them) can pre-fill tags: `tags=travel,trip_paris`.

### Changed
- In those links, `category` also accepts the category name as shown in the app, and `budget` matches regardless of capital letters.

## [0.0.46] - 2026-11-05

### Added
- Budget embeds: put a budget's progress bar in any note with a `finance-budget` code block containing the budget name (for example `Travel`). It shows this month's spending, the amount left and the "today" marker, and updates as you record expenses. Add a second line such as `2026-11` to pin it to one month. Click it to open that budget's transactions.

## [0.0.45] - 2026-10-22

### Fixed
- On phones, the number pad in the transaction entry screen now sits above Android's navigation buttons, so its bottom row is no longer covered.

## [0.0.44] - 2026-10-13

### Changed
- The Overview's pie charts (expenses by category and by tag) and their legends are now sorted from highest to lowest spend, with "Other" last.

## [0.0.43] - 2026-10-13

### Fixed
- Expenses by tag: expenses whose only tag is a hidden one (like `follow_up`) are no longer counted as **Untagged**; they are left out of the chart. Untagged now means expenses with no tags at all.
- Clicking **Untagged** in the tag chart now shows only the month's expenses with no tags, instead of every expense.

## [0.0.42] - 2026-10-13

### Changed
- The Follow-ups card on the Overview now lists transactions from oldest to newest.

## [0.0.41] - 2026-10-10

### Changed
- Renamed the plugin to **Finance Tracker** (plugin list, settings, ribbon tooltip, welcome and error messages). The plugin id stays `penny-wallet-mod`, so the installed plugin, its synced settings and the PennyWallet transaction folder are unaffected.

## [0.0.40] - 2026-10-09

### Added
- Settings → Tags: lists the saved tags the transaction form suggests, each with × to remove it. Transactions that use a removed tag keep it; using it again adds it back.

## [0.0.39] - 2026-10-09

### Changed
- Overview: the Monthly expenses bars are stacked by category, in the same colors as the Expenses by category pie. Each category keeps one color across both charts (biggest spenders over the six months first, at the bottom of the stack); bars keep their total label, and the tooltip lists the categories. The chart palette has four more colors before any repeat.

## [0.0.38] - 2026-10-06

### Changed
- Overview: next to Budgets, the Follow-ups card is now exactly as tall as the Budgets card; its list fills the card and scrolls only when there are more follow-ups than fit.

## [0.0.37] - 2026-10-06

### Changed
- Transactions tab and Overview Follow-ups card: expenses no longer show the "Expense" badge (older income and transfer entries keep theirs), and the date is colored like the amount (orange for expenses, the refund color for refunds).

## [0.0.36] - 2026-10-06

### Changed
- Overview: the Follow-ups card is narrower (about 3 : 5 next to Budgets), and its rows now use the Transactions tab's layout (date, category and budget, note, tags, amount). The type badge and the `#follow_up` chip are left out there, and the date shows the year when it isn't this year. The Transactions tab and the card share the same row code.

## [0.0.35] - 2026-10-06

### Changed
- Settings → Tags hidden from the tag chart now defaults to `follow_up` (the actual tag) instead of `follow-up`; settings still on the old default are updated automatically. Matching was already spelling-tolerant, so the chart itself is unchanged.

## [0.0.34] - 2026-10-06

### Added
- Overview: a Follow-ups card beside Budgets listing every transaction tagged `follow_up` (from all months, newest first). Click a row to edit it, the same as in the Transactions tab; `[[links]]` in notes are clickable. The tag is set in Settings → Follow-up tag (empty hides the card).

### Changed
- The Overview, Transactions and Budgets tabs (and click-throughs from charts and budgets) now switch the current Obsidian tab instead of opening a new one. The Overview tab also keeps the selected month.
- Tag matching for the tag chart's hidden tags and the follow-ups card ignores case and treats `-` and `_` as the same, so `follow-up` and `follow_up` match.

## [0.0.33] - 2026-10-03

### Changed
- Overview: the bar chart is now "Monthly expenses" for the last six months, expenses only (no income), with bars going up and an axis scaled to the actual amounts.

### Removed
- The Assets tab, its view and the "Open assets" command.

## [0.0.32] - 2026-10-03

### Changed
- Overview: the Monthly income & expense chart moved to the left column under Budgets and now shows the last three months (ending at the selected month) instead of six.

## [0.0.31] - 2026-10-03

### Added
- Settings → General → Tags hidden from the tag chart (default: `follow-up`). The Overview's Expenses by tag chart ignores these tags; expenses with only hidden tags count as Untagged.

## [0.0.30] - 2026-10-03

### Changed
- Overview: the Budgets card and the Monthly income & expense chart swapped places. Budgets now sit in the left column beside the pie charts and the bar chart runs full width below. Without budgets, the bar chart stays in the left column.

### Removed
- Overview: the Income / Expense / Balance chips at the top.

## [0.0.29] - 2026-10-03

### Added
- Overview: "Expenses by tag" pie chart for the selected month, with an Untagged slice. A transaction with several tags counts toward each. Clicking a tag opens the Transactions list filtered to it (removable filter chip).

### Removed
- Overview: the "Income by category" pie chart (replaced by the tag chart).

## [0.0.28] - 2026-10-03

### Changed
- Add/Edit Transaction (desktop and mobile): removed the Expense / Income / Transfer buttons and the "This is a refund" checkbox. New transactions are always expenses. Editing an existing income or transfer keeps its type (shown in the title), and editing an existing refund keeps it a refund.

## [0.0.27] - 2026-10-03

### Added
- Settings → Categories: built-in categories can be removed (hidden from the Add Transaction category list) with ×, and restored from the Removed list. Transactions that already use a removed category keep it.

## [0.0.25] - 2026-10-03

### Fixed
- Add/Edit Transaction: the Note field (and the Amount field after it) disappeared on desktop in 0.0.23–0.0.24. The note-link suggester defined a property that clashed with Obsidian's internal suggest state and threw while the form was built. If suggestions ever fail again, the plain Note field still appears.

## [0.0.24] - 2026-10-03

### Changed
- Settings now sync with Obsidian Sync. They are stored in the plugin's `data.json` (synced when "Installed community plugins" is on under Vault configuration sync) instead of `.penny-wallet.json` at the vault root, which Obsidian Sync never syncs because it starts with a dot. On first launch the old file is copied into `data.json` and left in place. Settings changed on another device are reloaded automatically.
- The fork no longer shares settings with the original PennyWallet plugin (transaction files are still shared).

## [0.0.23] - 2026-10-03

### Added
- Add/Edit Transaction: typing `[[` in the Note field suggests matching notes from the vault (fuzzy match on the note name, then the path; recently edited notes when nothing is typed yet). Picking one inserts `[[Note name]]`, using a folder-qualified link only when needed. Works on desktop and mobile.

### Changed
- Minimum Obsidian version is now 1.6.6 (needed for the note suggestions).

## [0.0.22] - 2026-10-03

### Changed
- Add/Edit Transaction: the Account field is gone for expenses and income (desktop and mobile). They are recorded against the Default Account from Settings; income skips a credit-card default and uses the first cash/bank account. Transfers keep their From / To accounts, and editing keeps a transaction's existing account.

### Fixed
- Dropdowns in the transaction form, settings and validation report showed white text on a white list in dark themes; the open list now follows the Obsidian theme.
- Android: tapping Date in the Add/Edit Transaction form did nothing; it now opens the calendar.

## [0.0.21] - 2026-10-03

### Added
- Budgets tab: a new header tab (and "Open budgets" command) showing, for the selected month, total budgeted / spent / left, a card per budget with a progress bar, a "today" marker for the current month (orange when spending is ahead of pace, red when over), percentage used, a suggested daily amount for the rest of the month, recent transactions with a link to all of them, and the month's unbudgeted expenses.

### Changed
- Transactions list: rows no longer show the account line; a row's budget is now shown next to its category.

## [0.0.20] - 2026-10-03

### Added
- Budgets: create budgets with a monthly amount in Settings → Budgets (rename, change amount, or delete them inline).
- Add/Edit Transaction: expenses can be assigned to a budget (desktop and mobile). The `obsidian://penny-wallet-mod` URI also accepts `budget=`.
- Overview: a Budgets card shows, for the selected month, how much of each budget is spent and how much is left or over. Refunds give money back to the budget, and budgets reset every month. Clicking a budget opens its transactions.
- Transactions list: budgeted rows show the budget name, search matches budget names, and the list can be filtered by budget.

### Changed
- Month files gain an optional 11th `Budget` column, written only for budgeted rows so unbudgeted rows stay readable by the original PennyWallet plugin.

## [0.0.19] - 2026-10-03

### Fixed
- Add Transaction: tags longer than 10 characters (e.g. `friends_family`) could not be added. Tags without Chinese characters can now be up to 30 characters; the 5-character limit for Chinese tags is unchanged.

## [0.0.18] - 2026-10-03

### Changed
- Transactions list: `[[wikilinks]]` in a transaction's note are now rendered as clickable internal links (with hover preview); clicking one opens the linked note instead of the edit modal. Unresolved links use Obsidian's unresolved-link style.
- Transactions list: long notes now wrap onto multiple lines instead of being truncated with an ellipsis.

## [0.0.17] - 2026-10-03

### Changed
- Transactions list: each row now shows the note on its own line, followed by the tags on a separate line below it (replaces the single shared line from 0.0.16). Rows with neither still show an em dash.

## [0.0.16] - 2026-10-03

### Changed
- Fork ("PennyWallet Mod"): plugin id is now `penny-wallet-mod` so it can be installed next to the original PennyWallet. View types, the refresh event and the `obsidian://penny-wallet-mod` URI handler are renamed to avoid clashing with the original. The `.penny-wallet.json` config and the transaction files are intentionally still shared with the original plugin.
- Transactions list: line 3 of each row now shows tags and the note together instead of tags or note.

## [0.0.15] - 2026-05-24

### Fixed
- TagPicker search input no longer interrupts IME composition (iOS Bopomofo / desktop IME), preventing dropped characters when typing tags

## [0.0.14] - 2026-05-17

### Changed
- ribbon / view icon switched to built-in lucide `wallet` (removed custom SVG registration)

### Internal
- scope month-file listing to plugin folder — replace `vault.getMarkdownFiles()` with `getFolderByPath().children` to remove the "Vault Enumeration" disclosure from Obsidian plugin reviewer
- pin vite to `^8` in devDependencies — prevents accidental downgrade (stylelint install silently regressed vite to 6.x, breaking obsidian package resolution in tests)

## [0.0.13] - 2026-05-17

### Changed
- replace CSS `:has()` keyboard rules with JS class toggles for iOS keyboard compensation
- remove all `!important` declarations (79 → 0) by bumping selector specificity (doubled/tripled `.pw-transaction-modal-container` / `.pw-bottom-sheet` / etc.) to beat Obsidian's mobile modal rules
- unify done-button class name: `pw-bottom-sheet-btn-primary` → `pw-bottom-sheet-btn--done` so filter sheet's Done button is bold + right-aligned
- fix CSS lint warnings: duplicate selectors, hex color format, asset wallet row class rename
- rename i18n keys `cat.*` / `walletType.*` / `type.*` → `label.cat.*` / `label.walletType.*` / `label.type.*` so key namespace encodes UI role
- rewrite 19 en UI strings to sentence case per Obsidian style guideline (e.g., "Add Transaction" → "Add transaction", "Net Assets" → "Net assets")

### Fixed
- filter sheet backdrop now covers Obsidian's bottom toolbar on mobile (`openFilterSheet` extracted from shared shell; backdrop attached to `document.body` to escape leaf transformed-ancestor containing block)
- bottom sheet picker search input not typeable on iOS (backdrop attached to containerEl)
- bottom sheet search placeholder and no-match text not i18n'd
- refund checkbox too close to label (added gap)

### Internal
- add stylelint with minimal rules (`declaration-no-important`, `selector-disallowed-list` for `:has()`, `no-duplicate-selectors`, `declaration-block-no-duplicate-properties`, `color-hex-length`) — run via `npm run lint:css`
- add i18n sentence-case linter (`scripts/lint-i18n.mjs`) that skips `label.*` namespace — run via `npm run lint:i18n`

## [0.0.12] - 2026-05-16

### Added
- add mobile calculator state
- add mobile calculator pad component
- wire mobile calculator modal flow
- refine mobile calculator sheet
- add ⌫ backspace and 00 keys to mobile calculator
- add Done key to mobile calculator (resolves pending expression then closes pad)

### Changed
- update mobile calculator layout
- move calculator formula to sheet title bar
- rework mobile calculator layout (all operators on top row; =/C/⌫/Done in right column)
- improve mobile calculator pressed-state visual feedback and unify sheet background

## [0.0.11] - 2026-05-09

### Added
- **Wallet filter multi-select** — both the mobile filter sheet and the desktop dropdown now accept multiple wallets

### Changed
- **Filter pill colorway** — type / category / wallet pills get a tinted active state (same-color border, same-color text, translucent same-color fill); neutral pill uses `--interactive-accent`; base size bumped to 14px to match the tag picker chip
- **Pill family** — tag picker chips consolidate into the `.pw-pill` family; category pill active drops the trailing ✓ marker

### Fixed
- Dark theme filter pill active fill not rendering — `:root` declarations referencing `--interactive-accent` failed to resolve (Obsidian declares the token on `body`); moved the affected vars to `body`

### Internal
- Filled variant preserved as git tag `pill-style-filled` (commit `cda9093`) for one-shot switching

## [0.0.10] - 2026-05-06

### Added
- **Refund as negative expense** — new「這是退款」toggle in the expense form saves the transaction with a negative amount; refunds render as a lighter green `+amount` in the list, distinguishable from regular income at a glance; migration script `scripts/migrate-refund.mjs` converts legacy `transfer credit_card_refund` records to the new format
- **Income wallet selector** — credit card accounts are now excluded from the income wallet picker

### Changed
- **Transaction modal redesign** — single accent colour (only Confirm is blue; title / type tabs / Cancel all neutral grey); refund toggle + inline hint grouped in a bordered sub-option block under the type tabs, with a desktop hover tooltip / mobile inline hint explaining that refunds are stored as negative expenses (`modal.isRefund.hint`); editing a refund (or toggling it on with an amount entered) shows a `+` prefix beside the amount — input prefix on desktop, hero prefix on mobile; mobile amount hero enlarged to 48 px / weight 500 with thousand-separated numbers (muted when empty, full-contrast when typed) and no `NT$` symbol; mobile top buttons shrunk to 32 × 32 visible / 44 pt touch; tag chip × hit area enlarged via padding without changing visible size; plain and wrapper-based field inputs (tag / amount wrappers) unified to one height with a single focus ring (nested input shadow suppressed)
- **Edit-mode cues, required markers, date affordance, transfer category reset** — edit modal title gains a pencil icon prefix and a subtitle「編輯 MM/DD 的交易」/「Editing transaction from MM/DD」using the source transaction's date; required fields (wallet, category, fromWallet, toWallet) now show a `*` after the label; the date input is cursor-pointer with an accent hover border on desktop and a `▾` caret beside the value on mobile; switching transaction type now clears `category` only when the current value isn't valid for the new type (amount, date, note, tags are still preserved across type switches)
- **Mobile tag picker** — replaces the mobile inline tag input with a bottom-sheet multi-select picker; chips render in alphabetical order with a unified oval style, tapping toggles selection (3-tag cap with disabled affordance on over-cap unselected chips); the picker's search input doubles as a new-tag entry — an inline「+ 新增「name」」 button appears between search and the chip list when typing so it stays reachable above the keyboard, and a bottom「+ 新增標籤」row prompts when search is empty; new tags persist via the new `WalletFile.addTag` helper (trim, strip leading `#`, dedupe, alphabetical insert, save). The mobile modal's tag row is now display-only chips (matching the picker's selected style) plus a muted「選擇標籤」placeholder; tapping anywhere on the row opens the picker. Desktop tag row is unchanged
- **Charts** — migrated to Chart.js for more stable rendering and a smaller bundle; pie chart merges small categories into "Others" with tap-to-drill-down; tooltip now shows amount and percentage
- **Transaction list** — action buttons reveal on hover (desktop) / stay visible (mobile) for a cleaner default layout
- **Shared styling** — unified CSS colour tokens; refactored shared `Card` and `Metric` components

### Fixed
- **Modal polish** — removed stray outer border inherited from Obsidian theme; restored checkbox appearance so it renders correctly across themes; added consistent separator lines between field rows; suppressed Obsidian's purple focus outline on type tabs

### Removed
- **Legacy refund category** — `credit_card_refund` transfer category removed (replaced by the negative-expense format above)

### Internal
- **Modal architecture refactor** — extracted 6 pure helpers (`parseAmountForEdit`, `validateTransactionForm`, `buildTransactionPayload`, `addTagToList`, `getCategoryOptions`, `getTransferWalletCandidates`) from `TransactionModal` into a dedicated `src/modal/transactionState.ts` module with 46 unit tests; deduplicated `MobileTransactionModal` against `TransactionModal` by lifting 4 stateful operations (`getActiveWallets`, `normalizeWalletForCategory`, `resetStateForType`, `getFormState`) to protected base-class methods; 10 verbatim duplicate sites collapsed; no user-visible behavior change

## [0.0.9] - 2026-04-17

### Added
- Data validation: detects malformed transaction rows and surfaces errors in the UI

### Fixed
- Mobile tag dropdown on iOS no longer triggers the system keyboard; uses native tap-to-select flow instead

## [0.0.8] - 2026-04-16

### Added
- Tags field on each transaction for flexible labeling and filtering

## [0.0.7] - 2026-04-14

### Changed
- Merged `repayment` transaction type into `transfer` — existing repayments are read as `transfer` with category `credit_card_payment`
- Renamed transfer type label from 「轉帳」to 「移轉」(zh) / "Transfer" (en)
- `translateCategory`: empty, `-`, and `other` values now display as 「未分類」/ "Uncategorized" instead of a dash
- Category defaults are now always normalized on config load (`normalizeOptions`), ignoring stale stored defaults

### Added
- Expanded default expense categories: `clothing`, `education`, `cash_expense`, `insurance`, `fees`, `tax`
- Expanded default income categories: `interest`, `lottery`, `rent`, `cashback`, `dividend`, `investment_profit`, `insurance_income`, `pension`
- Default transfer categories: `account_transfer`, `credit_card_payment`, `credit_card_refund`, `investment_trade`
- Custom transfer categories section in Settings
- `scripts/migrate-categories.mjs` — migrates old ledger rows (`repayment`→`transfer`, `other`→`-`) and `.penny-wallet.json` config to the new schema

### Fixed
- `credit_card_refund` balance calculation now correctly adjusts only the single credit card wallet (not double-counted)
- `credit_card_payment` balance calculation now decreases both bank (from) and credit card debt (to)

## [0.0.6] - 2026-04-11

### Changed
- Dashboard and Asset views now use a 2-column grid layout for better use of screen space.

## [0.0.5] - 2026-04-10

### Added
- Add click-through from income and expense pie charts to the Transactions view with related filters.
- Add drag-and-drop wallet reordering in Settings (SortableJS) and improve settings/detail UX.

### Fixed
- Wallet balance ordering now follows the configured wallet order.
- Fix mobile numpad tap feedback on iOS

## [0.0.4] - 2026-04-09

### Changed
- Replace Finance Trends view with the new Asset view.
- Update related dashboard/chart rendering and styling for the new view flow.

### Fixed
- Stabilize UI tests for the updated view behavior.

## [0.0.3] - 2026-04-08

### Fixed
- Prevent iOS dashboard navigation buttons from wrapping in longer locales.
- Improve archived wallet settings UX.

## [0.0.2] - 2026-04-08

### Added
- `createdAt` field on each transaction for stable same-date ordering
- Transactions on the same date now sort by creation time (newest first)

### Fixed
- iOS touch event handling and lint issues
- Mobile detail view now shows correct wallet name

## [0.0.1] - 2026-04-06

### Added
- Initial release
- Finance Overview with monthly income / expense summary, account balances, net asset, asset allocation pie chart, and category pie charts (legends show name, amount, and percentage)
- Transactions view with multi-select type filter, category checklist dropdown, keyword search on notes, sticky subtotals, inline edit and delete
- Finance Trends view with 3 / 6 / 12-month income/expense bar chart, category trend line chart, net asset line chart, and per-account balance trend
- Multiple account types: cash, bank, credit card (with debt tracking)
- Custom expense and income categories
- Credit card repayment workflow with automatic debt calculation
- iOS Shortcuts support via `obsidian://penny-wallet` URI handler
- Bilingual support: English and Traditional Chinese
- Plain Markdown storage — one file per month, compatible with Git sync and Dataview
- Config stored as `.penny-wallet.json` at vault root
