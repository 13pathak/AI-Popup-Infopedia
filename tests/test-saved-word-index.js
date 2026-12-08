// The worker's compact saved-word index that the page marks read.
// Loads the real background.js under a chrome stub: node tests/test-saved-word-index.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const clone = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

function harness(initial) {
  const store = clone(initial);
  const writes = [];
  const listeners = { message: [], changed: [], installed: [], startup: [] };
  const event = list => ({ addListener: fn => list && list.push(fn) });
  const area = backing => ({
    get(keys, callback) {
      const data = {};
      for (const key of Array.isArray(keys) ? keys : Object.keys(keys)) data[key] = backing[key] ?? keys[key];
      const result = clone(data);
      if (!callback) return Promise.resolve(result);
      queueMicrotask(() => callback(result));
    },
    set(data, callback) {
      writes.push(clone(data));
      queueMicrotask(() => {
        Object.assign(backing, clone(data));
        if (callback) callback();
      });
    }
  });
  const chrome = {
    runtime: {
      lastError: null, id: 'test', getURL: p => p,
      onMessage: event(listeners.message), onStartup: event(listeners.startup), onInstalled: event(listeners.installed)
    },
    storage: { local: area(store), sync: area({}), session: area({}), onChanged: event(listeners.changed) },
    commands: { onCommand: event() }, alarms: { create() {}, get() {}, onAlarm: event() },
    tabs: { onCreated: event(), onRemoved: event() }, downloads: { onChanged: event() },
    webNavigation: { onBeforeNavigate: event(), onCommitted: event() }, webRequest: { onBeforeRequest: event(), onHeadersReceived: event() },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {}, setBadgeTextColor() {} }
  };
  const worker = vm.createContext({ chrome, console, setTimeout, clearTimeout, URL, TextDecoder, TextEncoder, AbortController });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8'), worker);
  const indexWrites = () => writes.filter(write => 'savedWordIndex' in write);
  const change = (key, newValue) => listeners.changed.forEach(fn => fn({ [key]: { newValue } }, 'local'));
  const send = request => new Promise(resolve => {
    let async = false;
    for (const fn of listeners.message) {
      if (fn(clone(request), {}, resolve) === true) async = true;
    }
    if (!async) resolve(undefined);
  });
  return { store, worker, listeners, indexWrites, change, send };
}

async function run() {
  const history = [
    { word: 'Ephemeral', definition: 'Short-lived.' },
    { word: '  ephemeral ', definition: 'Another meaning.' },
    { word: 'ＣＥＬＬ', definition: 'Unit of life.' },
    { word: 'Silicon\n  Valley', definition: 'A region.' },
    { word: 'Unexplained clip', definition: '', modelName: 'clip' },
    { word: 'No definition field' },
    { word: 'x'.repeat(81), definition: 'Too long to be a term.' },
    { word: 42, definition: 'Not a word.' },
    null
  ];
  const h = harness({ history });

  assert.deepEqual([...h.worker.computeSavedWordIndex(history)], ['cell', 'ephemeral', 'silicon valley'],
    'distinct normalized words of explained entries, sorted; clips without a meaning and over-long entries left out');
  assert.deepEqual([...h.worker.computeSavedWordIndex(undefined)], [], 'no history: an empty index');

  // Built on install and on startup.
  h.listeners.installed.forEach(fn => fn({ reason: 'update' }));
  await settle();
  assert.deepEqual(h.store.savedWordIndex, { version: 1, words: ['cell', 'ephemeral', 'silicon valley'] }, 'built on install');
  h.listeners.startup.forEach(fn => fn());
  await settle();
  assert.equal(h.indexWrites().length, 1, 'startup with the same words writes nothing');

  // A history write that leaves the words alone (a flashcard rating) does not rewrite the index.
  const rated = clone(history);
  rated[0].stability = 12;
  h.change('history', rated);
  await settle();
  assert.equal(h.indexWrites().length, 1, 'same words: no write, so pages do not scan again');

  // A new word, then a deletion.
  h.change('history', [...rated, { word: 'Startup', definition: 'A new company.' }]);
  await settle();
  assert.deepEqual(h.store.savedWordIndex.words, ['cell', 'ephemeral', 'silicon valley', 'startup'], 'a new word is added');
  h.change('history', rated.filter(item => !item || item.word !== 'ＣＥＬＬ'));
  await settle();
  assert.deepEqual(h.store.savedWordIndex.words, ['ephemeral', 'silicon valley'], 'a deleted word is removed');
  h.change('history', undefined);
  await settle();
  assert.deepEqual(h.store.savedWordIndex.words, [], 'cleared history: an empty index');

  // Quick successive changes land in order.
  h.change('history', [{ word: 'one', definition: 'd' }]);
  h.change('history', [{ word: 'two', definition: 'd' }]);
  await settle();
  assert.deepEqual(h.store.savedWordIndex.words, ['two'], 'the last change wins');

  // A page that finds no index asks for one.
  const fresh = harness({ history: [{ word: 'Fresh', definition: 'New.' }] });
  assert.equal((await fresh.send({ type: 'buildSavedWordIndex' })).ok, true, 'the message is answered');
  assert.deepEqual(fresh.store.savedWordIndex.words, ['fresh'], 'and the index is built');

  console.log('Saved word index passed: normalized distinct words, explained entries only, length limit, built on install/startup and on request, rewritten only when the words change, ordered writes.');
}

run().catch(error => {
  console.error('Saved word index test FAILED:', error && error.stack || error);
  process.exit(1);
});
