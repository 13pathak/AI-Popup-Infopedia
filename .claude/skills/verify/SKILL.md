---
name: verify
description: Prove an AI Popup Infopedia change works in a real browser. Runs the full test suite, then checks the changed screen by eye against docs/PRODUCT.md. Use before every commit that touches extension code, and whenever asked whether something works.
---

# Verify AI Popup Infopedia

## 1. Run the suite

```bash
node tests/run-all.js
```

- It must end with `Tests Finished (exit code: 0)`. Earlier lines that mention "failed" are often tests of failure handling; lines that start with `FAIL:` are real.
- It takes about 2.5 minutes, so run it in the background and look at the change meanwhile.
- If the port is taken, another run is still going. Wait for it.
- `NO XREF` means git changed the line endings of `tests/test_highlight.pdf`. Restore it with `git checkout -- tests/test_highlight.pdf`.

## 2. Cover the change

- Bug fix: add a check that fails without your fix.
- New behaviour: extend the closest `tests/e2e-*.js` file and add any new file to `tests/run-all.js` and `tests/README.md`.
- Use real mouse and key events, as the existing browser tests do. Calling the function directly misses focus and shortcut bugs.

## 3. Look at it

For anything visible, take a screenshot before and after, in light and dark themes, in a narrow and a wide window. Compare them with `docs/PRODUCT.md`:

- Does the popup still open at the side, in full?
- Are the save bookmark, chips and input all visible without scrolling?
- Did you add a box, border or unlabelled icon?

If you changed key handling, type in the popup on a page with its own shortcuts and check that the page doesn't react.

## 4. Report

Show the before and after screenshots, the suite's last line, and anything you could not test. The Chrome Web Store build, real AI providers and Google Docs itself are not covered by the suite, so say so when they matter.
