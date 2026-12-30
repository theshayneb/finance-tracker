# Finance Tracker: notes for Claude Code

A personal fork of the PennyWallet Obsidian plugin, shown in Obsidian as "Finance Tracker". The owner is the only user. Keep the plugin id `penny-wallet-mod`: changing it would orphan the installed plugin and its synced `data.json`.

**Scope:** this repository is only the finance plugin. Never add journal, mood, weather or other non-finance features here (a "Journal insights" commit landed here by mistake once and had to be reverted). If a task is about a different project, stop and tell the owner this is the wrong repository instead of making changes.

## Workflow

- Push finished, checked work straight to `main`. No pull requests, no asking first.
- Every change that ships gets a new patch version (0.0.x) and a GitHub release:
  1. Bump the version in `manifest.json`, `package.json` and `package-lock.json` (the top-level `version` and `packages[""].version`), and add it to the top of `versions.json` mapped to `manifest.json`'s `minAppVersion`.
  2. Add a `## [x.y.z] - YYYY-MM-DD` entry at the top of `CHANGELOG.md`. The release workflow uses it as the release notes and fails without it.
  3. Commit and push to `main`, then publish the release with `.github/workflows/release.yml`, which builds the plugin and attaches `main.js`, `manifest.json` and `styles.css`. Either push the tag `x.y.z` (no `v` prefix) pointing at that commit, or, where tag pushes are blocked (cloud sessions), run the "Release Plugin" workflow on `main` with the input `version: x.y.z`; it creates the tag itself.
  4. Tell the owner the version number. Don't give them git commands; they use the GitHub web interface.
- Never reuse a version number that was already tagged or released.

## Checks before pushing

```
npm run lint        # eslint + tsc
npm run lint:i18n   # one known warning: 'tagPicker.tooLong' (CJK)
npm run lint:css
npm test
npm run build
```

## Things to know

- Settings live in the plugin's `data.json` (synced by Obsidian Sync). The old vault-root `.penny-wallet.json` is only read once, for migration.
- UI strings go in `src/i18n.ts` in both `zh-TW` and `en`; the Obsidian lint rules require sentence case.
- Don't give subclasses of Obsidian classes members that may clash with undocumented internals (e.g. `isOpen` on `AbstractInputSuggest`); use a `pw` prefix.
- On the owner's Android phone, settings synced from another device may only appear after fully closing and reopening Obsidian.
- Sync safety (the owner's desktop is always on; phone and tablet sync rarely and work offline):
  - Settings are merged per entry, never replaced: `src/configMerge.ts` stamps edits at save time, keeps tombstones, and `WalletFile.saveConfig`/`reconcileConfig` read, merge, then write. Edit the config and call `saveConfig()`; don't write data.json any other way.
  - Month files are only changed through `WalletFile.modifyMonth` (inside `vault.process`), never by writing a copy read earlier.
  - Automatic work (recording subscriptions, startup file repairs) runs only where "Run background tasks on this device" is on (`src/device.ts`, local storage, stored as 'on'/'off': Obsidian's `saveLocalStorage` drops any falsy value such as `false`) and after `syncSettled()`.
- Settings page: headings come from `src/settings/headings.ts` (`FoldingHeadings`), and every one folds (state per device, local storage `pw-folded-settings`). The owner wants the same layout in all their plugins: This device first, everyday settings in view, a rarely needed setting under "More" in its own part, and Advanced last, only for what affects the whole plugin. `tests/unit/settingsScreen.test.ts` lists every setting under its heading; add new ones there.
