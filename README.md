# GitHub: Mark tests viewed

A small Chrome extension for reviewing GitHub pull requests. One click marks every test file as **Viewed**, so only the real code is left to review.

Works on the PR **Files changed** page (both the new `/changes` page and the classic `/files` page) in Chrome, Arc, Edge, Brave and other Chromium browsers.

## What it does

On a PR's Files changed page, three buttons show at the bottom right:

| Button | Shortcut | What it does |
|---|---|---|
| **Mark tests viewed** | `Alt+Shift+T` (`⌥⇧T` on Mac) | Marks every unviewed test file as Viewed |
| **Undo** | `Alt+Shift+U` (`⌥⇧U`) | Unviews only the test files this extension marked on this PR. Files you marked yourself stay Viewed |
| **Unview all** | none (set one if you want) | Unviews every file in the PR. Click it twice, so one stray click cannot wipe your progress |

The toolbar icon does the same as **Mark tests viewed**.

Long PRs: GitHub draws some files late, so one click works in passes. It marks what is on the page, scrolls to the files that are not drawn yet, and looks again until a pass finds nothing left (at most 60 seconds). The button shows progress, for example `Marking 12/30, pass 2...`, and your scroll position comes back at the end. Undo and Unview all work the same way.

A file counts as a test file when its path matches any of these:

- `*.test.*` or `*.spec.*` (`.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, ...)
- `*.snap`
- anything inside a `__tests__/`, `__mocks__/`, `__snapshots__/`, `test/`, `tests/`, `e2e/`, `fixture/` or `fixtures/` folder

To change the list, edit `TEST_FILE` at the top of `content.js`, then reload the extension.

## Install

It is not on the Chrome Web Store, so you load it yourself. It takes about a minute.

1. **Download** the latest zip from the [Releases page](https://github.com/mamedium/gh-mark-tests-viewed/releases/latest) (the `gh-mark-tests-viewed-vX.Y.Z.zip` file).
2. **Unzip** it and move the `gh-mark-tests-viewed` folder somewhere it can stay, for example your home folder. Do not delete the folder later, the browser loads the extension from it.
3. **Open the extensions page:**
   - Chrome: `chrome://extensions`
   - Arc: `arc://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and pick the `gh-mark-tests-viewed` folder (the one that has `manifest.json` in it).
6. Open any PR's Files changed page. The blue **Mark tests viewed** button shows at the bottom right.

If a shortcut does not work, another extension or the browser may already use it. Set your own at `chrome://extensions/shortcuts` (or `arc://extensions/shortcuts`).

Prefer git? Clone the repo instead of steps 1 and 2:

```bash
git clone https://github.com/mamedium/gh-mark-tests-viewed.git
```

### Chrome, from a local clone

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick your clone folder (the one with `manifest.json`).
4. Optional: pin it from the puzzle icon in the toolbar, and check the shortcuts at `chrome://extensions/shortcuts`.
5. Refresh any open GitHub PR tabs.

After a `git pull`, click the reload icon on the extension card, then refresh GitHub.

## Update

1. Download the new zip and replace the files in your `gh-mark-tests-viewed` folder (or `git pull` in your clone).
2. Open the extensions page and click the **reload** icon on the extension card.
3. Refresh any open GitHub tabs.

## Uninstall

Click **Remove** on the extension card, then delete the folder.

## Privacy

The extension runs only on `github.com`. It asks for no extra permissions, sends nothing anywhere and collects no data. It clicks GitHub's own **Viewed** toggles for you, one file at a time. To make **Undo** work, it saves the list of files it marked in your browser's local storage for github.com, per PR.

## When it stops working

It finds files through GitHub's page structure. If GitHub changes that page, the button may say "No unviewed test files" even when there are some. Please open an issue.

## License

MIT
