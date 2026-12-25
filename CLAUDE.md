# AI Popup Infopedia

A Manifest V3 browser extension in plain JavaScript, with no build step and no dependencies to install. It explains selected text with the user's own AI models, and has a PDF viewer, saved word lists and flashcards. It is published on the Chrome Web Store.

Read `docs/PRODUCT.md` before changing how anything looks or behaves.

## Commands

```bash
node tests/run-all.js        # everything: unit tests, then real-browser tests in headless Edge or Chrome (about 2.5 minutes)
node tests/test-fsrs.js      # any single tests/test-*.js file runs on its own in seconds
```

Needs Node.js 22 or newer, and ports 8793 and 9333 free. `tests/README.md` says what each file covers.

## Where things are

| File | What it does |
|---|---|
| `content.js` | the popup on web pages, selection buttons, word cursor, marks on saved words |
| `background.js` | AI requests, web search, pronunciation, backups, opening PDFs in the viewer |
| `options.html`, `options.js` | settings, history, lists, flashcards |
| `popup.html`, `popup.js` | the small toolbar popup |
| `fsrs.js`, `fsrs-optimizer.worker.js` | flashcard scheduling |
| `pdf/web/` | our PDF viewer; `pdf/build/` is PDF.js itself, don't edit it |

`content.js`, `options.js` and `background.js` are very long. Search for the function you need instead of reading the whole file.

## Rules for code

- `content.js` runs on every page and in every frame. Keep the popup inside its shadow DOM, and never let its styles or key presses reach the page.
- Users' words, notes and highlights live in `chrome.storage`. A change to a stored format must still read the old one.
- API keys stay on the user's device. Never log them.
- If a change affects what leaves the browser, update `privacy_policy.md` in the same commit.
- Tests must close their browser properly. Killing it leaves dead entries in Windows Alt+Tab.
- Make one commit per fix or feature, so any one can be reverted alone.

## Releasing

Only when asked:

1. Bump `version` in `manifest.json` and commit it as `chore(release): bump version to X.Y.Z`.
2. Make a zip of only what the extension loads: `manifest.json`, the root `.html` and `.js` files, `icons/`, `fonts/` and `pdf/`. Leave out `tests/`, `docs/`, `.claude/` and the Markdown files.
3. The owner uploads the zip to the Chrome Web Store.

## Working for the owner

These apply when you work for the owner (GitHub `13pathak`). Anyone else: use a branch and open a pull request.

- When work is done and tests pass, commit and push to `main` without asking.
- If the next step is obvious and reversible, do it. Ask only before deleting, publishing, spending money, or a real design choice.
- Commits credit the owner only. No `Co-Authored-By: Claude`, "Generated with" or session-link lines. If `git config user.name` says `Claude`, as in cloud sessions, run this before the first commit:

  ```bash
  git config user.name "Ram Krishan Pathak"
  git config user.email "229026118+13pathak@users.noreply.github.com"
  ```
