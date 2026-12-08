// Runs the complete content script in the test runner's CDP browser and
// checks the dotted marks on saved words and their hover card.
// Run with tests/run-all.js, or directly with the server/browser on 8793/9333.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

let ws, page, nextId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timed out: ${method}`)); }, 15000);
  pending.set(id, { resolve, reject, timer });
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function waitFor(expression, label) {
  assert.equal(await evaluate(`(async () => {
    for (let i = 0; i < 150; i++) {
      if (${expression}) return true;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return false;
  })()`), true, label);
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function moveTo(point, buttons = 0) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, buttons, button: buttons ? 'left' : 'none' });
}
async function clickAt(point) {
  await moveTo(point);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
}
async function pressEscape() {
  const base = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
const wordPoint = (selector, word, nth = 0, frac = 0.5) => evaluate(`wordPoint(${JSON.stringify(selector)}, ${JSON.stringify(word)}, ${nth}, ${frac})`);
const marked = (selector = 'body') => evaluate(`markedTexts(${JSON.stringify(selector)})`);
const cardShown = () => evaluate('!!cardEl()');
const cardText = selector => evaluate(`cardEl() ? [...cardEl().querySelectorAll(${JSON.stringify(selector)})].map(el => el.textContent) : null`);
const blank = { x: 960, y: 690 };

async function run() {
  page = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data), task = pending.get(message.id);
    if (task) {
      pending.delete(message.id);
      clearTimeout(task.timer);
      message.error ? task.reject(message.error) : task.resolve(message.result);
    }
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');

  const daysAgo = days => new Date(Date.now() - days * 86400000 - 60000).toISOString();
  const history = [
    { id: 'e1', word: 'Ephemeral', definition: 'Lasting a **very** short time.\n\n## Usage\nSee [the note](https://example.com).', listId: 'one', timestamp: daysAgo(3) },
    { id: 'e2', word: 'ephemeral', definition: 'A second meaning.', listId: 'two', timestamp: daysAgo(10) },
    { id: 'e3', word: 'EPHEMERAL ', definition: 'A third meaning.', listId: 'one', timestamp: daysAgo(20) },
    { id: 'c1', word: 'cell', definition: 'The basic unit of life.', listId: 'one', timestamp: daysAgo(1) },
    { id: 's1', word: 'Silicon Valley', definition: 'A tech region.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'f1', word: 'finite', definition: 'Bounded.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'k1', word: 'café', definition: 'A coffee shop.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'b1', word: '银行', definition: 'Bank.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'p1', word: 'C++', definition: 'A language.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'n1', word: 'Node.js', definition: 'A runtime.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'u1', word: 'ephemeral: Simpler', definition: 'Short-lived.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'a1', word: 'a', definition: 'The letter a.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'l1', word: 'one two three four five six seven', definition: 'Too long.', listId: 'one', timestamp: daysAgo(1) },
    { id: 'x1', word: 'Danger word', definition: '<img src=x onerror="window.pwned = 1">Not markup', listId: 'gone', timestamp: daysAgo(1) }
  ];
  // The worker's index: distinct normalized words of explained entries.
  const indexWords = [...new Set(history.map(item => item.word.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()))].sort();

  await evaluate(`
    document.title = 'Saved word marks test';
    document.body.style.margin = '0';
    document.body.innerHTML = \`
      <main style="font: 18px/28px sans-serif; width: 760px; margin: 20px 40px">
        <p id="p1">An Ephemeral glow. Ephemerality is not marked. The cell divides; cellular is not.</p>
        <p id="p2">Silicon
            Valley startups and SILICON VALLEY again.</p>
        <p id="p3">ＥＰＨＥＭＥＲＡＬ in full width, a ﬁnite ligature, a cafe\\u0301 with an accent, and 我去银行取钱。</p>
        <p id="p4">Use C++ and Node.js today.</p>
        <p id="p5"><code>ephemeral in code</code> <span id="editor" contenteditable="true">ephemeral in an editor</span> <textarea>ephemeral</textarea> <button>ephemeral</button></p>
        <p id="p6">Follow-up: ephemeral: Simpler marks only the word. A lone a is left alone. One two three four five six seven.</p>
        <p id="split">Silicon <b>Valley</b> split across tags.</p>
        <p id="danger">Danger word here.</p>
        <p id="tail">Ends with cell</p>
        <script>/* ephemeral */</script>
        <div style="height: 1500px"></div>
      </main>\`;

    window.syncData = { uiTheme: 'dark', markSavedWordsOnPages: true, defaultModelId: 'm1', models: [{ id: 'm1', name: 'Model one' }] };
    window.localData = {
      history: ${JSON.stringify(history)},
      wordLists: [{ id: 'one', name: 'Words' }, { id: 'two', name: 'Biology' }],
      savedWordIndex: { version: 1, words: ${JSON.stringify(indexWords)} }
    };
    window.changeListeners = [];
    window.messageListeners = [];
    window.requests = [];
    window.errors = [];
    window.addEventListener('error', event => errors.push(event.message));
    window.chrome = {
      runtime: {
        getURL: p => 'http://127.0.0.1:8793/' + p,
        lastError: null,
        onMessage: { addListener: listener => messageListeners.push(listener) },
        sendMessage(message, callback) {
          requests.push(structuredClone(message));
          let response = {};
          if (message.type === 'getAiDefinition') response = { definition: 'Meaning of ' + message.word, usedModelName: message.modelId };
          else if (message.type === 'getLists' || message.type === 'getWordLists') response = { lists: [{ id: 'one', name: 'Words' }], lastUsedListId: 'one' };
          if (callback) setTimeout(() => callback(response), 0);
        }
      },
      storage: {
        local: {
          get(defaults, callback) {
            (window.localReadKeys ||= []).push(...(Array.isArray(defaults) ? defaults : typeof defaults === 'string' ? [defaults] : Object.keys(defaults)));
            const result = Array.isArray(defaults)
              ? Object.fromEntries(defaults.map(key => [key, localData[key]]))
              : typeof defaults === 'string' ? { [defaults]: localData[defaults] } : { ...defaults, ...localData };
            setTimeout(() => callback(structuredClone(result)), 0);
          },
          set: (values, callback) => { Object.assign(localData, structuredClone(values)); if (callback) setTimeout(callback, 0); },
          remove: (keys, callback) => { [].concat(keys).forEach(key => delete localData[key]); if (callback) setTimeout(callback, 0); }
        },
        sync: {
          get(defaults, callback) {
            const result = Array.isArray(defaults)
              ? Object.fromEntries(defaults.map(key => [key, syncData[key]]))
              : { ...defaults, ...syncData };
            setTimeout(() => callback(structuredClone(result)), 0);
          },
          set: (values, callback) => { Object.assign(syncData, structuredClone(values)); if (callback) setTimeout(callback, 0); }
        },
        onChanged: { addListener: listener => changeListeners.push(listener) }
      }
    };
    const update = (area, store) => values => {
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: store[key], newValue: value };
        store[key] = value;
      }
      changeListeners.forEach(listener => listener(changes, area));
    };
    window.updateSync = update('sync', syncData);
    window.updateLocal = update('local', localData);
    window.aiRequests = () => requests.filter(request => request.type === 'getAiDefinition');

    // The marked text, in document order, inside the given element.
    window.markedTexts = selector => {
      const root = document.querySelector(selector);
      const marks = [];
      for (const [node, hits] of savedMarks.hits) {
        if (!root.contains(node)) continue;
        for (const hit of hits) marks.push({ node, start: hit.start, text: node.data.slice(hit.start, hit.end) });
      }
      marks.sort((a, b) => a.node === b.node ? a.start - b.start
        : (a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      return marks.map(mark => mark.text);
    };
    window.registered = () => CSS.highlights.get('ai-infopedia-saved-word');
    window.cardHost = () => document.querySelector('[data-ai-saved-word-card]');
    window.cardEl = () => cardHost() && cardHost().shadowRoot.querySelector('.card');
    window.cardButton = label => [...cardEl().querySelectorAll('button')].find(b => b.textContent === label);
    window.centerOf = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    window.wordPoint = (selector, word, nth, frac) => {
      const walker = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let at = node.data.indexOf(word); at !== -1; at = node.data.indexOf(word, at + 1)) {
          if (seen++ < nth) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + word.length);
          const rect = range.getBoundingClientRect();
          return { x: rect.left + rect.width * frac, y: rect.top + rect.height / 2, right: rect.right, bottom: rect.bottom, top: rect.top };
        }
      }
      throw new Error('word not found: ' + word);
    };
    window.bodyBefore = document.body.innerHTML;
    1;
  `);
  await evaluate(fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8'));

  // Marks: whole words and phrases, matched like Saved Word Recognition.
  await waitFor('savedMarks.count > 0 && !savedMarks.scanTimer', 'the page is scanned');
  assert.deepEqual(await marked('#p1'), ['Ephemeral', 'cell'], 'whole words only, any case: not inside "Ephemerality" or "cellular"');
  assert.deepEqual(await marked('#p2'), ['Silicon\n            Valley', 'SILICON VALLEY'], 'a phrase across a line break, and in capitals');
  assert.deepEqual(await marked('#p3'), ['ＥＰＨＥＭＥＲＡＬ', 'ﬁnite', 'café', '银行'],
    'full-width letters, a ligature, a combining accent (each marked whole), and a word in text without spaces');
  assert.deepEqual(await marked('#p4'), ['C++', 'Node.js'], 'terms with punctuation');
  assert.deepEqual(await marked('#p5'), [], 'nothing in code, editors, fields or buttons');
  assert.deepEqual(await marked('#p6'), ['ephemeral'], 'follow-up entries, lone letters and long entries are not terms');
  assert.deepEqual(await marked('#split'), [], 'a phrase split across tags is not matched');
  assert.equal(await evaluate('registered() === savedMarks.highlight && registered().size === savedMarks.count'), true,
    'every mark is in the registered highlight');
  assert.equal(await evaluate('document.body.innerHTML === bodyBefore'), true, 'the page\'s DOM is not changed');
  assert.equal(await evaluate('!!document.querySelector("style[data-ai-saved-word-marks]")'), true, 'the ::highlight style is on the page');
  assert.equal(await evaluate('localReadKeys.includes("savedWordIndex") && !localReadKeys.includes("history")'), true, 'only the index is read until a card shows');

  // Hover card.
  assert.equal(await cardShown(), false, 'no card before hovering');
  const ephemeral = await wordPoint('#p1', 'Ephemeral');
  await moveTo(ephemeral);
  await sleep(120);
  assert.equal(await cardShown(), false, 'the card waits for the pointer to rest');
  await waitFor('!!cardEl()', 'resting on a mark shows the card');
  assert.deepEqual(await cardText('.word'), ['Ephemeral'], 'the saved word');
  assert.deepEqual(await cardText('.tag'), ['Saved · 3 meanings'], 'how many meanings are saved');
  assert.deepEqual(await cardText('.meta'), ['Words · 3 days ago', 'Biology · 10 days ago'], 'list and age of the two newest');
  const definitions = await cardText('.definition');
  assert.equal(definitions[0], 'Lasting a very short time.\n\nUsage\nSee the note.', 'Markdown shown as plain text');
  assert.deepEqual(await cardText('.more'), ['1 more meaning in Saved Words'], 'the rest are counted');
  // The set position: the box itself slides 2px while it fades in.
  assert.ok(Math.abs(await evaluate('parseFloat(cardEl().style.top)') - (ephemeral.bottom + 6)) < 1, 'below the word');
  assert.equal(await evaluate('cardEl().getAttribute("role")'), 'tooltip', 'a tooltip');
  assert.equal(await evaluate('cardHost().getAttribute("data-theme")'), 'dark', 'in the popup theme');
  assert.equal(await evaluate('aiRequests().length'), 0, 'hovering asks the model nothing');

  // Into the card and back out.
  const cardCenter = await evaluate('centerOf(cardEl())');
  await moveTo({ x: ephemeral.x, y: ephemeral.bottom + 3 });
  await moveTo(cardCenter);
  await sleep(500);
  assert.equal(await cardShown(), true, 'moving into the card keeps it open');
  await moveTo(blank);
  await waitFor('!cardEl()', 'leaving the card hides it');

  // Past the end of a line the caret snaps to the last word: no card.
  const tailCell = await wordPoint('#tail', 'cell');
  await moveTo({ x: tailCell.right + 120, y: tailCell.y });
  await sleep(600);
  assert.equal(await cardShown(), false, 'blank space after a marked word shows nothing');
  await moveTo(tailCell);
  await waitFor('!!cardEl()', 'the word itself does');
  assert.deepEqual(await cardText('.tag'), ['Saved'], 'one meaning');
  await pressEscape();
  assert.equal(await cardShown(), false, 'Esc hides the card');

  // Stored text is shown as text.
  await moveTo(blank);
  await moveTo(await wordPoint('#danger', 'Danger word'));
  await waitFor('!!cardEl()', 'card for the second phrase');
  assert.deepEqual(await cardText('.definition'), ['<img src=x onerror="window.pwned = 1">Not markup'], 'a definition with markup is shown as text');
  assert.deepEqual(await cardText('.meta'), [`Unlisted · 1 day ago`], 'a deleted list reads Unlisted');
  assert.equal(await evaluate('cardEl().querySelectorAll("img").length + (window.pwned ? 1 : 0)'), 0, 'no element made from it');
  await evaluate('window.scrollBy(0, 1), 1');
  await waitFor('!cardEl()', 'scrolling hides the card');
  await evaluate('window.scrollTo(0, 0), 1');

  // Nothing while a button is held (selecting text).
  await moveTo(blank);
  await moveTo(await wordPoint('#p1', 'cell'), 1);
  await sleep(600);
  assert.equal(await cardShown(), false, 'no card while the button is down');

  // Nor over text the user has selected (about to use Ask AI).
  await moveTo(blank);
  await evaluate(`(() => {
    const node = document.querySelector('#p1').firstChild, at = node.data.indexOf('cell');
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 4);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  })(), 1`);
  await moveTo(await wordPoint('#p1', 'cell'));
  await sleep(600);
  assert.equal(await cardShown(), false, 'no card over selected text');
  await moveTo(await wordPoint('#p1', 'Ephemeral'));
  await waitFor('!!cardEl()', 'another mark in the same text still shows its card');
  assert.deepEqual(await cardText('.word'), ['Ephemeral'], 'for that mark');
  await moveTo(blank);
  await waitFor('!cardEl()', 'hidden on leaving');
  await evaluate(`(() => {
    const node = document.querySelector('#p1').firstChild, at = node.data.indexOf('Ephemerality');
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, node.data.indexOf('cell'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  })(), 1`);
  await moveTo(await wordPoint('#p1', 'cell', 0, 0.6));
  await waitFor('!!cardEl()', 'a selection that ends where the mark starts does not block it');
  await moveTo(blank);
  await waitFor('!cardEl()', 'hidden again');
  await evaluate('getSelection().removeAllRanges(), 1');
  await moveTo(await wordPoint('#p1', 'cell', 0, 0.3));
  await waitFor('!!cardEl()', 'the card shows once the selection is gone');
  await moveTo(blank);
  await waitFor('!cardEl()', 'and hides again');

  // Explain again opens the regular popup with the sentence as context.
  await moveTo(blank);
  await moveTo(await wordPoint('#p1', 'Ephemeral'));
  await waitFor('!!cardEl()', 'card again');
  await clickAt(await evaluate('centerOf(cardButton("Explain again"))'));
  await waitFor('aiRequests().length === 1', 'Explain again sends a lookup');
  const request = (await evaluate('aiRequests()'))[0];
  assert.equal(request.word, 'Ephemeral', 'for the word as written on the page');
  assert.equal(request.context.sentence, 'An Ephemeral glow.', 'with its sentence');
  assert.equal(request.context.pageTitle, 'Saved word marks test', 'and the page title');
  assert.equal(await cardShown(), false, 'the card closes');
  await waitFor('activePopups.length === 1', 'the popup opens');
  await pressEscape();
  await waitFor('activePopups.length === 0', 'Esc closes the popup');

  // Saved Words opens the list in the settings page.
  await moveTo(blank);
  await moveTo(await wordPoint('#p1', 'cell'));
  await waitFor('!!cardEl()', 'card for cell');
  await clickAt(await evaluate('centerOf(cardButton("Saved Words"))'));
  assert.deepEqual((await evaluate('requests.filter(r => r.type === "openOptionsTab")')).map(r => r.tab), ['history-content'], 'opens Saved Words');
  assert.equal(await cardShown(), false, 'the card closes');

  // The card follows the popup theme.
  await evaluate(`updateSync({ uiTheme: 'light' })`);
  await moveTo(blank);
  await moveTo(await wordPoint('#p2', 'SILICON VALLEY'));
  await waitFor('!!cardEl()', 'card in the light theme');
  assert.equal(await evaluate('cardHost().getAttribute("data-theme")'), 'light', 'light theme');
  assert.equal(await evaluate('getComputedStyle(cardEl()).backgroundColor'), 'rgb(255, 255, 255)', 'light background');
  await moveTo(blank);
  await waitFor('!cardEl()', 'card hidden');

  // Pages that change: new text, edited text, removed text.
  await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', '<p id="added">A new ephemeral paragraph.</p>'), 1`);
  await waitFor(`markedTexts('#added').length === 1`, 'added text is marked');
  await evaluate(`document.querySelector('#added').firstChild.data = 'Nothing saved here.', 1`);
  await waitFor(`markedTexts('#added').length === 0`, 'edited text loses its mark');
  const before = await evaluate('savedMarks.count');
  await evaluate(`document.querySelector('#p4').remove(), 1`);
  await waitFor(`savedMarks.count === ${before - 2}`, 'removed text drops its marks');
  await evaluate(`document.querySelector('#editor').append(' cell'), 1`);
  await sleep(700);
  assert.deepEqual(await marked('#p5'), [], 'text typed into an editor stays unmarked');
  assert.equal(await evaluate('registered().size === savedMarks.count'), true, 'the highlight matches');

  // Text shown, hidden or made editable later.
  await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', '<p id="later" hidden>A hidden ephemeral answer.</p>'), 1`);
  await sleep(700);
  assert.deepEqual(await marked('#later'), [], 'hidden text is not marked');
  await evaluate(`document.querySelector('#later').hidden = false, 1`);
  await waitFor(`markedTexts('#later').length === 1`, 'shown later: marked');
  await evaluate(`document.querySelector('#later').setAttribute('contenteditable', ''), 1`);
  await waitFor(`markedTexts('#later').length === 0`, 'made editable: unmarked');
  await evaluate(`document.querySelector('#later').removeAttribute('contenteditable'), 1`);
  await waitFor(`markedTexts('#later').length === 1`, 'editable no more: marked again');

  // A new saved word, and a deleted one.
  await evaluate(`updateLocal({ savedWordIndex: { version: 1, words: [...localData.savedWordIndex.words, 'startups'].filter(w => w !== 'cell') } })`);
  await waitFor(`markedTexts('#p2').includes('startups')`, 'a newly saved word is marked');
  assert.deepEqual(await marked('#p1'), ['Ephemeral'], 'a deleted word is not');

  // The page clearing the registry does not remove the marks for good.
  await evaluate('CSS.highlights.clear(), 1');
  await evaluate(`document.querySelector('main').append(document.createElement('div')), 1`);
  await waitFor('registered() === savedMarks.highlight', 'registered again');

  // The setting.
  await evaluate(`updateSync({ markSavedWordsOnPages: false })`);
  assert.equal(await evaluate('CSS.highlights.has("ai-infopedia-saved-word")'), false, 'off: no highlight');
  assert.equal(await evaluate('!!document.querySelector("style[data-ai-saved-word-marks]")'), false, 'off: no style');
  assert.equal(await evaluate('savedMarks.count'), 0, 'off: no marks');
  await moveTo(await wordPoint('#p1', 'Ephemeral'));
  await sleep(500);
  assert.equal(await cardShown(), false, 'off: no card');
  await evaluate(`updateSync({ markSavedWordsOnPages: true })`);
  await waitFor(`markedTexts('#p1').length === 1`, 'on again: marked');

  // A page full of one saved word stops at the mark limit.
  await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', '<p id="many">' + 'ephemeral '.repeat(2500) + '</p>'), 1`);
  await waitFor('savedMarks.count === SAVED_MARK_MAX_RANGES', 'marks stop at the limit');
  await sleep(300);
  assert.equal(await evaluate('registered().size'), await evaluate('SAVED_MARK_MAX_RANGES'), 'no more are added');

  assert.equal(await evaluate('document.body.querySelector("[data-ai-saved-word-card]")'), null, 'the card never lives in the body');
  assert.deepEqual(await evaluate('errors'), [], 'no page errors');
  console.log('Saved word marks passed: whole-word and phrase matching (case, width, ligatures, accents, no-space scripts, punctuation), skipped code/editors/fields, non-terms left out, DOM untouched, hover card (delay, meanings, plain text, safe text, theme, stays while hovered, hides on leave/Esc/scroll, nothing past line ends or while selecting), Explain again with context, Saved Words, live page edits, text shown/hidden/made editable later, index changes, registry re-registration, setting, and the mark limit.');
}

run().then(async () => {
  ws.close();
  await fetch(`http://127.0.0.1:9333/json/close/${page.id}`).catch(() => {});
}).catch(async error => {
  console.error('Saved word marks test FAILED:', error && error.stack || error);
  try { ws.close(); } catch (e) {}
  if (page) await fetch(`http://127.0.0.1:9333/json/close/${page.id}`).catch(() => {});
  process.exit(1);
});
