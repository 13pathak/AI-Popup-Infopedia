// The toolbar icon opens the launcher popup (popup.html via "default_popup"
// in the manifest): one click now offers both flashcard review and the
// options page. chrome.action.onClicked no longer fires once a popup is
// bound, so the old open-options listener is gone; the popup routes through
// the openOptionsTab message below.

// In-flight generations keyed by the popup-chosen requestId (Issue #24). The
// popup's Stop button aborts through here instead of waiting out the timeout
// clocks. Entries live exactly as long as the getAiDefinition handler runs.
const activeGenerations = new Map();

// Prevent a provider or search request from leaving a popup on "Loading..."
// forever when the remote service stops responding.
async function fetchWithTimeout(url, options, timeoutMs = 30000, externalSignal = null) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let externallyCancelled = false;
  const onExternalAbort = () => {
    externallyCancelled = true;
    controller.abort();
  };
  if (externalSignal) {
    if (externalSignal.aborted) onExternalAbort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error.name === 'AbortError') {
      if (externallyCancelled) {
        throw new Error('Generation stopped.');
      }
      throw new Error('Request timed out after 30 seconds. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

// Streaming twin of fetchWithTimeout for OpenAI-compatible chat endpoints.
// Two clocks guard the exchange: the 30s cap is re-armed on every chunk, so
// it only fires when the stream genuinely stalls, and totalMs bounds the
// WHOLE stream — without it, a provider that holds the connection open with
// periodic keep-alive pings (or trickling tool-call fragments forever)
// would re-arm the stall timer indefinitely and hang the caller. Consumes
// the SSE body and returns the SAME `data` shape as the non-streaming JSON
// response (choices[0].message with reconstructed tool_calls), so the
// orchestrator loop needs no branching. Falls back transparently when a
// provider ignores stream:true and answers with plain JSON.
async function streamChatWithTimeout(url, options, timeoutMs = 30000, onDelta, totalMs = 120000, externalSignal = null) {
  const controller = new AbortController();
  let abortReason = 'stall';
  const totalId = setTimeout(() => { abortReason = 'total'; controller.abort(); }, totalMs);
  let timeoutId = setTimeout(() => { abortReason = 'stall'; controller.abort(); }, timeoutMs);
  const rearm = () => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => { abortReason = 'stall'; controller.abort(); }, timeoutMs);
  };
  // User-initiated abort (Issue #24): distinguished from both timeout clocks
  // so the surfaced error reads "stopped", not "timed out".
  const onExternalAbort = () => {
    abortReason = 'cancelled';
    controller.abort();
  };
  if (externalSignal) {
    if (externalSignal.aborted) onExternalAbort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) {
      // Not consumed here: the caller's existing error branches read the
      // error body (JSON or text) themselves.
      return { ok: false, response: response };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!response.body || !contentType.includes('text/event-stream')) {
      // Provider answered without SSE despite stream:true. Buffer the whole
      // body and decide what it is: plain JSON, or an SSE document we can
      // still parse after the fact (no incremental deltas, but correct).
      const rawText = await response.text();
      rearm();
      let data = null;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        data = parseSseChatText(rawText, onDelta);
      }
      if (data && !Array.isArray(data) && typeof data === 'object' && data.choices) {
        const content = data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (typeof content === 'string' && content && onDelta) onDelta(content);
        return { ok: true, data: data };
      }
      throw new Error('Provider returned an unexpected response format.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const acc = { content: '', toolCalls: [], finishReason: null };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      rearm();
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
        buffer = buffer.slice(newlineIndex + 1);
        consumeSseLine(line, acc, onDelta);
      }
    }
    // Flush any trailing line not terminated by a newline.
    if (buffer) consumeSseLine(buffer.replace(/\r$/, ''), acc, onDelta);

    const message = { role: 'assistant', content: acc.content };
    if (acc.toolCalls.length > 0) message.tool_calls = acc.toolCalls;
    return {
      ok: true,
      data: { choices: [{ message: message, finish_reason: acc.finishReason || 'stop' }], usage: acc.usage || undefined }
    };
  } catch (error) {
    if (error.name === 'AbortError') {
      if (abortReason === 'cancelled') {
        throw new Error('Generation stopped.');
      }
      if (abortReason === 'total') {
        throw new Error(`The response stream ran for over ${Math.round(totalMs / 1000)} seconds without finishing and was cut off. Please try again.`);
      }
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    clearTimeout(totalId);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

// Applies one SSE line to the accumulator, invoking onDelta for content
// fragments. Ignores comments, keep-alives, and unparseable payloads so a
// quirky provider cannot crash the stream loop.
function consumeSseLine(line, acc, onDelta) {
  if (!line.startsWith('data:')) return;
  const payload = line.slice(5).trim();
  if (!payload || payload === '[DONE]') return;

  let chunk;
  try {
    chunk = JSON.parse(payload);
  } catch (e) {
    return;
  }

  // Token usage must be read BEFORE the choice check: OpenAI-compatible
  // providers that honor stream_options.include_usage attach the usage
  // object to a terminal chunk whose choices array is empty, which the
  // guard below would otherwise discard. Groq nests it under x_groq.
  const chunkUsage = chunk.usage || (chunk.x_groq && chunk.x_groq.usage);
  if (chunkUsage && typeof chunkUsage === 'object') {
    acc.usage = chunkUsage;
  }

  const choice = chunk.choices && chunk.choices[0];
  if (!choice) return;
  const delta = choice.delta || choice.message || {};
  if (choice.finish_reason) acc.finishReason = choice.finish_reason;

  if (typeof delta.content === 'string' && delta.content) {
    acc.content += delta.content;
    if (onDelta) onDelta(delta.content);
  }

  if (Array.isArray(delta.tool_calls)) {
    for (const tc of delta.tool_calls) {
      const idx = typeof tc.index === 'number' ? tc.index : 0;
      while (acc.toolCalls.length <= idx) {
        acc.toolCalls.push({ id: '', type: 'function', function: { name: '', arguments: '' } });
      }
      const slot = acc.toolCalls[idx];
      if (tc.id) slot.id = tc.id;
      if (tc.function) {
        if (typeof tc.function.name === 'string' && tc.function.name) slot.function.name = tc.function.name;
        if (typeof tc.function.arguments === 'string') slot.function.arguments += tc.function.arguments;
      }
    }
  }
}

// Statuses providers use to reject an unknown request field: 400 is the
// OpenAI/Groq convention, while FastAPI/Pydantic proxies configured to
// forbid extra body fields answer 422 (Unprocessable Entity) instead.
function isStreamOptionsRejectionStatus(status) {
  return status === 400 || status === 422;
}

// Peeks at the error body (through a clone, leaving the original response
// untouched for the caller's own error handling) to tell whether a provider
// rejected the stream_options field rather than the request itself.
async function bodyRejectsStreamOptions(response) {
  try {
    const text = await response.clone().text();
    return /stream_options|include_usage/i.test(text);
  } catch (e) {
    return false;
  }
}

// Parses a fully-buffered SSE document (the non-event-stream fallback above).
function parseSseChatText(rawText, onDelta) {
  const acc = { content: '', toolCalls: [], finishReason: null };
  for (const line of String(rawText).split('\n')) {
    consumeSseLine(line.replace(/\r$/, ''), acc, onDelta);
  }
  const message = { role: 'assistant', content: acc.content };
  if (acc.toolCalls.length > 0) message.tool_calls = acc.toolCalls;
  return { choices: [{ message: message, finish_reason: acc.finishReason || 'stop' }], usage: acc.usage || undefined };
}

// --- AI usage & token tracking (Issue #28) ---
// OpenAI-compatible endpoints report prompt/completion/total tokens on every
// chat completion. Aggregates are kept in chrome.storage.local (never synced —
// no secrets, but also no reason to consume a user's sync quota) under a
// single key, grouped per model, per prompt template, and per calendar day.
// Writes are serialized on one promise chain (same pattern as the history
// save queue): concurrent lookups finishing at the same time must not lose
// each other's read-modify-write cycles.
const AI_USAGE_STATS_KEY = 'aiUsageStats';
const AI_USAGE_DAY_RETENTION_DAYS = 180;

function blankUsageBucket() {
  return { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

function ensureUsageBucket(map, key) {
  if (!map[key] || typeof map[key] !== 'object') map[key] = blankUsageBucket();
  return map[key];
}

function emptyAiUsageStats() {
  return {
    version: 1,
    updatedAt: 0,
    totals: blankUsageBucket(),
    byKind: {},
    byModel: {},
    byPrompt: {},
    byDay: {}
  };
}

// Local-timezone calendar day key, matching the FSRS day-boundary convention.
function localDayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hostFromEndpoint(endpointUrl) {
  try {
    return new URL(endpointUrl).hostname;
  } catch (e) {
    return '';
  }
}

// Pulls the standard OpenAI usage fields into plain numbers, or null when the
// provider sent nothing usable. total_tokens is derived when absent. The
// input_tokens/output_tokens aliases cover Anthropic-style payloads, which
// the verifier's lenient response parsing already tolerates.
function extractUsageNumbers(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const pt = Number(usage.prompt_tokens ?? usage.input_tokens) || 0;
  const ct = Number(usage.completion_tokens ?? usage.output_tokens) || 0;
  const tt = Number(usage.total_tokens) || (pt + ct);
  if (!pt && !ct && !tt) return null;
  return { promptTokens: pt, completionTokens: ct, totalTokens: tt };
}

let aiUsageWriteChain = Promise.resolve();

// Entries: { modelKey, modelName, host, promptName, kind, usage }.
// Resolves when the write has been flushed; never throws.
function recordAiUsage(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return Promise.resolve();
  const run = async () => {
    try {
      const store = await chrome.storage.local.get(AI_USAGE_STATS_KEY);
      const stats = store[AI_USAGE_STATS_KEY] || emptyAiUsageStats();
      for (const part of ['totals', 'byKind', 'byModel', 'byPrompt', 'byDay']) {
        if (!stats[part] || typeof stats[part] !== 'object') stats[part] = part === 'totals' ? blankUsageBucket() : {};
      }
      const now = Date.now();
      const nowDay = localDayKey(now);

      for (const entry of entries) {
        const n = extractUsageNumbers(entry.usage);
        if (!n) continue;

        const targets = [stats.totals, ensureUsageBucket(stats.byKind, entry.kind || 'lookup')];
        const modelBucket = entry.modelKey ? ensureUsageBucket(stats.byModel, entry.modelKey) : null;
        if (modelBucket) {
          if (!modelBucket.name && entry.modelName) modelBucket.name = entry.modelName;
          if (entry.host && !modelBucket.host) modelBucket.host = entry.host;
          modelBucket.lastUsed = now;
          targets.push(modelBucket);
        }
        const promptBucket = entry.promptName ? ensureUsageBucket(stats.byPrompt, entry.promptName) : null;
        if (promptBucket) {
          if (!promptBucket.name) promptBucket.name = entry.promptName;
          promptBucket.lastUsed = now;
          targets.push(promptBucket);
        }
        const dayBucket = ensureUsageBucket(stats.byDay, nowDay);
        dayBucket.lastUsed = now;
        targets.push(dayBucket);

        for (const t of targets) {
          t.requests += 1;
          t.promptTokens += n.promptTokens;
          t.completionTokens += n.completionTokens;
          t.totalTokens += n.totalTokens;
        }
      }

      // Prune day buckets beyond the retention window so the key stays small.
      const cutoffDay = localDayKey(now - AI_USAGE_DAY_RETENTION_DAYS * 86400000);
      for (const day of Object.keys(stats.byDay)) {
        if (day < cutoffDay) delete stats.byDay[day];
      }

      stats.updatedAt = now;
      await chrome.storage.local.set({ [AI_USAGE_STATS_KEY]: stats });
    } catch (err) {
      console.warn('Failed to record AI usage stats:', err);
    }
  };
  aiUsageWriteChain = aiUsageWriteChain.then(run, run);
  return aiUsageWriteChain;
}

// Reset all counters. Rides the same chain so a clear cannot be interleaved
// with (and later overwritten by) an in-flight lookup's write.
function clearAiUsageStats() {
  const run = async () => {
    try {
      await chrome.storage.local.set({ [AI_USAGE_STATS_KEY]: emptyAiUsageStats() });
    } catch (err) {
      console.warn('Failed to clear AI usage stats:', err);
    }
  };
  aiUsageWriteChain = aiUsageWriteChain.then(run, run);
  return aiUsageWriteChain;
}

// --- Implicit lookup context ---
// Sanitizes the {sentence, pageTitle} pair captured by the popup. Both the
// definition call and the Hallucination Guard verifier consume it, so the
// cleaning rules (strip control characters, flatten whitespace, cap lengths)
// live in one place. Returns null when nothing usable was captured.
function cleanImplicitContext(context) {
  if (!context || typeof context !== 'object') return null;
  const cleanCtxText = (value) => String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = typeof context.sentence === 'string' ? cleanCtxText(context.sentence).slice(0, 400) : '';
  const pageTitle = typeof context.pageTitle === 'string' ? cleanCtxText(context.pageTitle).slice(0, 200) : '';
  return (sentence || pageTitle) ? { sentence, pageTitle } : null;
}

// Appended to the implicit-context system message, but only for models that
// actually carry the web_search tool (the fallback chain can mix grounded
// and ungrounded models). Without it, models read the context sentence as a
// knowledge source and skip the web_search they would otherwise have made.
const IMPLICIT_CONTEXT_SEARCH_ADDENDUM = ' The page context is not a source of knowledge about the selected term: seeing the term in a sentence does not mean you know it. Do not guess what a term means from its parts (version numbers, series names, or suffixes like "Flash", "Pro", or "Next") — that is fabrication, not knowledge. Unless you can recall specific, concrete facts about this exact term, or the term may be newer than your training data, call the web_search tool before answering instead of explaining from the page context or the name itself.';

// --- NEW: Listen for keyboard shortcuts (commands) ---
chrome.commands.onCommand.addListener((command) => {
  // Both commands reach the popup through the active tab's content script;
  // the callback surfaces pages where it cannot be delivered (chrome://,
  // the Web Store, the extension's own pages).
  const sendToActiveTab = (type) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0) {
        chrome.tabs.sendMessage(tabs[0].id, { type: type }, () => {
          if (chrome.runtime.lastError) {
            console.warn(`${type} could not be delivered:`, chrome.runtime.lastError.message);
          }
        });
      }
    });
  };

  if (command === "trigger-popup") {
    sendToActiveTab("triggerPopup");
  }
  if (command === "open-last-conversation") {
    sendToActiveTab("reopenLastConversation");
  }
  if (command === "toggle-word-cursor") {
    sendToActiveTab("toggleWordCursor");
  }
});


// --- Print hand-off for "Save conversation as PDF" ---
// The transcript used to open as a data:text/html tab, but top-frame
// data: navigation is on Chrome's deprecation path and data: URLs cap
// out around ~2MB in tabs.create. Instead, stash the HTML in session
// storage under a one-shot key and open the packaged pdf/print.html,
// which writes the payload into the document and calls window.print().
// Chrome too old for storage.session keeps the legacy data: fallback.
// tabs.create wrapper that consumes lastError and routes failures to a
// caller-supplied fallback instead of leaving them unread in the void.
function createTabChecked(url, onFailure) {
  chrome.tabs.create({ url }, () => {
    if (chrome.runtime.lastError) {
      const message = chrome.runtime.lastError.message || '';
      void chrome.runtime.lastError;
      if (onFailure) onFailure(message);
    }
  });
}

function openPrintTab(htmlContent) {
  if (typeof htmlContent !== 'string' || htmlContent.length === 0) return;
  // Every transport below is checked: an unchecked tabs.create used to let
  // oversized transcripts die with zero feedback (session-storage quota ->
  // data: fallback -> ~2MB data: cap -> silent nothing). print.html renders
  // a matching explanation for each ?error= reason code.
  const showPrintFailure = (reason) => {
    createTabChecked(chrome.runtime.getURL('pdf/print.html') + '?error=' + encodeURIComponent(reason));
  };

  if (!chrome.storage || !chrome.storage.session) {
    // Legacy Chrome without storage.session: the data: hand-off is the only
    // transport. Its top-level cap (~2MB after encoding) is now enforced by
    // the failure callback instead of failing invisibly.
    createTabChecked("data:text/html;charset=utf-8," + encodeURIComponent(htmlContent),
      () => showPrintFailure('too-large'));
    return;
  }
  const key = 'pdfPrint_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  chrome.storage.session.set({ [key]: htmlContent }, () => {
    if (chrome.runtime.lastError) {
      void chrome.runtime.lastError;
      // Quota refusal or similar. The data: escape hatch only fits payloads
      // whose encoded form stays under its cap (worst case ~3x for non-
      // ASCII-heavy text); larger ones go straight to the honest error tab.
      if (htmlContent.length < 700000) {
        createTabChecked("data:text/html;charset=utf-8," + encodeURIComponent(htmlContent),
          () => showPrintFailure('storage'));
      } else {
        showPrintFailure('too-large');
      }
      return;
    }
    createTabChecked(chrome.runtime.getURL('pdf/print.html') + '?k=' + encodeURIComponent(key),
      () => showPrintFailure('tab'));
  });
}


// --- UNIFIED SECRET STORAGE ACCESSOR (Issue #32) ---
// Secret-bearing keys: 'models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'
// Non-secret settings live in sync; when secretsLocalOnly is true, secrets live in local.
const SECRET_STORAGE_KEYS = new Set(['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders']);

function getSecretStorageConfig(requestedKeys, defaults = {}) {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ secretsLocalOnly: false }, (syncFlagData) => {
      const isLocalOnly = Boolean(syncFlagData.secretsLocalOnly);
      const syncKeys = [];
      const localKeys = [];

      const keysList = Array.isArray(requestedKeys)
        ? requestedKeys
        : (typeof requestedKeys === 'object' && requestedKeys !== null ? Object.keys(requestedKeys) : []);

      keysList.forEach(k => {
        if (SECRET_STORAGE_KEYS.has(k)) {
          if (isLocalOnly) localKeys.push(k);
          else syncKeys.push(k);
        } else {
          syncKeys.push(k);
        }
      });

      chrome.storage.sync.get(syncKeys, (syncRes) => {
        if (localKeys.length === 0) {
          if (keysList.includes('models')) {
            chrome.storage.local.get(['models', 'defaultModelId'], (extraLocal) => {
              let mergedModels = Array.isArray(syncRes.models) ? syncRes.models : [];
              if (extraLocal.models && extraLocal.models.length > 0) {
                const modelMap = new Map();
                extraLocal.models.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });
                mergedModels.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });
                mergedModels = Array.from(modelMap.values());
              }
              const defaultModelId = syncRes.defaultModelId || extraLocal.defaultModelId || (mergedModels[0] && mergedModels[0].id) || null;
              resolve({ ...defaults, ...syncRes, models: mergedModels, defaultModelId, secretsLocalOnly: isLocalOnly });
            });
            return;
          }
          resolve({ ...defaults, ...syncRes, secretsLocalOnly: isLocalOnly });
          return;
        }
        chrome.storage.local.get(localKeys, (localRes) => {
          if (keysList.includes('models')) {
            chrome.storage.sync.get(['models', 'defaultModelId'], (extraSync) => {
              let mergedModels = Array.isArray(localRes.models) ? localRes.models : [];
              if (extraSync.models && extraSync.models.length > 0) {
                const modelMap = new Map();
                extraSync.models.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });
                mergedModels.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });
                mergedModels = Array.from(modelMap.values());
              }
              const defaultModelId = localRes.defaultModelId || extraSync.defaultModelId || (mergedModels[0] && mergedModels[0].id) || null;
              resolve({ ...defaults, ...syncRes, ...localRes, models: mergedModels, defaultModelId, secretsLocalOnly: isLocalOnly });
            });
            return;
          }
          resolve({ ...defaults, ...syncRes, ...localRes, secretsLocalOnly: isLocalOnly });
        });
      });
    });
  });
}

// --- LOOKUP CACHE (Issue #29) ---
// LRU + TTL cache for completed AI lookups in chrome.storage.session: repeat
// lookups of the same word/prompt/model return instantly and cost no API
// quota. Session storage is device-local, in-memory, and wiped when the
// browser closes — nothing persisted, nothing synced. On legacy Chrome
// without storage.session every entry point below degrades to a no-op and
// lookups run live exactly as before.
const LOOKUP_CACHE_TTL_MS = 15 * 60 * 1000;
const LOOKUP_CACHE_CAPACITY = 30;
const LOOKUP_CACHE_STORAGE_KEY = 'lookupCache';
const LOOKUP_CACHE_MAX_ENTRY_BYTES = 64 * 1024;

// Mirror of the persisted cache: { order: [key…MRU-last], entries: {key: {t, data}} }.
// MV3 kills the worker within seconds of idle, so the mirror starts null and
// hydrates from session storage on first use (same pattern as the PDF
// redirect-dedupe map below).
let lookupCacheMem = null;

function lookupCacheArea() {
  return (chrome.storage && chrome.storage.session) ? chrome.storage.session : null;
}

function hydrateLookupCache() {
  const area = lookupCacheArea();
  if (!area) return Promise.resolve();
  return new Promise((resolve) => {
    area.get(LOOKUP_CACHE_STORAGE_KEY, (stored) => {
      const raw = stored && stored[LOOKUP_CACHE_STORAGE_KEY];
      lookupCacheMem = (raw && Array.isArray(raw.order) && raw.entries && typeof raw.entries === 'object')
        ? { order: raw.order.slice(), entries: raw.entries }
        : { order: [], entries: {} };
      resolve();
    });
  });
}

function persistLookupCache() {
  const area = lookupCacheArea();
  if (!area || !lookupCacheMem) return;
  area.set({ [LOOKUP_CACHE_STORAGE_KEY]: { order: lookupCacheMem.order, entries: lookupCacheMem.entries } }, () => {
    void chrome.runtime.lastError;
  });
}

// Drop expired entries (and any order/entries desync). Caller ensures the
// mirror is hydrated.
function sweepExpiredLookupCache(now) {
  lookupCacheMem.order = lookupCacheMem.order.filter(k => {
    const entry = lookupCacheMem.entries[k];
    if (!entry || now - entry.t > LOOKUP_CACHE_TTL_MS) {
      delete lookupCacheMem.entries[k];
      return false;
    }
    return true;
  });
}

async function lookupCacheGet(key) {
  if (!lookupCacheArea()) return undefined;
  if (!lookupCacheMem) await hydrateLookupCache();
  const entry = lookupCacheMem.entries[key];
  if (!entry) return undefined;
  if (Date.now() - entry.t > LOOKUP_CACHE_TTL_MS) {
    delete lookupCacheMem.entries[key];
    lookupCacheMem.order = lookupCacheMem.order.filter(k => k !== key);
    persistLookupCache();
    return undefined;
  }
  // LRU touch: requeue as most recently used.
  lookupCacheMem.order = lookupCacheMem.order.filter(k => k !== key);
  lookupCacheMem.order.push(key);
  persistLookupCache();
  return entry.data;
}

async function lookupCacheSet(key, data) {
  if (!lookupCacheArea()) return;
  if (!lookupCacheMem) await hydrateLookupCache();
  sweepExpiredLookupCache(Date.now());
  let serialized;
  try {
    serialized = JSON.stringify(data);
  } catch (e) {
    return; // non-JSON-safe payloads are simply not cached
  }
  if (!serialized || serialized.length > LOOKUP_CACHE_MAX_ENTRY_BYTES) return;
  if (lookupCacheMem.entries[key]) {
    lookupCacheMem.order = lookupCacheMem.order.filter(k => k !== key);
  }
  lookupCacheMem.entries[key] = { t: Date.now(), data: data };
  lookupCacheMem.order.push(key);
  while (lookupCacheMem.order.length > LOOKUP_CACHE_CAPACITY) {
    delete lookupCacheMem.entries[lookupCacheMem.order.shift()];
  }
  persistLookupCache();
}

// Everything that changes the answer must be in the key: the term, the
// requested model (a fallback answer is keyed under the requested model and
// stays valid for the TTL — long enough to mask a recovered primary, so keep
// the TTL modest), the RESOLVED prompt template (not the prompt id, so
// editing a prompt's text can never serve stale answers), and the cleaned
// implicit context (same word on different pages is a different question).
function buildLookupCacheKey(word, modelId, promptTemplate, cleanContext) {
  const normalized = String(word).trim().replace(/\s+/g, ' ');
  const contextPart = cleanContext ? JSON.stringify([cleanContext.pageTitle || '', cleanContext.sentence || '']) : '';
  return JSON.stringify([normalized, modelId, promptTemplate, contextPart]);
}

// --- Conversation stash (Issue #26) ---
// Closing a popup (outside click, Escape) used to discard the whole thread
// unless it had been saved to history. Popups now auto-stash their compare
// threads here on close, and the "Open Last Conversation" command rebuilds
// the popup from it. Session storage is the right home: device-local,
// in-memory, wiped when the browser closes — a resume convenience for
// accidental dismissals, not persistence. On legacy Chrome without
// storage.session both handlers degrade to no-ops.
const CONVO_STASH_KEY = 'lastConversationStash';
let convoStashQueue = Promise.resolve();

function convoStashArea() {
  return (chrome.storage && chrome.storage.session) ? chrome.storage.session : null;
}

function readConvoStash() {
  const area = convoStashArea();
  if (!area) return Promise.resolve(null);
  return new Promise((resolve) => {
    area.get(CONVO_STASH_KEY, (stored) => {
      const raw = stored && stored[CONVO_STASH_KEY];
      resolve(raw && typeof raw === 'object' && Array.isArray(raw.slots) ? raw : null);
    });
  });
}

function writeConvoStash(payload) {
  const area = convoStashArea();
  if (!area) return Promise.resolve(false);
  return new Promise((resolve) => {
    area.set({ [CONVO_STASH_KEY]: payload }, () => {
      const failed = !!chrome.runtime.lastError;
      resolve(!failed);
    });
  });
}

// Serialize writes and draft clearing; an immediate reopen must see both.
function getConvoStash() {
  return convoStashQueue.then(() => readConvoStash());
}

function setConvoStash(payload) {
  convoStashQueue = convoStashQueue.then(() => writeConvoStash(payload));
  return convoStashQueue;
}

function clearConvoDraft() {
  convoStashQueue = convoStashQueue.then(async () => {
    const stash = await readConvoStash();
    if (!stash) return true;
    return writeConvoStash({ ...stash, followupDraft: '' });
  });
  return convoStashQueue;
}

// --- Direct pronunciation & IPA (Issue #37) ---
// A tiny metadata sidecar to the main lookup: the IPA transcription of the
// header word, displayed next to it in the popup. It runs against the model
// the popup is already using (falling back to the default model) as ONE
// non-streaming ask — no fallback chain, no search tools — and any failure
// resolves to { ipa: null } so the optional badge simply stays hidden.

// Cleans a model answer down to a plausible IPA transcription. Models wrap
// the notation in slashes or brackets, prefix prose ("The IPA is…"), or
// answer with a respelling; the badge must never display any of that.
const IPA_MAX_LENGTH = 50;
// IPA is letters and combining marks of any script plus a small punctuation
// set (stress marks, length mark, syllable dots, ties, grouping parens) and
// the spaces of syllable-spaced styles. Digits, sentence punctuation, or
// symbols mean the answer is prose.
const IPA_ALLOWED_CHARS = /^[\p{L}\p{M}\u02C8\u02CC\u02D0\u02D1\u02E5-\u02E9\u203F() .\-']+$/u;
// Every real English transcription carries phonetic glyphs outside plain
// ASCII — with one exception: Cambridge-style broad transcription writes
// the DRESS vowel as plain ASCII e ([bed], [help], [teksts]). sanitizeIpaText
// admits that class through a narrow single-token rescue below instead of
// widening this set.
const IPA_PHONETIC_GLYPHS = /[əɪɛɒʊæʌʃθðʒŋɑɔɜːˈˌ]/;
// Single words a model may emit in place of a transcription when it gives
// up; they are short lowercase tokens the rescue path would otherwise let
// through.
const IPA_NON_ANSWER_WORDS = new Set(['unknown', 'none', 'null', 'error', 'sorry']);

function sanitizeIpaText(raw, sourceWord) {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (!text) return null;
  // Fences and quotation marks some models add around the answer.
  text = text.replace(/```[a-zA-Z]*\s?/g, '').replace(/["“”‘’]/g, '').trim();
  // Prefer a slash- or bracket-delimited span when the answer carries one;
  // bare parenthesization is the same intent.
  const delimited = text.match(/\/([^/\n]{1,50})\//) || text.match(/\[([^\]\n]{1,50})\]/);
  if (delimited) text = delimited[1].trim();
  else if (/^\(.+\)$/.test(text)) text = text.slice(1, -1).trim();
  // Providers that lack the length mark often type an ASCII colon.
  text = text.replace(/:/g, 'ː');
  if (!text || text.length > IPA_MAX_LENGTH) return null;
  if (!IPA_ALLOWED_CHARS.test(text)) return null;
  // Spaced IPA ("ˈaɪs ˌkriːm") qualifies token by token, while prose with a
  // stray glyph ("pronounced wɜːrd-ish") fails on its plain-ASCII words.
  const tokens = text.split(/\s+/);
  if (tokens.length > 6) return null;
  if (!tokens.every(tok => IPA_PHONETIC_GLYPHS.test(tok))) {
    // Zero-glyph answers are usually respellings ("ih-FEM-er-ul") or the
    // word echoed back ("study"), which the badge must never display. The
    // rescue admits only the Cambridge-style class above: the WHOLE answer
    // is one short lowercase token with a vowel — no respelling shapes
    // (capitals, hyphens, dots) — that is not a filler non-answer and does
    // not equal the queried word. An exact match is rejected on purpose:
    // for transparent spellings it carries no information the reader does
    // not already have, and for the rest it is the echo signature.
    if (tokens.length !== 1) return null;
    const tok = tokens[0];
    if (!/^[a-z]{1,8}$/.test(tok) || !/[aeiou]/.test(tok)) return null;
    if (IPA_NON_ANSWER_WORDS.has(tok)) return null;
    const echo = String(sourceWord || '').toLowerCase().replace(/[^a-z]/g, '');
    if (echo && tok === echo) return null;
  }
  return text;
}

// Session-local LRU for transcriptions (same pattern as the lookup cache).
// A pronunciation cannot go stale, so entries live for the whole session and
// are keyed by word alone — the model that answered first serves every later
// popup for that word. On legacy Chrome without storage.session both helpers
// degrade to no-ops and each popup asks once.
const PRON_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PRON_CACHE_CAPACITY = 100;
const PRON_CACHE_STORAGE_KEY = 'pronunciationCache';
let pronCacheMem = null;

function pronCacheArea() {
  return (chrome.storage && chrome.storage.session) ? chrome.storage.session : null;
}

function hydratePronCache() {
  const area = pronCacheArea();
  if (!area) return Promise.resolve();
  return new Promise((resolve) => {
    area.get(PRON_CACHE_STORAGE_KEY, (stored) => {
      const raw = stored && stored[PRON_CACHE_STORAGE_KEY];
      pronCacheMem = (raw && Array.isArray(raw.order) && raw.entries && typeof raw.entries === 'object')
        ? { order: raw.order.slice(), entries: raw.entries }
        : { order: [], entries: {} };
      resolve();
    });
  });
}

function persistPronCache() {
  const area = pronCacheArea();
  if (!area || !pronCacheMem) return;
  area.set({ [PRON_CACHE_STORAGE_KEY]: { order: pronCacheMem.order, entries: pronCacheMem.entries } }, () => {
    void chrome.runtime.lastError;
  });
}

async function pronCacheGet(key) {
  if (!pronCacheArea()) return undefined;
  if (!pronCacheMem) await hydratePronCache();
  const entry = pronCacheMem.entries[key];
  if (!entry) return undefined;
  if (Date.now() - entry.t > PRON_CACHE_TTL_MS) {
    delete pronCacheMem.entries[key];
    pronCacheMem.order = pronCacheMem.order.filter(k => k !== key);
    persistPronCache();
    return undefined;
  }
  // LRU touch: requeue as most recently used.
  pronCacheMem.order = pronCacheMem.order.filter(k => k !== key);
  pronCacheMem.order.push(key);
  persistPronCache();
  return entry.data;
}

async function pronCacheSet(key, data) {
  if (!pronCacheArea()) return;
  if (!pronCacheMem) await hydratePronCache();
  if (pronCacheMem.entries[key]) {
    pronCacheMem.order = pronCacheMem.order.filter(k => k !== key);
  }
  pronCacheMem.entries[key] = { t: Date.now(), data: data };
  pronCacheMem.order.push(key);
  while (pronCacheMem.order.length > PRON_CACHE_CAPACITY) {
    delete pronCacheMem.entries[pronCacheMem.order.shift()];
  }
  persistPronCache();
}

// Concurrent popups (and repeated header rebuilds) asking for the same word
// share one in-flight request instead of billing one ask each.
const pronunciationInFlight = new Map();

// Selections often drag in adjacent punctuation ("ephemeral.", "(word)").
// The pronunciation ask and its cache key must use the bare term, or
// "ephemeral." and "ephemeral" bill as two words. Edge punctuation and
// symbols go; letters, digits, and internal marks stay — "42nd" and "e.g."
// survive intact.
function normalizePronunciationWord(word) {
  return String(word).trim().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '').trim();
}

function pronunciationCacheKey(word) {
  return normalizePronunciationWord(word).toLowerCase();
}

// One non-streaming ask on the user's own configured model. Search grounding
// stays off: a dictionary transcription never needs the web, and the tools
// loop would only add failure modes to a decoration request.
async function requestPronunciationFromModel(word, model) {
  const headers = { 'Content-Type': 'application/json' };
  if (model.apiKey) {
    headers['Authorization'] = `Bearer ${model.apiKey}`;
  }
  const payload = {
    model: model.modelName,
    messages: [{
      role: 'user',
      content: `Give the IPA pronunciation of the English term "${word}". Use proper IPA symbols (ə, ɪ, ɛ, ʃ, ŋ, ʌ, æ, ɑ, ɔ, ʊ, ˈ, ˌ, ː) rather than plain-letter respellings. Reply with ONLY the IPA transcription in square brackets, like [ɪˈfem.ər.əl]. No explanation, no other text.`
    }],
    stream: false
  };

  const response = await fetchWithTimeout(model.endpointUrl, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(payload)
  }, 15000, null);

  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  if (!data) return null;
  // Usage accounting mirrors the lookup path; a provider that omits the
  // usage object simply skips it — usage tracking must not fail the ask.
  if (data.usage) {
    void recordAiUsage([{
      modelKey: model.id || ('unsaved:' + (model.name || model.modelName)),
      modelName: model.name || model.modelName,
      host: hostFromEndpoint(model.endpointUrl),
      promptName: 'Pronunciation',
      kind: 'pronunciation',
      usage: data.usage
    }]);
  }
  const content = data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : null;
  return sanitizeIpaText(content, word);
}

async function getPronunciationForWord(word, model) {
  const key = pronunciationCacheKey(word);
  const cached = await pronCacheGet(key);
  if (cached && typeof cached.ipa === 'string') return cached.ipa;

  const inFlight = pronunciationInFlight.get(key);
  if (inFlight) return inFlight;

  const request = requestPronunciationFromModel(word, model).then(async (ipa) => {
    // Only successes are cached: a transient failure (offline, timeout)
    // must not hide the badge for the rest of the session.
    if (ipa) await pronCacheSet(key, { ipa: ipa });
    return ipa;
  }).finally(() => {
    pronunciationInFlight.delete(key);
  });
  pronunciationInFlight.set(key, request);
  return request;
}

// --- Piggybacked follow-up suggestions (Issue #35) ---
// The one-click chips rendered inside the answer card, right after the
// latest settled reply, come from the SAME request that answers: when the
// setting is on, the outbound user message
// asks the model to end its reply with a [[SUGGESTIONS]] trailer, which is
// stripped here so nothing downstream (display, saves, PDF export, the
// conversation stash, Hallucination Guard) ever sees the marker. Stripping
// always runs — only the instruction is gated — so a stale cached answer or
// an over-eager model is cleaned regardless of the current setting.

const SUGGESTIONS_MARKER = '[[SUGGESTIONS]]';
const SUGGESTIONS_INSTRUCTION = `\n\nAfter your answer, start a new line with exactly ${SUGGESTIONS_MARKER} and then list 3 short follow-up questions a curious reader might ask next, one per line. Each question must be under 60 characters, with no numbering and no bullet points, written in the same language as your answer. Write nothing after the list.`;
const SUGGESTIONS_MAX_COUNT = 4;
const SUGGESTIONS_MAX_LENGTH = 80;

// The authoritative parse, run on the fully-assembled answer text. From the
// LAST marker occurrence to end-of-text is the trailer: that span is cut
// from the returned text, and its lines are sanitized into chip labels. A
// trailer with no valid lines still truncates — the marker itself must
// never reach the user.
function extractSuggestions(fullText) {
  const result = { text: fullText, suggestions: null };
  if (typeof fullText !== 'string') return result;
  const markerIndex = fullText.lastIndexOf(SUGGESTIONS_MARKER);
  if (markerIndex === -1) return result;
  const seen = new Set();
  const suggestions = [];
  for (let raw of fullText.slice(markerIndex + SUGGESTIONS_MARKER.length).split(/\r?\n/)) {
    let line = raw.trim().replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (!line || line.length > SUGGESTIONS_MAX_LENGTH) continue;
    if (line.includes(SUGGESTIONS_MARKER)) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push(line);
    if (suggestions.length >= SUGGESTIONS_MAX_COUNT) break;
  }
  // Whitespace just before the marker belongs to the trailer too, or every
  // chipped answer would end on a blank gap.
  let cut = markerIndex;
  while (cut > 0 && /\s/.test(fullText[cut - 1])) cut--;
  result.text = fullText.slice(0, cut);
  if (suggestions.length > 0) result.suggestions = suggestions;
  return result;
}

// Longest suffix of `s` that is a proper prefix of the marker — the text a
// holdback filter must sit on because the next chunk could complete it.
function markerPrefixSuffixLength(s) {
  const max = Math.min(s.length, SUGGESTIONS_MARKER.length - 1);
  for (let len = max; len > 0; len--) {
    if (SUGGESTIONS_MARKER.startsWith(s.slice(s.length - len))) return len;
  }
  return 0;
}

// Cosmetic-only filter for the live delta channel: extractSuggestions cleans
// the final text, this keeps the marker from FLASHING on screen while the
// answer streams. Text is held back only while it could still be the start
// of the marker (a trailing "[" or "[[" costs a few ms, not a redraw), and
// everything from a completed marker onward is swallowed. flush() releases
// an unterminated partial marker when the stream ends without one; reset()
// drops all state so a fallback retry never inherits the dead attempt's.
function createSuggestionsStreamFilter() {
  let pending = '';
  let capturing = false;
  return {
    push(delta) {
      if (typeof delta !== 'string' || !delta || capturing) return '';
      pending += delta;
      const markerIndex = pending.indexOf(SUGGESTIONS_MARKER);
      if (markerIndex !== -1) {
        capturing = true;
        const visible = pending.slice(0, markerIndex);
        pending = '';
        return visible;
      }
      const hold = markerPrefixSuffixLength(pending);
      const visible = pending.slice(0, pending.length - hold);
      pending = pending.slice(pending.length - hold);
      return visible;
    },
    flush() {
      const visible = pending;
      pending = '';
      return visible;
    },
    reset() {
      pending = '';
      capturing = false;
    }
  };
}

// --- This listener now handles multiple message types ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  // --- Case 0: Service-worker keepalive ---
  // While any popup is open, the content script pings every 20s so this
  // MV3 worker (idle-killed ~30s after its last event) stays warm for the
  // popup's next message — most visibly the print view after Save, which
  // otherwise pays a cold-start wake on the click.
  if (request.type === "keepAlivePing") {
    sendResponse({ ok: true });
    return;
  }

  // --- Case 1: Get a definition ---
  if (request.type === "getAiDefinition") {

    // Cancellation hook (Issue #24): Stop in the popup aborts this controller
    // through cancelAiRequest. Registered under the popup-chosen requestId for
    // exactly the lifetime of this handler; the .finally below removes it on
    // every exit path, so the map can never leak finished requests.
    const cancelController = new AbortController();
    if (typeof request.requestId === 'string' && request.requestId) {
      activeGenerations.set(request.requestId, cancelController);
    }

    // Get all saved models and the ID of the default one (routed through secret storage accessor)
    getSecretStorageConfig(['models', 'defaultModelId', 'customPrompts', 'defaultPromptId', 'tavilyApiKey', 'enableModelFallback', 'enableImplicitContext', 'enableFollowupSuggestions'], {
      models: [],
      defaultModelId: null,
      customPrompts: [],
      defaultPromptId: null,
      tavilyApiKey: '',
      enableModelFallback: true,
      enableImplicitContext: true,
      enableFollowupSuggestions: true
    }).then(async (data) => {
      const { models, defaultModelId, customPrompts, defaultPromptId, tavilyApiKey, enableModelFallback, enableImplicitContext, enableFollowupSuggestions } = data;

      if (!models || models.length === 0 || !defaultModelId) {
        sendResponse({ error: "No default AI model configured. Please set one in the options page.", models: [], defaultModelId: null });
        return;
      }

      const primaryModel = request.modelId ? models.find(m => m.id === request.modelId) : models.find(m => m.id === defaultModelId);

      if (!primaryModel) {
        sendResponse({ error: "Model not found. Please check your settings.", models: models, defaultModelId: defaultModelId });
        return;
      }

      // --- Streaming plumbing ---
      // sendResponse is one-shot, so live deltas travel on a separate
      // message channel keyed by a requestId the popup chose. Content
      // scripts are addressed per-tab; extension pages (the built-in PDF
      // viewer runs content.js as a page script) have no sender.tab and are
      // reached via runtime.sendMessage instead — every listener keys on
      // requestId and ignores foreign ones, so the broadcast is safe. The
      // final sendResponse below is unchanged, which keeps the popup's
      // completed-state logic (save, verify, retry) byte-identical to the
      // non-streaming era.
      const streamRequestId = typeof request.requestId === 'string' ? request.requestId : null;
      const streamTabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
      let streamResetPending = false;
      const emitToPopup = (message) => {
        if (!streamRequestId) return;
        if (streamTabId !== null) {
          chrome.tabs.sendMessage(streamTabId, message, () => { void chrome.runtime.lastError; });
        } else {
          chrome.runtime.sendMessage(message, () => { void chrome.runtime.lastError; });
        }
      };
      // Issue #35: the [[SUGGESTIONS]] trailer is filtered out of the live
      // deltas. The filter resets on the same streamResetPending flag every
      // re-fetch already sets (fallback chain, search passes, stream_options
      // retry), so a restarted stream never inherits marker state. When the
      // visible part of a delta is empty (pure marker text), the reset flag
      // stays pending and rides the first delta the popup can actually see.
      const suggestionsFilter = createSuggestionsStreamFilter();
      const emitVisibleDelta = (visible) => {
        const message = { type: 'aiDefinitionDelta', requestId: streamRequestId, delta: visible };
        if (streamResetPending) {
          message.reset = true;
          streamResetPending = false;
        }
        emitToPopup(message);
      };
      const emitStreamDelta = (delta) => {
        if (typeof delta !== 'string' || !delta) return;
        if (streamResetPending) {
          suggestionsFilter.reset();
        }
        const visible = suggestionsFilter.push(delta);
        if (visible) emitVisibleDelta(visible);
      };

      // Tells the popup a chain model just died so it can swap the (possibly
      // partial) streamed answer back into a "trying next model…" indicator
      // instead of showing a dead model's truncated text while we retry.
      const emitStreamStandby = (failedName) => {
        emitToPopup({
          type: 'aiDefinitionDelta',
          requestId: streamRequestId,
          standby: true,
          failedName: typeof failedName === 'string' ? failedName : ''
        });
      };

      // --- REVISED: Simplified prompt logic ---
      const { word } = request;

      // Determine the prompt template to use
      let promptTemplate = "Explain the following word or concept in a concise paragraph: {word}"; // System default
      let promptName = "System Default"; // Default name

      if (request.customPrompt) {
        // 1. Use specific prompt requested by popup
        promptTemplate = request.customPrompt;
        // Find the name if possible, or use "Custom Prompt"
        const foundPrompt = customPrompts ? customPrompts.find(p => p.content === request.customPrompt) : null;
        promptName = foundPrompt ? foundPrompt.name : "Custom Prompt";
      } else if (request.customPrompt !== '' && defaultPromptId && customPrompts) {
        // 2. Use user-configured default prompt — but only when the popup
        //    didn't explicitly pick "System Default", which the selector
        //    sends as ''. An absent customPrompt (initial lookup, retries,
        //    follow-ups) still inherits the configured default here.
        const defaultPrompt = customPrompts.find(p => p.id === defaultPromptId);
        if (defaultPrompt) {
          promptTemplate = defaultPrompt.content;
          promptName = defaultPrompt.name;
        }
      }

      let prompt = promptTemplate.replaceAll('{word}', word);
      if (!promptTemplate.includes('{word}')) {
        prompt += `\n\nWord/Concept: ${word}`;
      }

      // Sanitize the messages array for strict API compatibility
      let safeMessagesText = [];
      if (request.messages && Array.isArray(request.messages)) {
         safeMessagesText = request.messages.map(m => ({ role: m.role, content: m.content }));
         // Issue #35: every follow-up turn re-requests fresh suggestions by
         // appending the instruction to the LAST user message of this local
         // copy only — the popup's own conversation is never mutated, so the
         // instruction cannot echo back inside a later turn's history.
         if (enableFollowupSuggestions !== false) {
           for (let i = safeMessagesText.length - 1; i >= 0; i--) {
             if (safeMessagesText[i] && safeMessagesText[i].role === 'user' && typeof safeMessagesText[i].content === 'string') {
               safeMessagesText[i] = { role: 'user', content: safeMessagesText[i].content + SUGGESTIONS_INSTRUCTION };
               break;
             }
           }
         }
      } else {
         // The instruction rides the same ask — never a second request — and
         // stays out of `prompt` so the usedPrompt echo is unchanged.
         safeMessagesText = [{ role: "user", content: prompt + (enableFollowupSuggestions !== false ? SUGGESTIONS_INSTRUCTION : '') }];
      }
      // A turn that never got its assistant reply (user Stop, a failed ask,
      // or a straggler interrupted by a newer question) leaves the next
      // follow-up directly after that turn's user message. Strict providers
      // reject consecutive same-role turns ("roles must alternate"), so merge
      // them into one; lenient OpenAI-compatible servers read the merged
      // form identically. System messages never merge (index-0 hoisting is
      // the provider's job and happens further below).
      safeMessagesText = safeMessagesText.reduce((acc, m) => {
        const prev = acc[acc.length - 1];
        if (prev && prev.role === m.role && (m.role === 'user' || m.role === 'assistant')) {
          prev.content = `${prev.content}\n\n${m.content}`;
        } else {
          acc.push({ role: m.role, content: m.content });
        }
        return acc;
      }, []);

      // --- Implicit lookup context ---
      // The popup sends the sentence around the selection plus the page
      // title. It rides in a system message with strict instructions: the
      // context ONLY disambiguates which sense of the term to explain; the
      // answer itself must stay about the term and never mention the page,
      // title, or surrounding text. Kept out of usedPrompt and of the
      // popup's conversation, so nothing user-visible (display, saves)
      // changes. requestDefinitionFromModel appends the search addendum to
      // this message for grounded models only — otherwise the context
      // sentence reads as available knowledge and suppresses web_search.
      let implicitContextMessage = null;
      if (enableImplicitContext !== false && request.context && typeof request.context === 'object') {
        const cleanContext = cleanImplicitContext(request.context);
        if (cleanContext) {
          const parts = ['The user selected a term while reading a web page and wants it explained.'];
          if (cleanContext.pageTitle) parts.push(`Page title: "${cleanContext.pageTitle}".`);
          if (cleanContext.sentence) parts.push(`Sentence containing the selection: "${cleanContext.sentence}".`);
          parts.push('Use this context ONLY to decide which meaning of the selected term applies (for example, "bank" as a riverbank versus a financial institution). Explain the term itself. Do NOT mention, quote, refer to, or summarize the page, its title, or the surrounding sentence in your answer.');
          implicitContextMessage = { role: 'system', content: parts.join(' ') };
          safeMessagesText.unshift(implicitContextMessage);
        }
      }

      // --- Lookup cache read (Issue #29) ---
      // Only the initial lookup is cacheable: conversation requests carry a
      // full message array, and forceSearch explicitly wants a fresh
      // web-grounded answer — both always run live. On a hit the cached
      // ANSWER fields are merged with the live model/prompt config read
      // above, so the popup's selectors never receive stale settings.
      const cacheableLookup = !request.messages && !request.forceSearch;
      let lookupCacheKey = null;
      if (cacheableLookup) {
        const contextForCacheKey = (enableImplicitContext !== false && request.context && typeof request.context === 'object')
          ? cleanImplicitContext(request.context)
          : null;
        lookupCacheKey = buildLookupCacheKey(word, primaryModel.id, promptTemplate, contextForCacheKey);
        const cachedAnswer = await lookupCacheGet(lookupCacheKey);
        if (cachedAnswer) {
          // Recompute grounding availability against the CURRENT model
          // config and Tavily key rather than trusting cache time.
          const liveUsedModel = models.find(m => m.id === cachedAnswer.usedModelId);
          sendResponse({
            definition: cachedAnswer.definition,
            // Issue #35: a cached hit replays its stored chips — unless the
            // setting has been switched off since the answer was cached.
            suggestions: (enableFollowupSuggestions !== false && Array.isArray(cachedAnswer.suggestions)) ? cachedAnswer.suggestions : null,
            usedWebSearch: cachedAnswer.usedWebSearch,
            citations: cachedAnswer.citations || [],
            usedModelId: cachedAnswer.usedModelId,
            usedModelName: cachedAnswer.usedModelName,
            searchGroundingAvailable: !!(liveUsedModel && liveUsedModel.enableSearchGrounding && tavilyApiKey),
            fallbackFailedModels: cachedAnswer.fallbackFailedModels || [],
            fromCache: true,
            usedPrompt: cachedAnswer.usedPrompt,
            models: models, defaultModelId: defaultModelId, customPrompts: customPrompts || [], defaultPromptId: defaultPromptId, promptName: promptName
          });
          return;
        }
      }

      // --- Model fallback chain ---
      // The primary model goes first; on any failure (HTTP error, timeout,
      // network) the next configured model in saved list order is tried.
      // enableModelFallback === false disables the chain globally, and a
      // request.disableFallback flag disables it per request — the popup's
      // compare mode (Issue #27) fans one question out to every model and
      // must see each model's OWN answer (or failure), never a silent
      // fallback that would mislabel who said what.
      // One chain attempt runs the full web-search orchestrator below, and
      // everything it mutates (payload, citations, streamed partials) is
      // rebuilt per attempt so models cannot leak state into each other.
      const modelChain = (enableModelFallback === false || request.disableFallback)
        ? [primaryModel]
        : [primaryModel, ...models.filter(m => m.id !== primaryModel.id)];

      async function requestDefinitionFromModel(modelConfig) {
        const { endpointUrl, modelName, apiKey } = modelConfig;

        // Create the OpenAI-style payload. messages start from a copy of
        // the pristine conversation: the orchestrator pushes tool traffic
        // into payload.messages, and a retried model must not inherit it.
        const payload = {
          "model": modelName,
          "messages": safeMessagesText.slice(),
          "stream": true
        };

        if (modelConfig.enableSearchGrounding) {
          payload.tools = [{
            "type": "function",
            "function": {
              "name": "web_search",
              "description": "Searches the web for recent events, news, or factual information that might not be in your training data. Use it whenever you are not confident you know the answer, even if the page context or the conversation already mentions the topic.",
              "parameters": {
                "type": "object",
                "properties": {
                  "query": { "type": "string", "description": "The search query to look up on the web" }
                },
                "required": ["query"]
              }
            }
          }];

          // Only grounded models learn that context is not knowledge. The
          // clone keeps safeMessagesText pristine: another model in the
          // fallback chain (without grounding) will re-slice the original.
          const ctxIndex = payload.messages.indexOf(implicitContextMessage);
          if (ctxIndex !== -1) {
            payload.messages[ctxIndex] = {
              role: 'system',
              content: implicitContextMessage.content + IMPLICIT_CONTEXT_SEARCH_ADDENDUM
            };
          }

          // Guard-flagged answers are regenerated with the search forced:
          // "required" makes the model call web_search before answering,
          // sidestepping its miscalibrated "I can explain this name" urge.
          // The orchestrator relaxes this to "auto" once results return.
          // Gated on the Tavily key so we never force a call that would
          // immediately error out.
          if (request.forceSearch && tavilyApiKey) {
            payload.tool_choice = "required";
          }
        }

        // --- THIS IS THE OPTIONAL FIX (HEADERS) ---
        // Create headers object
        const headers = {
          'Content-Type': 'application/json'
        };

        // Only add Authorization header if an API key is provided
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`;
        }
        // --- END OPTIONAL FIX ---

        // Ask OpenAI-compatible providers to attach the token usage object to
        // the terminal SSE chunk (Issue #28). Servers that reject the field
        // outright get one clean retry without it, further below.
        payload.stream_options = { include_usage: true };

        // Every HTTP round-trip this attempt makes (initial call, search
        // passes, fallback pass) bills tokens independently, so each response
        // carrying a usage object is logged as its own usage entry.
        const noteUsage = (data) => {
          if (!data || !data.usage) return;
          void recordAiUsage([{
            modelKey: modelConfig.id || ('unsaved:' + (modelConfig.name || modelConfig.modelName)),
            modelName: modelConfig.name || modelConfig.modelName,
            host: hostFromEndpoint(endpointUrl),
            promptName: promptName,
            kind: 'lookup',
            usage: data.usage
          }]);
        };

        streamResetPending = true;
        let result = await streamChatWithTimeout(endpointUrl, {
          method: 'POST',
          headers: headers, // Use the new headers object
          body: JSON.stringify(payload)
        }, 30000, emitStreamDelta, 120000, cancelController.signal);

        // Some strict OpenAI-compatible servers reject stream_options
        // instead of ignoring it (400 by convention, or 422 from
        // extra-field-forbidding FastAPI-style proxies). Peek at the error
        // (through a clone, so the regular error handling below can still
        // read the original body) and retry once without the field — usage
        // tracking must never break a lookup.
        if (!result.ok && isStreamOptionsRejectionStatus(result.response.status) && await bodyRejectsStreamOptions(result.response)) {
          delete payload.stream_options;
          streamResetPending = true;
          result = await streamChatWithTimeout(endpointUrl, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(payload)
          }, 30000, emitStreamDelta, 120000, cancelController.signal);
        }

        if (!result.ok) {
          const response = result.response;
          // --- NEW: ROBUST ERROR HANDLING ---
          // Handle errors that might be plain text OR json
          let errorMsg = response.statusText || `HTTP error ${response.status}`;
          const contentType = response.headers.get("content-type");

          if (contentType && contentType.includes("application/json")) {
            const errorData = await response.json();
            console.error("API Error Details (JSON):", errorData);
            errorMsg = (typeof errorData.error === 'string' ? errorData.error : errorData.error?.message) || errorData.message || errorData.detail || (Object.keys(errorData).length > 0 ? JSON.stringify(errorData) : null) || errorMsg;
          } else {
            const errorText = await response.text();
            console.error("API Error Details (Text):", errorText);
            errorMsg = errorText || errorMsg;
          }
          throw new Error(`${errorMsg}`);
          // --- END ROBUST ERROR HANDLING ---
        }

        let data = result.data;
        noteUsage(data);
        let aiText = "";
        let loopCount = 0;
        let usedWebSearch = false;
        const maxLoops = 3;
        const citations = [];
        const citationsByUrl = new Map();
        const maxCitations = 5;

        // Keep source metadata separate from the text given to the model so the
        // popup can render safe, clickable links after a grounded response.
        const addCitation = (result, query) => {
          if (!result || typeof result.url !== 'string') return null;

          let parsedUrl;
          try {
            parsedUrl = new URL(result.url);
          } catch (error) {
            return null;
          }

          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return null;

          const normalizedUrl = parsedUrl.href;
          if (citationsByUrl.has(normalizedUrl)) return citationsByUrl.get(normalizedUrl);
          if (citations.length >= maxCitations) return null;

          const citation = {
            id: `S${citations.length + 1}`,
            title: typeof result.title === 'string' && result.title.trim() ? result.title.trim() : parsedUrl.hostname,
            url: normalizedUrl,
            domain: parsedUrl.hostname,
            query: query
          };
          citations.push(citation);
          citationsByUrl.set(normalizedUrl, citation);
          return citation;
        };

        // The Orchestrator Loop
        while (loopCount < maxLoops) {
          const choice = data.choices && data.choices.length > 0 ? data.choices[0] : null;
          const message = choice ? choice.message : null;

          if (!message) {
            aiText = "The AI returned an empty response or the response was filtered.";
            break;
          }

          // Check if AI wants to use a tool
          if (message.tool_calls && message.tool_calls.length > 0) {
            const toolCall = message.tool_calls[0];
            
            if (toolCall.function.name === "web_search" && tavilyApiKey) {
              // 1. Extract the query
              const args = JSON.parse(toolCall.function.arguments);
              const query = args.query;
              
              // 2. Make the request to Tavily
              const tavilyResponse = await fetchWithTimeout("https://api.tavily.com/search", {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ api_key: tavilyApiKey, query: query, max_results: 3 })
              }, 30000, cancelController.signal);
              if (!tavilyResponse.ok) {
                throw new Error(`Search request failed: ${tavilyResponse.status} ${tavilyResponse.statusText}`);
              }
              const tavilyData = await tavilyResponse.json();
              
              // Format the search results
              let searchResultsText = "Search Results:\n";
              if (tavilyData.results && tavilyData.results.length > 0) {
                tavilyData.results.forEach(result => {
                  const citation = addCitation(result, query);
                  const title = typeof result.title === 'string' ? result.title : 'Untitled source';
                  const content = typeof result.content === 'string' ? result.content : '';
                  const sourceLabel = citation ? `[${citation.id}] ${citation.title} (${citation.url})` : title;
                  searchResultsText += `- ${sourceLabel}: ${content}\n`;
                });
              } else {
                searchResultsText += "No results found. Server returned: " + JSON.stringify(tavilyData);
              }

              // 3. Append to history and make next API call. Tool traffic is
              // attempt-local: pushing into payload.messages (not the shared
              // conversation) keeps a fallback retry's context pristine.
              payload.messages.push({
                role: "assistant",
                content: message.content || "",
                tool_calls: message.tool_calls
              }); // Safely add the AI's tool request
              payload.messages.push({
                role: "tool",
                tool_call_id: toolCall.id,
                name: "web_search",
                content: searchResultsText
              });
              
              // The forced first call has served its purpose; let the model
              // answer with the results instead of being forced to search
              // again on every orchestrator loop.
              if (request.forceSearch) {
                payload.tool_choice = "auto";
              }

              // If we are about to hit max loops, force the AI to answer by removing tools
              if (loopCount === maxLoops - 1) {
                delete payload.tools;
                delete payload.tool_choice;
              }
              
              // Re-fetch with the updated payload
              streamResetPending = true;
              const nextResult = await streamChatWithTimeout(endpointUrl, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify(payload)
              }, 30000, emitStreamDelta, 120000, cancelController.signal);

               const nextResponse = nextResult.ok ? null : nextResult.response;
               if (!nextResult.ok) {
                   let errDetails = "";
                   try {
                     const errJson = await nextResponse.json();
                     errDetails = (errJson.error && errJson.error.message) ? errJson.error.message : JSON.stringify(errJson);
                   } catch (e) {
                     errDetails = "Could not parse error details.";
                   }

                   // Some OpenAI-compatible providers (notably some Groq models) can
                   // fail to parse a *subsequent* model-generated tool call. The search
                   // result is already in the conversation, so retry once with tools
                   // disabled and require the model to produce its final text answer.
                   if (nextResponse.status === 400 && errDetails.includes("failed_generation")) {
                     delete payload.tools;
                     payload.tool_choice = "none";
                     streamResetPending = true;

                     const fallbackResult = await streamChatWithTimeout(endpointUrl, {
                       method: 'POST',
                       headers: headers,
                       body: JSON.stringify(payload)
                     }, 30000, emitStreamDelta, 120000, cancelController.signal);

                     if (!fallbackResult.ok) {
                       const fallbackResponse = fallbackResult.response;
                       let fallbackError = fallbackResponse.statusText || `HTTP error ${fallbackResponse.status}`;
                       try {
                         const fallbackJson = await fallbackResponse.json();
                         fallbackError = (typeof fallbackJson.error === 'string' ? fallbackJson.error : fallbackJson.error?.message) || fallbackJson.message || JSON.stringify(fallbackJson);
                       } catch (e) {
                         // Keep the HTTP status text when the provider returns non-JSON.
                       }
                       throw new Error(`HTTP error on search fallback: ${fallbackResponse.status} - ${fallbackError}`);
                     }

                     data = fallbackResult.data;
                   } else {
                     throw new Error(`HTTP error on search pass: ${nextResponse.status} - ${errDetails}`);
                   }
               } else {
                 data = nextResult.data;
               }
               noteUsage(data);
               loopCount++;
               usedWebSearch = true;
            } else if (toolCall.function.name === "web_search" && !tavilyApiKey) {
              throw new Error("AI tried to search the web, but no Tavily API Key is configured in settings.");
            } else {
               aiText = "Error: AI attempted to call an unknown tool: " + toolCall.function.name;
               break;
            }
          } else {
            // Standard text response received!
            aiText = message.content || "The AI returned an empty response.";
            break;
          }
        }
        
        // Fallback if it looped too many times or content was null
        if (!aiText) {
          const fallbackContent = data?.choices?.[0]?.message?.content;
          aiText = fallbackContent || "The AI reached maximum search depth or returned an empty response.";
        }

        // Issue #35: the [[SUGGESTIONS]] trailer never leaves the worker —
        // the returned definition, the lookup cache, and every downstream
        // consumer (display, saves, PDF, stash, verification) see clean
        // text, with the parsed chips riding alongside as a field. Runs
        // even when the instruction is disabled: defense in depth against
        // a cached era or an over-eager model.
        const { text: cleanText, suggestions } = extractSuggestions(aiText);

        return { definition: cleanText, suggestions: suggestions, usedWebSearch: usedWebSearch, citations: citations };
      }

      const failures = [];
      let answer = null;
      let usedModel = null;
      for (let i = 0; i < modelChain.length; i++) {
        try {
          answer = await requestDefinitionFromModel(modelChain[i]);
          // Issue #35: release any tail the marker holdback is still sitting
          // on (an answer genuinely ending in "[" etc.) so the live view
          // matches the final text before the popup settles the card.
          const heldTail = suggestionsFilter.flush();
          if (heldTail) emitVisibleDelta(heldTail);
          usedModel = modelChain[i];
          break;
        } catch (error) {
          if (cancelController.signal.aborted) {
            // The user pressed Stop: the whole request is dead — never
            // advance the fallback chain after a cancellation (Issue #24).
            sendResponse({ error: 'Generation stopped.', cancelled: true });
            return;
          }
          const failedName = modelChain[i].name || modelChain[i].modelName;
          console.error(`AI API call failed (${failedName}):`, error);
          failures.push({ name: failedName, message: error.message });
          if (i < modelChain.length - 1) {
            emitStreamStandby(failedName);
          }
        }
      }

      if (cancelController.signal.aborted) {
        sendResponse({ error: 'Generation stopped.', cancelled: true });
        return;
      }

      if (!answer) {
        // With a single-model chain keep the historical one-error wording.
        const detail = failures.length === 1
          ? `Failed to fetch definition: ${failures[0].message}`
          : `Failed to fetch definition: all ${failures.length} models in the fallback chain failed — ${failures.map(f => `${f.name}: ${f.message}`).join(' | ')}`;
        sendResponse({ error: detail, models: models, defaultModelId: defaultModelId, customPrompts: customPrompts || [], defaultPromptId: defaultPromptId });
        return;
      }

      // --- Lookup cache write (Issue #29) ---
      // Store only the answer-derived fields; live config (models, prompts,
      // grounding availability) is re-read and re-merged on every hit.
      // Fire-and-forget: a cache that fails to persist must never block or
      // fail the response.
      if (lookupCacheKey) {
        void lookupCacheSet(lookupCacheKey, {
          definition: answer.definition,
          suggestions: answer.suggestions || null,
          usedWebSearch: answer.usedWebSearch,
          citations: answer.citations,
          usedModelId: usedModel.id,
          usedModelName: usedModel.name || usedModel.modelName,
          fallbackFailedModels: failures.map(f => f.name),
          usedPrompt: prompt
        });
      }

      sendResponse({
        definition: answer.definition,
        suggestions: answer.suggestions || null,
        usedWebSearch: answer.usedWebSearch,
        citations: answer.citations,
        // Which model actually answered (differs from the requested one when
        // the chain had to fall back) and who failed along the way, so the
        // popup can label saves and notify instead of crediting a dead model.
        usedModelId: usedModel.id,
        usedModelName: usedModel.name || usedModel.modelName,
        // Whether a guard-flagged answer can be auto-regenerated with a
        // forced web search (the answering model is grounded + Tavily key
        // is configured).
        searchGroundingAvailable: !!(usedModel.enableSearchGrounding && tavilyApiKey),
        fallbackFailedModels: failures.map(f => f.name),
        usedPrompt: prompt, models: models, defaultModelId: defaultModelId, customPrompts: customPrompts || [], defaultPromptId: defaultPromptId, promptName: promptName
      });
    }).finally(() => {
      if (typeof request.requestId === 'string' && request.requestId) {
        activeGenerations.delete(request.requestId);
      }
    });

    // Return true to indicate that we will send a response asynchronously
    return true;
  }

  // --- Issue #24: abort an in-flight generation (popup Stop button) ---
  if (request.type === "cancelAiRequest") {
    const controller = (typeof request.requestId === 'string' && request.requestId)
      ? activeGenerations.get(request.requestId)
      : null;
    if (controller) {
      // Delete first so a double-click cannot abort a successor that reuses
      // the id; aborting an already-finished controller is a harmless no-op.
      activeGenerations.delete(request.requestId);
      controller.abort();
      sendResponse({ cancelled: true });
    } else {
      // Unknown or finished id — nothing in flight to stop.
      sendResponse({ cancelled: false });
    }
    return;
  }

  // --- Case 1.5: IPA transcription for the header word (Issue #37) ---
  // Decoration only: every failure path answers { ipa: null } so the popup's
  // badge stays hidden instead of surfacing an error next to a definition
  // that succeeded on its own.
  if (request.type === "getWordPronunciation") {
    const word = typeof request.word === 'string' ? normalizePronunciationWord(request.word) : '';
    const wordCount = word ? word.split(/\s+/).length : 0;
    if (!word || wordCount > 3 || word.length > 50) {
      // IPA is a dictionary affordance for words and short terms (≤3 words, ≤50 chars);
      // longer phrases, over-long text, and punctuation-only selections never get one.
      // Same thresholds as the popup's header gate.
      sendResponse({ ipa: null });
      return;
    }
    getSecretStorageConfig(['models', 'defaultModelId'], { models: [], defaultModelId: null }).then(async (data) => {
      const models = Array.isArray(data.models) ? data.models : [];
      // The popup's active model knows the language best; otherwise the
      // default, otherwise the first configured model.
      const model = (request.modelId ? models.find(m => m.id === request.modelId) : null)
        || models.find(m => m.id === data.defaultModelId)
        || models[0];
      if (!model || !model.endpointUrl) {
        sendResponse({ ipa: null });
        return;
      }
      try {
        sendResponse({ ipa: await getPronunciationForWord(word, model) });
      } catch (error) {
        console.error('Pronunciation lookup failed:', error);
        sendResponse({ ipa: null });
      }
    });
    return true;
  }

  // --- Case 2: Save an item to history ---
  if (request.type === "saveToHistory") {
    // We pass sendResponse as a callback to run *after* saving
    saveToHistory(request.word, request.definition, request.listId, request.modelName, request.promptName, request.sourceUrl, request.sourceTitle, request.citations, (err, result) => {
      if (err) {
        sendResponse({ status: "error", error: err.message });
      } else {
        sendResponse(result || { status: "saved" });
      }
    }, request.context, true, request.recognizeExisting && !request.allowDuplicate);
    // Return true to tell Chrome this is an async operation
    return true;
  }

  if (request.type === 'updateSavedMeaning') {
    updateSavedMeaning(request, sendResponse);
    return true;
  }

  // --- Clip: save the raw selection to history without an AI call ---
  // --- Case 2.4: Fast clip save ---
  // Clips land in a dedicated "Clips" list (created automatically if it doesn't
  // exist yet). Saving a clip never mutates lastUsedListId, so the user's active
  // study list remains preselected when doing normal lookups. Duplicate clips
  // (same full text, same clips list) are skipped.
  if (request.type === "saveClip") {
    const clipText = typeof request.text === 'string' ? request.text.trim() : '';
    if (!clipText) {
      sendResponse({ status: 'error', error: 'Nothing selected to clip.' });
      return;
    }

    let cleanContext = null;
    if (request.context && typeof request.context === 'object') {
      const sentence = typeof request.context.sentence === 'string' ? request.context.sentence.trim().slice(0, 400) : '';
      const pageTitle = typeof request.context.pageTitle === 'string' ? request.context.pageTitle.trim().slice(0, 200) : '';
      if (sentence || pageTitle) {
        cleanContext = {};
        if (sentence) cleanContext.sentence = sentence;
        if (pageTitle) cleanContext.pageTitle = pageTitle;
      }
    }

    // The Clips-list find-or-create is a read-modify-write on wordLists, so
    // it runs inside the same queue that serializes history writes. Without
    // this, two near-simultaneous clips (or a clip racing options-page list
    // edits) could both create a "Clips" list — the loser's whole-array
    // write orphans the other's list id.
    historySavePromise = historySavePromise.then(() => {
      return new Promise((resolve) => {
        chrome.storage.local.get(['history', 'wordLists'], (result) => {
          if (chrome.runtime.lastError) {
            sendResponse({ status: 'error', error: chrome.runtime.lastError.message });
            resolve();
            return;
          }

          const history = result.history || [];
          let wordLists = result.wordLists || [];

          // Find existing "Clips" list (case-insensitive) or create one
          let clipsList = wordLists.find(l => l.name && l.name.trim().toLowerCase() === 'clips');
          const isNewList = !clipsList;
          if (isNewList) {
            clipsList = { id: `list_${Date.now()}`, name: 'Clips' };
            wordLists.push(clipsList);
          }

          const listId = clipsList.id;

          const isDuplicate = history.some(item =>
            item.modelName === 'clip' &&
            item.word === clipText &&
            (item.listId || null) === listId
          );
          if (isDuplicate) {
            sendResponse({ status: 'duplicate' });
            resolve();
            return;
          }

          const performSave = () => {
            saveToHistory(clipText, '', listId, 'clip', 'Clip', request.sourceUrl, request.sourceTitle, [], (err) => {
              if (err) {
                sendResponse({ status: 'error', error: err.message });
              } else {
                sendResponse({ status: 'saved' });
              }
            }, cleanContext, false);
            // The history write runs in saveToHistory's own queued task;
            // this task's job (the wordLists read-modify-write) is done.
            resolve();
          };

          if (isNewList) {
            chrome.storage.local.set({ wordLists: wordLists }, () => {
              if (chrome.runtime.lastError) {
                sendResponse({ status: 'error', error: chrome.runtime.lastError.message });
                resolve();
                return;
              }
              performSave();
            });
          } else {
            performSave();
          }
        });
      });
    }).catch((err) => {
      // A rejected task would poison the queue for every future save, so
      // failures settle here instead (the queue continues with a resolved
      // promise). sendResponse may already have fired; a second call is a
      // harmless no-op for the caller.
      try {
        sendResponse({ status: 'error', error: err && err.message ? err.message : 'Clip save failed.' });
      } catch (e) { /* channel already closed */ }
    });
    return true;
  }

  // --- Case 2.5: Open PDF Tab ---
  if (request.type === "openPdfTab") {
    openPrintTab(request.htmlContent);
  }

  // --- Case 2.6: Escape hatch — reopen a failed PDF in Chrome's viewer ---
  if (request.type === "openNativeViewer") {
    handleOpenNativeViewer(request, sender, sendResponse);
    return true; // async — responded once the navigation is kicked off
  }

  // --- Case 2.8: Test AI Connection & Setup ---
  if (request.type === "testConnection") {
    handleTestConnection(request, sendResponse);
    return true; // async
  }

  // --- Issue #28: reset the usage/token counters (Options page dashboard) ---
  if (request.type === "clearAiUsageStats") {
    clearAiUsageStats().then(() => {
      sendResponse({ status: "cleared" });
    });
    return true; // async
  }

  // --- Issue #26: conversation stash (resume accidental dismissals) ---
  if (request.type === "stashConversation") {
    setConvoStash(request.payload || null).then((ok) => {
      sendResponse({ ok: ok });
    });
    return true; // async
  }
  if (request.type === "getLastConversation") {
    getConvoStash().then((payload) => {
      sendResponse({ payload: payload });
    });
    return true; // async
  }

  if (request.type === 'clearConversationDraft') {
    clearConvoDraft().then(ok => sendResponse({ ok }));
    return true;
  }

  // --- Issue #25: refresh the due-cards toolbar badge on request ---
  // Extension pages (options) can no longer clear the badge themselves now
  // that it shows the due count; they ask the worker to recompute it.
  if (request.type === "refreshDueCardsBadge") {
    updateDueCardsBadge();
    sendResponse({ ok: true });
    return;
  }

  // A page found no saved-word index (an update whose onInstalled run
  // failed, or storage cleared by hand): build it now.
  if (request.type === 'buildSavedWordIndex') {
    refreshSavedWordIndex().then(() => sendResponse({ ok: true }));
    return true;
  }

  // --- Case 2.9: Open Options Page Tab (e.g. support-content) ---
  if (request.type === "openOptionsTab") {
    const targetTab = request.tab || 'support-content';
    chrome.storage.local.set({ activeOptionsTab: targetTab }, () => {
      chrome.runtime.openOptionsPage();
    });
  }

  // --- Launcher popup: due-card count + today's usage snapshot ---
  if (request.type === "getLauncherSnapshot") {
    getLauncherSnapshot().then(sendResponse);
    return true; // async
  }

  // --- Case 3: Get all word lists ---
  if (request.type === "getWordLists") {
    // --- UPDATED: Now also get the lastUsedListId ---
    chrome.storage.local.get({ wordLists: [], lastUsedListId: null }, (data) => {
      // Send back both the lists and the last used ID
      sendResponse({ lists: data.wordLists, lastUsedListId: data.lastUsedListId });
    });
    return true; // Async response
  }

  // --- NEW: Case 4: Create a new list ---
  if (request.type === "createList") {
    const listName = request.listName;
    if (listName && listName.trim()) {
      chrome.storage.local.get({ wordLists: [] }, (data) => {
        const lists = data.wordLists;
        // Check for duplicates (optional but good)
        if (lists.some(l => l.name === listName.trim())) {
          sendResponse({ error: "List already exists" });
          return;
        }

        const newList = { id: `list_${new Date().getTime()}`, name: listName.trim() };
        if (request.parentId) {
          newList.parentId = request.parentId;
        }
        lists.push(newList);

        chrome.storage.local.set({ wordLists: lists }, () => {
          sendResponse({ success: true, newList: newList });
        });
      });
    } else {
      sendResponse({ error: "Invalid list name" });
    }
    return true; // Async response
  }

  // --- NEW: Case 5: Check Backup manually (from Options) ---
  if (request.type === "checkBackupReminder") {
    performAutoBackupCheck();
  }

  // --- NEW: Case 6: Force Manual Backup ---
  if (request.type === "manualBackup" || request.type === "testBackup") {
    // Force a backup regardless of time
    triggerBackup("Manual", request.backupInclude);
  }

  // --- Case 7: Verify AI Response ---
  if (request.type === "verifyAiResponse") {
    getSecretStorageConfig(['models', 'verificationModelId', 'enableImplicitContext']).then(async (data) => {
      const { models, verificationModelId } = data;
      if (!models || models.length === 0) {
        sendResponse({ error: "No models available for verification." });
        return;
      }

      let modelToUse = models.find(m => m.id === verificationModelId);
      if (!modelToUse) {
        modelToUse = models[0];
      }

      const { endpointUrl, modelName, apiKey } = modelToUse;
      const { originalPrompt, aiResponse } = request;

      // The answering model saw the implicit context (when enabled); the
      // verifier must see it too, or it flags context-derived facts as
      // claims the answering model could not possibly know.
      let contextSection = '';
      if (data.enableImplicitContext !== false) {
        const cleanContext = cleanImplicitContext(request.context);
        if (cleanContext) {
          const ctxParts = [];
          if (cleanContext.pageTitle) ctxParts.push(`page title: "${cleanContext.pageTitle}"`);
          if (cleanContext.sentence) ctxParts.push(`sentence containing the selection: "${cleanContext.sentence}"`);
          contextSection = `\n\nPage context the answering model was given (only to disambiguate which meaning of the term applies): ${ctxParts.join('; ')}. Treat statements in the AI Response that accurately reflect this context as taken from it, not as fabrications.`;
        }
      }

      const verificationPrompt = `You are a strict factual verification system. Review the following original prompt and AI response. Identify any hallucinations, fabricated facts, or logical errors. Output your response as a raw JSON object with this exact structure: {"is_hallucinating": boolean, "reasoning": "brief explanation", "corrections": ["string"]}. Do not include markdown formatting or any other text.\n\nOriginal Prompt: ${originalPrompt}${contextSection}\n\nAI Response: ${aiResponse}`;

      const payload = {
        "model": modelName,
        "messages": [{ role: "user", content: verificationPrompt }],
        "stream": false
      };
      
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
      
      try {
        const response = await fetchWithTimeout(endpointUrl, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(payload)
        });
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();

        // The verifier is a real billed completion — log its tokens too
        // (Issue #28), flushed before the channel closes.
        await recordAiUsage([{
          modelKey: modelToUse.id || ('unsaved:' + (modelToUse.name || modelToUse.modelName)),
          modelName: modelToUse.name || modelToUse.modelName,
          host: hostFromEndpoint(endpointUrl),
          promptName: 'Hallucination Guard',
          kind: 'verification',
          usage: result.usage
        }]);

        let content = '';
        
        if (result.choices && result.choices.length > 0 && result.choices[0].message) {
           content = result.choices[0].message.content;
        } else if (result.message && result.message.content) {
           content = result.message.content;
        } else if (result.response) {
           content = result.response;
        } else {
           throw new Error("Unexpected API response structure.");
        }
        
        content = content.replace(/```json/gi, '').replace(/```/g, '').trim();
        let verificationResult;
        try {
          verificationResult = JSON.parse(content);
        } catch(e) {
          console.error("Failed to parse verification JSON:", content);
          sendResponse({ error: "Failed to parse verification result." });
          return;
        }
        
        // The checking model's display name, so the popup can say who
        // checked the answer. Only the user's own label leaves the worker.
        sendResponse({ success: true, result: verificationResult, checkedBy: modelToUse.name || modelToUse.modelName || '' });
        
      } catch (error) {
        console.error("Verification API Error:", error);
        sendResponse({ error: error.message });
      }
    });
    return true; // async
  }

});

let historySavePromise = Promise.resolve();

// Unique identity for history items. A millisecond ISO timestamp is NOT
// unique (bulk saves, stacked popups), and identity operations elsewhere
// (edit/delete/favorite/merge) must not conflate two items saved in the
// same millisecond.
function generateHistoryItemId() {
  return 'h_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

// --- UPDATED to accept source URL, title, optional context, and updateLastUsed flag ---
function saveToHistory(word, definition, listId, modelName, promptName, sourceUrl, sourceTitle, citations, callback, context = null, updateLastUsed = true, recognizeExisting = false) {
  historySavePromise = historySavePromise.then(() => {
    return new Promise((resolve) => {
      chrome.storage.local.get(['history'], (result) => {
        if (chrome.runtime.lastError) {
          console.error("Failed to read history from storage:", chrome.runtime.lastError);
          if (callback) {
            callback(chrome.runtime.lastError);
          }
          resolve();
          return;
        }

        let history = result.history || [];

        // Check inside the shared write queue, so simultaneous saves from
        // separate pages cannot silently create duplicate meanings.
        if (recognizeExisting && history.some(item => normalizeSavedWord(item.word) === normalizeSavedWord(word))) {
          if (callback) callback(null, { status: 'duplicate' });
          resolve();
          return;
        }

        // Create new history item
        const newItem = {
          id: generateHistoryItemId(),
          word: word,
          definition: definition,
          timestamp: new Date().toISOString(),
          listId: listId,
          modelName: modelName,
          promptName: promptName,
          sourceUrl: sourceUrl || '',
          sourceTitle: sourceTitle || '',
          citations: Array.isArray(citations) ? citations.slice(0, 5) : []
        };
        if (context && typeof context === 'object') {
          newItem.context = context;
        }

        // Add new item to the beginning of the array
        history.unshift(newItem);

        const storageUpdates = { history: history };
        if (updateLastUsed) {
          storageUpdates.lastUsedListId = listId;
        }

        chrome.storage.local.set(storageUpdates, () => {
          if (chrome.runtime.lastError) {
            console.error("Failed to save history to storage:", chrome.runtime.lastError);
            if (callback) {
              callback(chrome.runtime.lastError);
            }
          } else {
            if (callback) {
              callback(null);
            }
          }
          resolve();
        });
      });
    });
  });
}

function normalizeSavedWord(word) {
  return typeof word === 'string' ? word.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

// Use the same queue as saves. Replace only explanation metadata, preserving
// the original identity, list, capture date, notes, favorites and FSRS state.
function updateSavedMeaning(request, sendResponse) {
  historySavePromise = historySavePromise.then(() => new Promise(resolve => {
    const finish = (response) => { sendResponse(response); resolve(); };
    chrome.storage.local.get(['history'], result => {
      if (chrome.runtime.lastError) return finish({ status: 'error', error: 'Could not read saved history.' });
      const history = Array.isArray(result.history) ? result.history : [];
      const previous = request.previousItem;
      if (!previous || typeof request.definition !== 'string' || !request.definition.trim()) {
        return finish({ status: 'error', error: 'No completed explanation to update.' });
      }
      const matches = history.filter(item => previous.id ? item.id === previous.id :
        !item.id && item.timestamp === previous.timestamp && item.word === previous.word && item.listId === previous.listId);
      if (matches.length !== 1 || JSON.stringify(matches[0]) !== JSON.stringify(previous)) {
        return finish({ status: 'error', error: 'This saved entry changed or was deleted. Review it and try again.' });
      }
      const item = matches[0];
      Object.assign(item, {
        definition: request.definition,
        context: request.context || null,
        sourceUrl: request.sourceUrl || '',
        sourceTitle: request.sourceTitle || '',
        modelName: request.modelName,
        promptName: request.promptName,
        citations: Array.isArray(request.citations) ? request.citations.slice(0, 5) : [],
        updatedAt: new Date().toISOString()
      });
      if (!item.id) item.id = generateHistoryItemId();
      chrome.storage.local.set({ history }, () => {
        finish(chrome.runtime.lastError ? { status: 'error', error: 'Could not update saved history.' } : { status: 'saved' });
      });
    });
  }));
}

// --- Due-cards toolbar badge & review streak (Issue #25) ---
// The toolbar icon's badge shows how many flashcards are due right now,
// computed from the same nextReview timestamps the review session uses
// (FSRS.isDue: never reviewed, or due date in the past). Unexplained clips
// are excluded exactly like startFlashcardReview filters them, so the badge
// count always matches what a session would actually serve. The badge is
// the extension's only always-visible surface, so it doubles as the daily
// review nudge: cards become due as time passes (not just on writes), so a
// periodic alarm refreshes the count across the day, including the local
// midnight rollover. The companion day-streak stat lives on the Flashcards
// tab (options.js loadStats).
const DUE_BADGE_ALARM_NAME = 'dueCardsBadgeRefresh';
const DUE_BADGE_REFRESH_MINUTES = 30;
const DUE_BADGE_DISPLAY_MAX = 999;

function isDueForBadge(item, now) {
  if (!item || typeof item !== 'object') return false;
  // Unexplained clips are skipped by review sessions — their card back
  // would be blank until a definition exists.
  if (item.modelName === 'clip' && !item.definition) return false;
  return !item.nextReview || item.nextReview <= now;
}

function setBadgeTextChecked(text) {
  chrome.action.setBadgeText({ text: text }, () => { void chrome.runtime.lastError; });
}

function applyDueCardsBadge(dueCount) {
  if (!Number.isFinite(dueCount) || dueCount <= 0) {
    setBadgeTextChecked('');
    return;
  }
  const text = dueCount > DUE_BADGE_DISPLAY_MAX ? `${DUE_BADGE_DISPLAY_MAX}+` : String(dueCount);
  chrome.action.setBadgeBackgroundColor({ color: '#DC2626' }, () => { void chrome.runtime.lastError; });
  // Badge text color is Chrome 110+; on older Chrome the platform default
  // (white or black, chosen for contrast) applies.
  if (chrome.action.setBadgeTextColor) {
    chrome.action.setBadgeTextColor({ color: '#FFFFFF' }, () => { void chrome.runtime.lastError; });
  }
  setBadgeTextChecked(text);
}

function computeDueCardsCount(history, now) {
  const items = Array.isArray(history) ? history : [];
  let due = 0;
  for (const item of items) {
    if (isDueForBadge(item, now)) due++;
  }
  return due;
}

function updateDueCardsBadge() {
  chrome.storage.sync.get({ dueBadgeEnabled: true }, (syncData) => {
    if (syncData.dueBadgeEnabled === false) {
      setBadgeTextChecked('');
      return;
    }
    chrome.storage.local.get({ history: [] }, (localData) => {
      applyDueCardsBadge(computeDueCardsCount(localData.history, Date.now()));
    });
  });
}

// Serves the toolbar launcher popup in one round trip: how many cards are
// due right now, plus today's usage bucket for the Issue #28 snapshot line.
// Keeping the due and day-bucket rules here (isDueForBadge, localDayKey)
// means popup.js only renders what the worker computed.
async function getLauncherSnapshot() {
  const emptyToday = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  try {
    const store = await chrome.storage.local.get({ history: [], [AI_USAGE_STATS_KEY]: null });
    const dueCount = computeDueCardsCount(store.history, Date.now());
    const stats = store[AI_USAGE_STATS_KEY];
    const dayBucket = stats && stats.byDay ? stats.byDay[localDayKey(Date.now())] : null;
    const today = emptyToday;
    if (dayBucket && typeof dayBucket === 'object') {
      for (const field of Object.keys(emptyToday)) {
        today[field] = Number(dayBucket[field]) || 0;
      }
    }
    return { dueCount, today };
  } catch (err) {
    console.warn('Failed to build launcher snapshot:', err);
    return { dueCount: 0, today: emptyToday };
  }
}

// Review sessions write history once per rated card, and saves/imports can
// touch it repeatedly — coalesce bursts into a single recompute. A short
// setTimeout is safe in an MV3 worker: the storage event that scheduled it
// keeps the worker alive well past 250ms.
let dueBadgeRefreshTimer = null;
function scheduleDueBadgeRefresh() {
  if (dueBadgeRefreshTimer) clearTimeout(dueBadgeRefreshTimer);
  dueBadgeRefreshTimer = setTimeout(() => {
    dueBadgeRefreshTimer = null;
    updateDueCardsBadge();
  }, 250);
}

// Created only on startup/install (not on every worker evaluation): a
// top-level alarms.create would reset the 30-minute window each time the
// MV3 worker cold-starts, and a frequently re-woken worker could defer the
// alarm indefinitely. The get-guard keeps the cadence stable across worker
// restarts; alarms themselves persist until the extension is removed.
function ensureDueBadgeAlarm() {
  try {
    chrome.alarms.get(DUE_BADGE_ALARM_NAME, (existing) => {
      void chrome.runtime.lastError;
      if (!existing) {
        chrome.alarms.create(DUE_BADGE_ALARM_NAME, { periodInMinutes: DUE_BADGE_REFRESH_MINUTES });
      }
    });
  } catch (e) {
    // Alarms API unavailable: the badge still refreshes on history writes,
    // startup, and settings changes — only time-based drift goes stale.
  }
}

// --- Saved word marks: a compact word index for content scripts ---
// The content script runs in every frame of every tab and marks saved words
// on the page, so it must not read the whole history (definitions, review
// logs) on each load. The worker keeps the distinct saved words in a small
// sorted list under savedWordIndex. Only explained entries short enough to
// be a term are listed; the content script applies the finer rules. The
// list is rewritten only when the set of words changes, so a flashcard
// rating, which rewrites history, does not make every tab scan again.
const SAVED_WORD_INDEX_KEY = 'savedWordIndex';
const SAVED_WORD_INDEX_MAX_CHARS = 80;
let savedWordIndexQueue = Promise.resolve();

function computeSavedWordIndex(history) {
  const words = new Set();
  for (const item of Array.isArray(history) ? history : []) {
    if (!item || typeof item.word !== 'string' || typeof item.definition !== 'string' || !item.definition.trim()) continue;
    const word = normalizeSavedWord(item.word);
    if (word && word.length <= SAVED_WORD_INDEX_MAX_CHARS) words.add(word);
  }
  return [...words].sort();
}

// history: the new array when the caller has it (a storage change), or
// undefined to read it from storage. Queued so writes land in order.
function refreshSavedWordIndex(history) {
  savedWordIndexQueue = savedWordIndexQueue.then(() => new Promise(resolve => {
    const write = (words) => {
      chrome.storage.local.get({ [SAVED_WORD_INDEX_KEY]: null }, (data) => {
        if (chrome.runtime.lastError) return resolve();
        const previous = data[SAVED_WORD_INDEX_KEY];
        const same = previous && Array.isArray(previous.words) && previous.words.length === words.length &&
          previous.words.every((word, i) => word === words[i]);
        if (same) return resolve();
        chrome.storage.local.set({ [SAVED_WORD_INDEX_KEY]: { version: 1, words } }, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      });
    };
    if (history !== undefined) {
      write(computeSavedWordIndex(history));
      return;
    }
    chrome.storage.local.get({ history: [] }, (data) => {
      if (chrome.runtime.lastError) return resolve();
      write(computeSavedWordIndex(data.history));
    });
  }));
  return savedWordIndexQueue;
}

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local' && changes.history) {
    scheduleDueBadgeRefresh();
    refreshSavedWordIndex(changes.history.newValue || []);
  }
  if (namespace === 'sync' && changes.dueBadgeEnabled) {
    updateDueCardsBadge();
  }
});

// --- NEW: Auto-Backup Logic ---

// Check every 60 minutes
chrome.alarms.create("checkBackupReminder", { periodInMinutes: 60 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "checkBackupReminder") {
    performAutoBackupCheck();
  }
  if (alarm.name === DUE_BADGE_ALARM_NAME) {
    updateDueCardsBadge();
  }
});

// Also check on startup
chrome.runtime.onStartup.addListener(() => {
  performAutoBackupCheck();
  // Badge state persists across browser restarts; recompute it (and make
  // sure the periodic refresh alarm exists) so the count is fresh.
  ensureDueBadgeAlarm();
  updateDueCardsBadge();
  refreshSavedWordIndex();
});

// And on installed
chrome.runtime.onInstalled.addListener(() => {
  performAutoBackupCheck();
  ensureDueBadgeAlarm();
  updateDueCardsBadge();
  refreshSavedWordIndex();
});

// Listen for changes in settings to update immediately
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes.backupReminderFrequency) {
    performAutoBackupCheck();
  }
});

function performAutoBackupCheck() {
  chrome.storage.sync.get({ backupReminderFrequency: 0 }, (syncData) => {
    const frequencyDays = syncData.backupReminderFrequency;

    // specific check: if 0 (disabled), ensure no badge/action.
    // The toolbar badge now belongs to the due-card count (Issue #25), so
    // this refreshes that badge instead of blindly clearing it.
    if (frequencyDays === 0) {
      updateDueCardsBadge();
      return;
    }

    chrome.storage.local.get({ lastBackupTime: 0 }, (localData) => {
      const lastBackup = localData.lastBackupTime;
      const now = Date.now();
      const msPerDay = 24 * 60 * 60 * 1000;
      const daysSinceBackup = (now - lastBackup) / msPerDay;

      // If time has passed, Trigger the Backup!
      if (daysSinceBackup >= frequencyDays) {
        triggerBackup("Auto");
      }
    });
  });
}

// --- NEW: Better Download Tracking ---
chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state && delta.state.current === 'complete') {
    // Check if this download ID matches a pending backup
    chrome.storage.local.get(['pendingBackupId', 'pendingBackupType'], (data) => {
      if (data.pendingBackupId === delta.id) {
        console.log("Backup download completed successfully.");
        chrome.storage.local.set({
          lastBackupTime: Date.now(),
          lastBackupType: data.pendingBackupType,
          pendingBackupId: null // clear pending
        });
      }
    });
  } else if (delta.error) {
    console.error("Backup download failed:", delta.error.current);
    // Optionally save the error to display to user
    chrome.storage.local.get(['pendingBackupId'], (data) => {
      if (data.pendingBackupId === delta.id) {
        chrome.storage.local.set({
          lastBackupError: delta.error.current,
          pendingBackupId: null
        });
      }
    });
  }
});

// --- NEW: Unicode-safe Base64 encoder (replaces deprecated unescape/encodeURIComponent combo) ---
// Works in service workers where `unescape` is being phased out.
function base64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000; // Avoid call-stack overflow on large strings
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function sanitizeUrlSecrets(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    parsed.username = '';
    parsed.password = '';
    const sensitiveParams = ['key', 'apikey', 'api_key', 'token', 'access_token', 'auth', 'secret', 'password', 'bearer'];
    const toDelete = [];
    for (const key of parsed.searchParams.keys()) {
      if (sensitiveParams.includes(key.toLowerCase())) {
        toDelete.push(key);
      }
    }
    for (const key of toDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch (e) {
    return rawUrl;
  }
}

const DEFAULT_BACKUP_INCLUDE = {
  history: true,
  review: true,
  models: true,
  prompts: true,
  apiKeys: true,
  anki: true,
  voice: true,
  pdf: true,
  general: true
};

function triggerBackup(type = "Auto", customBackupInclude = null) {
  // 1. Fetch all data to backup.
  chrome.storage.local.get(null, (localData) => {
    chrome.storage.sync.get(null, (syncData) => {
      const backupInclude = {
        ...DEFAULT_BACKUP_INCLUDE,
        ...(customBackupInclude || syncData.backupInclude || {})
      };

      const isLocalSecrets = Boolean(syncData.secretsLocalOnly);
      const secretsSource = isLocalSecrets ? localData : syncData;

      const backupData = {
        exportedAt: new Date().toISOString(),
        backupType: type,
        backupInclude: backupInclude,
        version: "1.3"
      };
      if (syncData.secretsLocalOnly !== undefined) {
        backupData.secretsLocalOnly = syncData.secretsLocalOnly;
      }

      // 1. Vocabulary History & Lists. When review progress is excluded,
      // the scheduling fields are stripped so the backup stays shareable.
      if (backupInclude.history) {
        const stripReviewProgress = (item) => {
          if (backupInclude.review) return item;
          const {
            nextReview, interval, lastReviewed, stability, difficulty,
            reps, lapses, learningSteps, state, reviewLog, ...rest
          } = item;
          return rest;
        };
        backupData.history = (localData.history || []).map(stripReviewProgress);
        backupData.wordLists = localData.wordLists || [];
      }

      // 2. AI Models Configuration
      if (backupInclude.models) {
        let modelsList = (secretsSource.models || []).map(m => ({ ...m }));
        if (!backupInclude.apiKeys) {
          modelsList = modelsList.map(m => {
            const sanitized = { ...m };
            sanitized.apiKey = "";
            if (sanitized.endpointUrl) {
              sanitized.endpointUrl = sanitizeUrlSecrets(sanitized.endpointUrl);
            }
            return sanitized;
          });
        }
        backupData.models = modelsList;
        const defId = secretsSource.defaultModelId !== undefined ? secretsSource.defaultModelId : syncData.defaultModelId;
        if (defId !== undefined) backupData.defaultModelId = defId;
        const verId = secretsSource.verificationModelId !== undefined ? secretsSource.verificationModelId : syncData.verificationModelId;
        if (verId !== undefined) backupData.verificationModelId = verId;
        if (syncData.enableHallucinationGuard !== undefined) backupData.enableHallucinationGuard = syncData.enableHallucinationGuard;
        if (syncData.enableModelFallback !== undefined) backupData.enableModelFallback = syncData.enableModelFallback;
        if (syncData.enableImplicitContext !== undefined) backupData.enableImplicitContext = syncData.enableImplicitContext;
      }

      // 3. Custom Prompts
      if (backupInclude.prompts) {
        backupData.customPrompts = syncData.customPrompts || [];
        if (syncData.defaultPromptId !== undefined) backupData.defaultPromptId = syncData.defaultPromptId;
      }

      // 4. API Keys & Secrets (Tavily, STT, etc.)
      if (backupInclude.apiKeys) {
        const tavily = secretsSource.tavilyApiKey !== undefined ? secretsSource.tavilyApiKey : syncData.tavilyApiKey;
        if (tavily !== undefined) backupData.tavilyApiKey = tavily;
        const sttKey = secretsSource.sttApiKey !== undefined ? secretsSource.sttApiKey : syncData.sttApiKey;
        if (sttKey !== undefined) backupData.sttApiKey = sttKey;
        const sttHdr = secretsSource.sttCustomHeaders !== undefined ? secretsSource.sttCustomHeaders : syncData.sttCustomHeaders;
        if (sttHdr !== undefined) backupData.sttCustomHeaders = sttHdr;
      }

      // 5. Anki Settings
      if (backupInclude.anki && syncData.ankiSettings !== undefined) {
        backupData.ankiSettings = syncData.ankiSettings;
      }

      // 6. Voice & Audio (TTS / STT)
      if (backupInclude.voice) {
        if (syncData.ttsSettings !== undefined) backupData.ttsSettings = syncData.ttsSettings;
        if (syncData.sttEngine !== undefined) backupData.sttEngine = syncData.sttEngine;
        if (syncData.sttApiUrl !== undefined) {
          backupData.sttApiUrl = backupInclude.apiKeys ? syncData.sttApiUrl : sanitizeUrlSecrets(syncData.sttApiUrl);
        }
        if (syncData.sttModel !== undefined) backupData.sttModel = syncData.sttModel;
        if (syncData.sttCustomFormData !== undefined) backupData.sttCustomFormData = syncData.sttCustomFormData;
      }

      // 7. PDF Annotations & Settings
      if (backupInclude.pdf) {
        const pdfAnnotations = {};
        for (const key of Object.keys(localData)) {
          // pdf_doc_identities / pdf_variant_decisions ride along so a
          // restored backup keeps URL-variant merge detection working
          // (issue #21); the restore path merges any pdf_* key back.
          // Keep annotation-source markers with highlights: an empty list
          // plus its marker means embedded marks were intentionally deleted.
          if (key === 'pdf_author_name' || key.startsWith('pdf_highlights_') || key.startsWith('pdf_annotation_source_') || key.startsWith('pdf_bookmarks_') || key.startsWith('pdf_lastpage_') || key === 'pdf_doc_identities' || key === 'pdf_variant_decisions') {
            pdfAnnotations[key] = localData[key];
          }
        }
        backupData.pdfAnnotations = pdfAnnotations;
        if (syncData.pdfViewerEnabled !== undefined) backupData.pdfViewerEnabled = syncData.pdfViewerEnabled;
      }

      // 8. General & UI Preferences
      if (backupInclude.general) {
        if (syncData.uiTheme !== undefined) backupData.uiTheme = syncData.uiTheme;
        if (syncData.followupCustomMessage !== undefined) backupData.followupCustomMessage = syncData.followupCustomMessage;
        if (syncData.showUserQuestions !== undefined) backupData.showUserQuestions = syncData.showUserQuestions;
        if (syncData.enableFollowupSuggestions !== undefined) backupData.enableFollowupSuggestions = syncData.enableFollowupSuggestions;
        if (syncData.wordCursorInFullscreen !== undefined) backupData.wordCursorInFullscreen = syncData.wordCursorInFullscreen;
        if (syncData.markSavedWordsOnPages !== undefined) backupData.markSavedWordsOnPages = syncData.markSavedWordsOnPages;
        if (syncData.followupChips !== undefined) backupData.followupChips = syncData.followupChips;
        if (syncData.backupReminderFrequency !== undefined) backupData.backupReminderFrequency = syncData.backupReminderFrequency;
        if (syncData.backupSubfolder !== undefined) backupData.backupSubfolder = syncData.backupSubfolder;
      }

      // 9. Personalized FSRS Memory Model (governed by the review-progress toggle)
      if (backupInclude.review) {
        if (syncData.customFsrsWeights !== undefined) backupData.customFsrsWeights = syncData.customFsrsWeights;
        if (syncData.customFsrsWeightsMeta !== undefined) backupData.customFsrsWeightsMeta = syncData.customFsrsWeightsMeta;
      }

      // 2. Create Data URI (Base64) - Service Worker safe
      const jsonString = JSON.stringify(backupData, null, 2);
      // Encode properly to handle Unicode characters without the deprecated `unescape`.
      const base64Content = base64EncodeUtf8(jsonString);
      const url = `data:application/json;base64,${base64Content}`;

      // 3. Determine Filename
      const dateStr = new Date().toISOString().slice(0, 10);
      const timestamp = new Date().getTime(); // ensure uniqueness
      const defaultFilename = `infopedia_backup_${dateStr}_${timestamp}.json`;

      // 4. Check Subfolder setting (already fetched above in syncData)
      let finalPath = defaultFilename;
      if (syncData.backupSubfolder && syncData.backupSubfolder.trim()) {
        // Allow simple subfolder organization
        const folder = syncData.backupSubfolder.trim().replace(/[<>:"/\\|?*]/g, ''); // sanitize
        if (folder) {
          finalPath = `${folder}/${defaultFilename}`;
        }
      }

      try {
        if (!chrome.downloads || !chrome.downloads.download) {
          throw new Error("chrome.downloads API is not available. Check permissions.");
        }

        // 5. Download
        chrome.downloads.download({
          url: url,
          filename: finalPath,
          saveAs: false, // Attempt to save automatically without prompt
          conflictAction: 'uniquify'
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error("Auto-Backup Start Failed:", chrome.runtime.lastError);
            chrome.storage.local.set({ lastBackupError: chrome.runtime.lastError.message });
          } else {
            console.log("Auto-Backup Started. ID:", downloadId);
            // --- CHANGED: Don't set success yet. Set "Pending". ---
            chrome.storage.local.set({
              pendingBackupId: downloadId,
              pendingBackupType: type,
              lastBackupError: null // clear previous errors
            });
          }
        });
      } catch (err) {
        console.error("Backup Exception:", err);
        chrome.storage.local.set({ lastBackupError: err.message });
      }
    });
  });
}

// --- NEW: Intercept PDF URLs and redirect to custom PDF.js viewer ---
// Track tabs that we have already redirected for the current navigation so the
// webNavigation and webRequest listeners don't double-redirect the same URL.
// MV3 service workers are killed within seconds of idle, which silently wipes
// in-memory state and its cleanup timers. The dedupe state therefore lives in
// chrome.storage.session (persists across SW restarts, cleared when the
// browser closes), mirrored into a synchronous in-memory Map as the fast
// path. Entries expire lazily by timestamp — no setTimeout to lose.
const REDIRECT_TTL_MS = 10000; // forget the entry after 10s as a safety net
// Escape-hatch (native viewer) marks slide forward on every navigation
// event so slow SSO chains survive, but they must not mute interception
// forever just because the tab keeps loading pages — this caps their
// total lifetime from birth.
const BYPASS_HARD_CAP_MS = 120000;
const redirectedTabs = new Map(); // tabId -> { url, ts, born?, bypass? }

const sessionStore = (chrome.storage && chrome.storage.session) || null;

// Warm the in-memory copy whenever the SW (re)starts, dropping expired entries.
const redirectedTabsLoaded = (async () => {
  if (!sessionStore) return;
  try {
    const data = await sessionStore.get('redirectedTabs');
    const stored = data && data.redirectedTabs;
    if (!stored) return;
    const now = Date.now();
    for (const key of Object.keys(stored)) {
      const entry = stored[key];
      if (!entry || typeof entry.url !== 'string') continue;
      // Bypasses live from birth to the hard cap (sliding renewal keeps
      // their ts fresh, so ts alone must not expire them mid-chain);
      // dedupe marks keep the plain TTL.
      const maxAge = entry.bypass ? BYPASS_HARD_CAP_MS : REDIRECT_TTL_MS;
      if (now - (typeof entry.born === 'number' ? entry.born : entry.ts) < maxAge) {
        redirectedTabs.set(Number(key), {
          url: entry.url,
          ts: entry.ts,
          born: typeof entry.born === 'number' ? entry.born : undefined,
          bypass: Boolean(entry.bypass),
          // Marks persisted before navHash existed load without it and
          // simply take the lenient comparison path in isAlreadyRedirected.
          navHash: typeof entry.navHash === 'string' ? entry.navHash : undefined
        });
      }
    }
  } catch (e) {}
})();

function persistRedirectedTabs() {
  if (!sessionStore) return;
  const obj = {};
  for (const [tabId, entry] of redirectedTabs) {
    obj[String(tabId)] = entry;
  }
  try {
    const p = sessionStore.set({ redirectedTabs: obj });
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}

// URL fragment (#…) without a URL round-trip: keep the raw string so the
// key stays byte-identical to what the listeners saw. An encoded %23 in
// the path/query is not a fragment and is correctly left alone.
function urlWithoutFragment(url) {
  const i = url.indexOf('#');
  return i === -1 ? url : url.slice(0, i);
}

// Per-tab memory of the latest main-frame navigation's fragment. Two
// consumers: (1) deep-link recovery for the Content-Type interception
// path — webRequest URLs never carry the fragment (the network stack
// strips it before the request), so a #page=N on a URL that only reveals
// its PDF nature through response headers would be lost, while
// webNavigation URLs do carry it and onBeforeNavigate fires for every
// main-frame navigation; (2) navigation
// identity for the redirect dedupe — markRedirected snapshots the
// recorded hash so isAlreadyRedirected can tell a second listener's view
// of one navigation apart from a new navigation to the same document.
const NAV_FRAGMENT_TTL_MS = 30000;
const navFragments = new Map(); // tabId -> { urlNoHash, hash, ts }

function rememberNavFragment(tabId, url) {
  const now = Date.now();
  // Sweep expired entries while writing, like markRedirected does, so the
  // Map cannot grow with dead tabs between navigations.
  for (const [id, e] of navFragments) {
    if (!e || now - e.ts >= NAV_FRAGMENT_TTL_MS) navFragments.delete(id);
  }
  const hashIdx = url.indexOf('#');
  navFragments.set(tabId, {
    urlNoHash: urlWithoutFragment(url),
    hash: hashIdx === -1 ? '' : url.slice(hashIdx),
    ts: now
  });
}

// Fragment to re-attach for a redirect of `url` in `tabId`: '' when none
// is known. The fragment-less URL must match the remembered navigation,
// so an entry left over from an older navigation can never graft its hash
// onto an unrelated redirect; TTL guards the matching-URL-slow-server case.
function recallNavFragment(tabId, url) {
  const e = navFragments.get(tabId);
  if (!e) return '';
  if (Date.now() - e.ts >= NAV_FRAGMENT_TTL_MS) {
    navFragments.delete(tabId);
    return '';
  }
  return e.urlNoHash === urlWithoutFragment(url) ? e.hash : '';
}

function isAlreadyRedirected(tabId, url) {
  const entry = redirectedTabs.get(tabId);
  if (!entry) return false;
  const now = Date.now();
  // Bypass marks are tab-scoped, not URL-scoped: after the user escapes to
  // Chrome's native viewer, intermediate hops of a redirect chain (e.g.
  // http -> https) carry different URLs and must not be re-intercepted.
  if (entry.bypass) {
    // Hard lifetime cap from birth: sliding renewal below keeps slow SSO
    // chains alive across their hops, but ordinary browsing in that tab
    // must never mute interception indefinitely.
    const born = typeof entry.born === 'number' ? entry.born : entry.ts;
    if (now - born >= BYPASS_HARD_CAP_MS) {
      redirectedTabs.delete(tabId);
      persistRedirectedTabs();
      return false;
    }
    // Sliding window: every honored navigation event keeps the bypass
    // alive for another TTL, so multi-hop navigations aren't re-caught
    // mid-flight by a fixed clock.
    entry.ts = now;
    persistRedirectedTabs();
    return true;
  }
  if (now - entry.ts >= REDIRECT_TTL_MS) {
    redirectedTabs.delete(tabId); // lazy expiry replaces the lost timer
    return false;
  }
  // Compare modulo the fragment: webNavigation reports URLs with their
  // #hash, webRequest without it, so an exact match would let the second
  // listener re-redirect (and reload the viewer) for exactly the
  // fragment-bearing deep links this feature exists to honor.
  if (urlWithoutFragment(entry.url) !== urlWithoutFragment(url)) return false;
  // Same document — but the same NAVIGATION? The mark remembers the
  // fragment of the navigation that created it (navHash, captured from
  // the navFragments record), and the tab's current navigation fragment
  // lives in that record now. When they differ, doc.pdf#page=2 followed
  // within the TTL by doc.pdf#page=40 (or a bare doc.pdf, or the same
  // address after a detour through another page) is a new navigation and
  // must be redirected, not suppressed into Chrome's native handling.
  // Without navigation memory (freshly restarted SW) or on legacy marks
  // predating navHash, fall back to the lenient same-document match.
  const navRec = navFragments.get(tabId);
  if (!navRec || entry.navHash === undefined) return true;
  return entry.navHash === navRec.hash;
}

function markRedirected(tabId, originalUrl, isBypass) {
  const now = Date.now();
  // Sweep expired entries while we're here so neither the Map nor
  // storage.session accumulates dead tabs between navigations. Bypasses
  // expire against their birth-based hard cap, dedupe marks against ts.
  for (const [id, e] of redirectedTabs) {
    if (!e) continue;
    const maxAge = e.bypass ? BYPASS_HARD_CAP_MS : REDIRECT_TTL_MS;
    const originTs = typeof e.born === 'number' ? e.born : e.ts;
    if (now - originTs >= maxAge) redirectedTabs.delete(id);
  }
  // navHash pins the mark to one navigation — the fragment of whatever
  // the tab is currently loading (recorded by rememberNavFragment before
  // either listener can mark, so webNavigation- and webRequest-sourced
  // marks agree). isAlreadyRedirected compares it against the tab's
  // current fragment to tell a second view of the same navigation apart
  // from a new navigation to the same document. Bypass marks never reach
  // that comparison, so they skip the field.
  const navRec = navFragments.get(tabId);
  redirectedTabs.set(tabId, isBypass
    ? { url: originalUrl, ts: now, born: now, bypass: true }
    : { url: originalUrl, ts: now, navHash: navRec ? navRec.hash : undefined });
  persistRedirectedTabs();
}

// Tabs opened for a PDF: a Drive download, a link opened in a new tab, a
// local file double-clicked in Explorer. When that PDF is already open in a
// viewer tab, such a tab is closed in favor of the open one instead of
// stacking another identical copy (see switchToOpenViewer). A tab counts
// as opened for the PDF until it commits a real page; about:blank and the
// new-tab page don't count, so a PDF link clicked on a page the user was
// reading keeps its tab and back history. Memory only: the onCreated event
// keeps the worker alive through the navigation that follows it, and a
// worker restarted in between just converts the tab as before.
const FRESH_TAB_WINDOW_MS = 30000;
const BLANK_TAB_URL = /^(about:blank|(chrome|brave|edge):\/\/(newtab|new-tab-page)\b|chrome-search:)/i;
const freshTabs = new Map(); // tabId -> { ts, windowId, incognito }

chrome.tabs.onCreated.addListener((tab) => {
  const now = Date.now();
  for (const [id, e] of freshTabs) {
    if (now - e.ts >= FRESH_TAB_WINDOW_MS) freshTabs.delete(id);
  }
  freshTabs.set(tab.id, { ts: now, windowId: tab.windowId, incognito: Boolean(tab.incognito) });
});

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId === 0 && !BLANK_TAB_URL.test(details.url)) freshTabs.delete(details.tabId);
});

function freshTabEntry(tabId) {
  const entry = freshTabs.get(tabId);
  return entry && Date.now() - entry.ts < FRESH_TAB_WINDOW_MS ? entry : null;
}

// Closed tabs release their entries immediately instead of lingering to TTL.
chrome.tabs.onRemoved.addListener((tabId) => {
  navFragments.delete(tabId);
  freshTabs.delete(tabId);
  if (redirectedTabs.delete(tabId)) {
    persistRedirectedTabs();
  }
});

// User-facing kill switch for the PDF interception. Default-on preserves the
// behavior from before the setting existed. Kept in memory for the decision
// in redirectToPdfViewer below; warmed at SW startup exactly like
// redirectedTabsLoaded, because a cold-started MV3 worker would otherwise
// read stale storage mid-navigation.
let pdfViewerEnabled = true;
const pdfViewerEnabledLoaded = (async () => {
  try {
    const data = await chrome.storage.sync.get({ pdfViewerEnabled: true });
    pdfViewerEnabled = data.pdfViewerEnabled !== false;
  } catch (e) {}
})();

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes.pdfViewerEnabled) {
    pdfViewerEnabled = changes.pdfViewerEnabled.newValue !== false;
  }
});

// "Open in Chrome's built-in viewer" from the custom viewer's error screen.
// Messages from the extension's own pages do not reliably carry sender.tab
// (it is only documented for connections opened from a tab), so the viewer
// names its tab itself via chrome.tabs.getCurrent and passes the id in the
// message. The dedupe map doubles as the bypass: a fresh bypass entry for
// this tab makes isAlreadyRedirected() true, so the tabs.update below lands
// in the native viewer instead of being scooped straight back into ours.
// The usual TTL/lazy sweep cleans the entry up afterwards.
async function handleOpenNativeViewer(request, sender, sendResponse) {
  const tabId = (sender.tab && sender.tab.id) ||
    (typeof request.tabId === 'number' ? request.tabId : null);
  if (!tabId || typeof request.url !== 'string' || !request.url) {
    sendResponse({ ok: false });
    return;
  }
  try {
    await redirectedTabsLoaded;
    markRedirected(tabId, request.url, true);
    chrome.tabs.update(tabId, { url: request.url }, () => {
      const err = chrome.runtime.lastError;
      if (err) {
        // Native handover never started; drop the bypass so interception
        // resumes immediately instead of staying muted for the TTL.
        // Guarded: only remove our own fresh bypass.
        const entry = redirectedTabs.get(tabId);
        if (entry && entry.bypass && entry.url === request.url) {
          redirectedTabs.delete(tabId);
          persistRedirectedTabs();
        }
      }
      sendResponse({ ok: !err });
    });
  } catch (e) {
    sendResponse({ ok: false });
  }
}

// Common helper that performs the actual redirect once. It awaits the
// session warm-up so a freshly restarted cold SW still sees marks made by its
// predecessor; the check-then-mark sequence after the await is synchronous,
// so near-simultaneous events cannot interleave between check and mark.
//
// Why observe-and-tabs.update instead of a blocking webRequest redirect:
// MV3 removes blocking webRequest from non-policy-installed extensions, so
// onHeadersReceived cannot return {redirectUrl} or {cancel:true} here —
// adding "blocking" would silently kill interception in production builds
// while appearing to work under enterprise/unpacked testing. The cost is
// inherent to the platform: for content-type-detected PDFs served at
// extension-less URLs, Chrome briefly engages its own handling before
// tabs.update takes over (flicker; attachment-disposition responses can
// still complete as downloads). declarativeNetRequest can't substitute —
// its rules can't match response Content-Type for redirects and its
// substitution can't safely encode ?file= query values. The .pdf-extension
// path uses webRequest.onBeforeRequest to take over GET requests before
// the response. The Promise.all
// below just keeps the takeover window as short as the platform allows.

// The takeover target for an intercepted PDF. ?file= carries the document
// address WITHOUT its #fragment: fragments are view state, and encoding
// one into the query (as %23page%3D2) put the same deep link in two places
// at once — once buried in fileUrl (error screens, native-viewer
// handovers) and once on the viewer's own URL — and only on the
// webNavigation path, whose URLs still carry the hash. The fragment rides
// the viewer's hash alone, which is where the viewer reads it back.
function buildViewerUrl(originalUrl, fragment) {
  const hashIdx = originalUrl.indexOf('#');
  const documentUrl = hashIdx === -1 ? originalUrl : originalUrl.slice(0, hashIdx);
  const viewerUrl = chrome.runtime.getURL('pdf/web/custom-viewer.html?file=' + encodeURIComponent(documentUrl));
  return fragment ? viewerUrl + fragment : viewerUrl;
}

// The viewer tab already showing this document, or null. Prefers the new
// tab's window, then the most recently used. Tabs of the other browsing
// mode never match: an incognito PDF must not surface a normal window, nor
// the reverse.
async function findOpenViewerTab(excludeTabId, originalUrl, fresh) {
  const documentUrl = urlWithoutFragment(originalUrl);
  let tabs;
  try {
    tabs = await chrome.tabs.query({ url: chrome.runtime.getURL('pdf/web/custom-viewer.html') + '*' });
  } catch (e) {
    return null;
  }
  const matches = (tabs || []).filter((t) => {
    if (t.id === excludeTabId || Boolean(t.incognito) !== fresh.incognito || typeof t.url !== 'string') return false;
    try {
      const file = new URL(t.url).searchParams.get('file');
      return file !== null && urlWithoutFragment(file) === documentUrl;
    } catch (e) {
      return false;
    }
  });
  matches.sort((a, b) => ((b.windowId === fresh.windowId) - (a.windowId === fresh.windowId)) ||
    ((b.lastAccessed || 0) - (a.lastAccessed || 0)));
  return matches[0] || null;
}

// Brings an already-open viewer of this PDF to the front and closes the tab
// just opened for it. A deep link (#page=N) reaches the open viewer as a
// hash change, which it follows without reloading. Resolves false, leaving
// the new tab to convert as usual, when there is no such viewer or it could
// not be shown.
async function switchToOpenViewer(tabId, fresh, originalUrl, viewerUrl, hasFragment) {
  const existing = await findOpenViewerTab(tabId, originalUrl, fresh);
  if (!existing) return false;
  const props = hasFragment ? { active: true, url: viewerUrl } : { active: true };
  const shown = await new Promise((resolve) => {
    chrome.tabs.update(existing.id, props, () => {
      const err = chrome.runtime.lastError;
      resolve(!err);
    });
  });
  if (!shown) return false;
  chrome.windows.update(existing.windowId, { focused: true }, () => {
    void chrome.runtime.lastError;
  });
  chrome.tabs.remove(tabId, () => {
    void chrome.runtime.lastError;
  });
  return true;
}

async function redirectToPdfViewer(tabId, originalUrl) {
  // Read before the first await: the native PDF handling racing this
  // takeover can commit in the tab meanwhile and end its freshness.
  const fresh = freshTabEntry(tabId);
  await Promise.all([redirectedTabsLoaded, pdfViewerEnabledLoaded]);
  if (!pdfViewerEnabled) return;
  if (isAlreadyRedirected(tabId, originalUrl)) return; // dedupe across listeners
  markRedirected(tabId, originalUrl);
  // Deep links (#page=N, named destinations): re-attach the original URL's
  // fragment to the viewer's own URL, where the viewer reads it back after
  // the document loads. URLs arriving from the header listener carry no
  // fragment (the network stack strips it), so recover it from the
  // onBeforeNavigate memory for this tab when the URLs agree.
  const hashIdx = originalUrl.indexOf('#');
  const fragment = hashIdx !== -1
    ? originalUrl.slice(hashIdx)
    : recallNavFragment(tabId, originalUrl);
  const viewerUrl = buildViewerUrl(originalUrl, fragment);
  if (fresh && await switchToOpenViewer(tabId, fresh, originalUrl, viewerUrl, Boolean(fragment))) return;
  chrome.tabs.update(tabId, { url: viewerUrl }, () => {
    const err = chrome.runtime.lastError;
    if (err) {
      // The takeover never happened (tab closed/discarded mid-race). Drop
      // the mark so retrying the link isn't suppressed for the rest of the
      // TTL. The guard keeps us from clobbering a newer entry raced in by
      // another flow (e.g., a native-viewer bypass set meanwhile).
      const entry = redirectedTabs.get(tabId);
      if (entry && !entry.bypass && entry.url === originalUrl) {
        redirectedTabs.delete(tabId);
        persistRedirectedTabs();
      }
    }
  });
}

function isPdfNavigationUrl(url) {
  try {
    const urlObj = new URL(url);
    const pathLower = urlObj.pathname.toLowerCase();
    const isPdfExt = pathLower.endsWith('.pdf');
    // Match arxiv.org and its subdomains (e.g. www.arxiv.org, export.arxiv.org).
    // Case-insensitive like isPdfExt above. Accepts the bare "/pdf" form
    // (no trailing slash, optionally followed by a query string — the
    // pathname ignores those) alongside every "/pdf/<id>" shape.
    const isArxivPdf = (urlObj.hostname === 'arxiv.org' || urlObj.hostname.endsWith('.arxiv.org')) &&
                       (pathLower === '/pdf' || pathLower.startsWith('/pdf/'));

    return isPdfExt || isArxivPdf;
  } catch (e) {}
  return false;
}

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return;
  const url = details.url;
  if (url.includes(chrome.runtime.id) && url.includes('/pdf/web/custom-viewer.html')) return;
  // webRequest URLs omit fragments, so retain the navigation's deep link
  // for both request-based interception paths.
  rememberNavFragment(details.tabId, url);
  // This event has no HTTP method. Taking over a network URL here can
  // discard a POST response and reload it through GET (often an HTTP 405).
  // Local files have no request body and still use this path.
  if (url.startsWith('file:') && isPdfNavigationUrl(url)) {
    redirectToPdfViewer(details.tabId, url);
  }
});

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    // The custom viewer loads ?file= with GET; only take over requests
    // that can use that method. POST reports stay in native PDF handling.
    if (details.type !== 'main_frame' || details.method !== 'GET') return;
    if (isPdfNavigationUrl(details.url)) {
      redirectToPdfViewer(details.tabId, details.url);
    }
  },
  { urls: ['http://*/*', 'https://*/*'], types: ['main_frame'] }
);

// --- NEW: Intercept any URL that returns a PDF Content-Type ---
// Legacy servers and CMS download endpoints often serve genuine PDFs with
// a generic binary content type; those used to skip interception entirely
// and land in the Downloads folder instead of this viewer. A bare
// octet-stream alone proves nothing — it is exactly what every exe/zip/
// docx download uses — so such responses are claimed only when an
// unambiguous .pdf name signal corroborates them:
//   * the URL path ends in .pdf, or a query parameter value does
//   * the Content-Disposition filename ends in .pdf (RFC 5987
//     filename*= handled; quoted and bare forms both parsed)
// Anything without one of those signals keeps native handling, so real
// software/document downloads are never yanked into a "not a valid PDF"
// error page.
function headersSuggestPdf(url, responseHeaders) {
  try {
    const u = new URL(url);
    if (/\.pdf$/i.test(u.pathname)) return true;
    for (const value of u.searchParams.values()) {
      if (/\.pdf$/i.test(value)) return true;
    }
    const cdHeader = responseHeaders.find(h => h.name.toLowerCase() === 'content-disposition');
    if (cdHeader) {
      const m = /filename\*?\s*=\s*(?:"([^"]*)"|([^;\s]+))/i.exec(cdHeader.value);
      const name = m ? (m[1] !== undefined ? m[1] : m[2]).replace(/^UTF-8''/i, '').trim() : '';
      if (/\.pdf$/i.test(name)) return true;
    }
  } catch (e) {}
  return false;
}

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    // ONLY intercept main frame navigations. Ignore xmlhttprequest/fetch from pdf.js
    if (details.type !== 'main_frame' || details.method !== 'GET') return;

    const url = details.url;
    if (url.includes(chrome.runtime.id) && url.includes('/pdf/web/custom-viewer.html')) return;
    if (isAlreadyRedirected(details.tabId, url)) return; // dedupe with webNavigation listener

    const contentTypeHeader = details.responseHeaders.find(h => h.name.toLowerCase() === 'content-type');
    const contentType = contentTypeHeader ? contentTypeHeader.value.toLowerCase() : '';
    if (contentType.includes('application/pdf')) {
      redirectToPdfViewer(details.tabId, url);
      return;
    }
    // Generic-binary PDFs (see headersSuggestPdf): intercepted only with a
    // corroborating .pdf name signal; everything else keeps native handling.
    if (contentType.includes('octet-stream') && headersSuggestPdf(url, details.responseHeaders)) {
      redirectToPdfViewer(details.tabId, url);
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

// --- Diagnostic Test Connection Handler ---
async function handleTestConnection(request, sendResponse) {
  try {
    const data = await getSecretStorageConfig(['models', 'defaultModelId', 'tavilyApiKey']);

    const { models = [], defaultModelId, tavilyApiKey } = data;
    let modelToTest = null;

    if (request.modelConfig) {
      // Direct config passed from model form (testing before saving)
      modelToTest = request.modelConfig;
    } else if (request.modelId) {
      modelToTest = models.find(m => m.id === request.modelId);
    } else if (defaultModelId) {
      modelToTest = models.find(m => m.id === defaultModelId);
    } else if (models.length > 0) {
      modelToTest = models[0];
    }

    const steps = [];

    const failEarly = (configMsg, summaryMsg) => {
      steps.push({
        id: "config",
        status: "fail",
        title: "1. Storage & Configuration Check",
        message: configMsg
      });
      steps.push({
        id: "reachability",
        status: "pending",
        title: "2. Endpoint Reachability Check",
        message: "Skipped (configuration check failed)."
      });
      steps.push({
        id: "auth",
        status: "pending",
        title: "3. Authentication & Model Response Check",
        message: "Skipped."
      });
      steps.push({
        id: "search",
        status: "pending",
        title: "4. Web Search Integration Check",
        message: "Skipped."
      });
      sendResponse({
        success: false,
        steps: steps,
        summary: summaryMsg || `Setup test failed: ${configMsg}`
      });
    };

    // Step 1: Storage & Configuration Check
    if (!modelToTest) {
      failEarly(
        "No AI model is configured or selected.",
        "Setup test failed: No AI model configured."
      );
      return;
    }

    const { endpointUrl, modelName, apiKey, name: configName, enableSearchGrounding } = modelToTest;

    if (!endpointUrl || typeof endpointUrl !== 'string' || !endpointUrl.trim()) {
      failEarly(
        "Endpoint URL is missing. Please provide a valid API endpoint.",
        "Setup test failed: Endpoint URL is missing."
      );
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(endpointUrl.trim());
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error("Invalid protocol");
      }
    } catch (e) {
      failEarly(
        `Endpoint URL is malformed: "${endpointUrl}". Must start with http:// or https://.`,
        "Setup test failed: Endpoint URL is malformed."
      );
      return;
    }

    if (!modelName || typeof modelName !== 'string' || !modelName.trim()) {
      failEarly(
        "Model Name is missing. Please enter the model ID (e.g. gemini-2.5-flash, llama3, gpt-4o-mini).",
        "Setup test failed: Model Name is missing."
      );
      return;
    }

    const isLocal = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';
    let configDetail = `Config: "${configName || modelName}" | Host: ${parsedUrl.hostname} | Model: ${modelName.trim()}`;
    if (!apiKey && !isLocal) {
      configDetail += " (Notice: No API key set — make sure this provider allows unauthenticated requests)";
    }
    steps.push({
      id: "config",
      status: "pass",
      title: "1. Storage & Configuration Check",
      message: configDetail
    });

    // Step 2 & 3: Reachability & Auth/Model Verification
    const headers = {
      'Content-Type': 'application/json'
    };
    if (apiKey && apiKey.trim()) {
      headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    const testPayload = {
      model: modelName.trim(),
      messages: [{ role: "user", content: "Hi" }],
      max_tokens: 5,
      stream: false
    };

    const startTime = Date.now();
    let response;
    try {
      response = await fetchWithTimeout(endpointUrl.trim(), {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(testPayload)
      }, 15000);
    } catch (networkError) {
      const isTimeout = networkError.message && networkError.message.includes("timed out");
      let reachabilityMsg = "";
      if (isTimeout) {
        reachabilityMsg = `Connection timed out after 15s when trying to reach ${parsedUrl.hostname}. Check if the server is responding.`;
      } else if (isLocal) {
        reachabilityMsg = `Could not connect to local server at ${parsedUrl.origin}. Is Ollama or your local LLM running? If using Ollama, make sure CORS is enabled (e.g., OLLAMA_ORIGINS="*").`;
      } else {
        reachabilityMsg = `Network connection failed when reaching ${parsedUrl.hostname}: ${networkError.message}. Check your internet connection or URL spelling.`;
      }

      steps.push({
        id: "reachability",
        status: "fail",
        title: "2. Endpoint Reachability Check",
        message: reachabilityMsg
      });
      steps.push({
        id: "auth",
        status: "pending",
        title: "3. Authentication & Model Response Check",
        message: "Skipped due to reachability failure."
      });
      steps.push({
        id: "search",
        status: "pending",
        title: "4. Web Search Integration Check",
        message: "Skipped."
      });

      sendResponse({
        success: false,
        steps: steps,
        summary: `Setup test failed: ${reachabilityMsg}`
      });
      return;
    }

    const latencyMs = Date.now() - startTime;

    // Passed reachability!
    steps.push({
      id: "reachability",
      status: "pass",
      title: "2. Endpoint Reachability Check",
      message: `Successfully reached ${parsedUrl.hostname} (${latencyMs}ms roundtrip).`
    });

    // Step 3: Check response status & body
    if (response.ok) {
      let responseBody = null;
      try {
        responseBody = await response.json();
      } catch (e) {
        // Non-JSON response
      }

      // Diagnostic calls are tiny but billed — count them so the dashboard
      // reflects true provider usage (Issue #28).
      await recordAiUsage([{
        modelKey: modelToTest.id || ('unsaved:' + (configName || modelName.trim())),
        modelName: configName || modelName.trim(),
        host: parsedUrl.hostname,
        promptName: 'Connection Test',
        kind: 'test',
        usage: responseBody && responseBody.usage
      }]);

      steps.push({
        id: "auth",
        status: "pass",
        title: "3. Authentication & Model Response Check",
        message: `API Key & Model Verified! Model "${modelName}" responded successfully in ${latencyMs}ms.`
      });
    } else {
      let errorDetail = "";
      try {
        const errorJson = await response.json();
        errorDetail = (typeof errorJson.error === 'string' ? errorJson.error : errorJson.error?.message) || errorJson.message || errorJson.detail || JSON.stringify(errorJson);
      } catch (e) {
        try {
          errorDetail = await response.text();
        } catch (e2) {
          errorDetail = response.statusText || `HTTP ${response.status}`;
        }
      }

      let authMsg = "";
      if (response.status === 401 || response.status === 403) {
        if (!apiKey || !apiKey.trim()) {
          authMsg = `Authentication Failed (HTTP ${response.status}): This online provider requires an API key. Please enter your API key in the API Key field. (Provider response: ${errorDetail})`;
        } else {
          authMsg = `Authentication Failed (HTTP ${response.status}): Your API key is invalid, expired, or missing permissions for this model. (Provider response: ${errorDetail})`;
        }
      } else if (response.status === 404) {
        authMsg = `Model or Endpoint Not Found (HTTP 404): The endpoint URL path or the model name "${modelName}" is not recognized by the provider. (Provider response: ${errorDetail})`;
      } else if (response.status === 429) {
        authMsg = `Rate Limit or Quota Exceeded (HTTP 429): You have run out of API credits or exceeded the request rate limit. (Provider response: ${errorDetail})`;
      } else if (response.status === 400 || response.status === 422) {
        authMsg = `Bad Request (HTTP ${response.status}): Provider rejected the test request. Model name "${modelName}" may be invalid or deprecated. (Provider response: ${errorDetail})`;
      } else {
        authMsg = `Provider returned HTTP error ${response.status}: ${errorDetail}`;
      }

      steps.push({
        id: "auth",
        status: "fail",
        title: "3. Authentication & Model Response Check",
        message: authMsg
      });

      steps.push({
        id: "search",
        status: "pending",
        title: "4. Web Search Integration Check",
        message: "Skipped due to authentication failure."
      });

      sendResponse({
        success: false,
        steps: steps,
        summary: `Setup test failed: ${authMsg}`
      });
      return;
    }

    // Step 4: Web Search Check
    if (enableSearchGrounding) {
      if (!tavilyApiKey || !tavilyApiKey.trim()) {
        steps.push({
          id: "search",
          status: "warn",
          title: "4. Web Search Integration Check",
          message: "Web search is enabled for this model, but no Tavily API Key is configured in settings. Web grounding will not work until you add a Tavily key in Search API Settings."
        });
      } else {
        try {
          const tavilyRes = await fetchWithTimeout("https://api.tavily.com/search", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ api_key: tavilyApiKey.trim(), query: "test", max_results: 1 })
          }, 10000);

          if (tavilyRes.ok) {
            steps.push({
              id: "search",
              status: "pass",
              title: "4. Web Search Integration Check",
              message: "Tavily Web Search API is verified and operational."
            });
          } else {
            steps.push({
              id: "search",
              status: "fail",
              title: "4. Web Search Integration Check",
              message: `Tavily Search check failed with HTTP ${tavilyRes.status}. Please check your Tavily API Key in Search API Settings.`
            });
          }
        } catch (tavilyErr) {
          steps.push({
            id: "search",
            status: "fail",
            title: "4. Web Search Integration Check",
            message: `Could not reach Tavily Search API: ${tavilyErr.message}`
          });
        }
      }
    } else {
      steps.push({
        id: "search",
        status: "skipped",
        title: "4. Web Search Integration Check",
        message: "Web search is disabled for this model (Optional)."
      });
    }

    const hasFailure = steps.some(s => s.status === "fail");
    const hasWarning = steps.some(s => s.status === "warn");

    let summaryText = "All checks passed! Infopedia is configured properly and ready to use.";
    if (hasWarning) {
      summaryText = "Core AI setup passed! Notice: Web search has a warning (check Tavily settings).";
    }

    sendResponse({
      success: !hasFailure,
      steps: steps,
      summary: summaryText
    });

  } catch (unexpectedError) {
    sendResponse({
      success: false,
      steps: [
        {
          id: "general",
          status: "fail",
          title: "Diagnostic Execution Error",
          message: unexpectedError.message || String(unexpectedError)
        }
      ],
      summary: `Diagnostic test failed: ${unexpectedError.message}`
    });
  }
}

