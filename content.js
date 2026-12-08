// --- Global State for Stacked Popups ---
let activePopups = []; // Array of { container, popup, isInteracting, isClickInside }
let baseZIndex = 2100000000;

// Build marker: the DevTools console of any page shows which content.js
// build the tab is running — tabs opened before an extension reload keep the
// previous script until the page is refreshed.
console.log('[AI Popup] content script build 2026-12-08.1');

// --- Theme Cache & Management ---
let currentUiTheme = 'dark';
let selectionPopupPrompts = [];
let selectionPromptsVersion = 0;
let currentAskAiButtonIcon = 'text';

const initialSelectionPromptsVersion = selectionPromptsVersion;
chrome.storage.sync.get({ uiTheme: 'dark', customPrompts: [], askAiButtonIcon: 'text' }, (data) => {
  if (data && data.uiTheme) {
    currentUiTheme = data.uiTheme;
    updateActivePopupsTheme();
  }
  if (data && data.askAiButtonIcon) {
    currentAskAiButtonIcon = data.askAiButtonIcon;
  }
  // A newer storage event wins over an in-flight initial read.
  if (selectionPromptsVersion === initialSelectionPromptsVersion) {
    selectionPopupPrompts = getSelectionPopupPrompts(data && data.customPrompts);
    activePopups.forEach(refreshSelectionPromptButtons);
  }
});

// The size the user dragged the popup to (resize grip); null = default size.
// New popups open at it; it lives in local storage, shared by all tabs.
let savedPopupSize = null;
chrome.storage.local.get({ popupSize: null }, (data) => {
  if (chrome.runtime.lastError) return;
  savedPopupSize = sanitizePopupSize(data && data.popupSize);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.history || changes.wordLists)) {
    activePopups.forEach(refreshSavedHistory);
  }
  if (area === 'local' && changes.popupSize) {
    savedPopupSize = sanitizePopupSize(changes.popupSize.newValue);
  }
  if (area === 'sync' && changes.uiTheme) {
    currentUiTheme = changes.uiTheme.newValue || 'dark';
    updateActivePopupsTheme();
  }
  if (area === 'sync' && changes.askAiButtonIcon) {
    currentAskAiButtonIcon = changes.askAiButtonIcon.newValue || 'text';
    activePopups.forEach(instance => {
      const openBtn = instance.popup?.querySelector('#ai-open-button-popup');
      if (openBtn) applyAskAiButtonContent(openBtn, currentAskAiButtonIcon);
      positionSelectionButtonGroup(instance);
    });
  }
  if (area === 'sync' && changes.customPrompts) {
    selectionPromptsVersion++;
    selectionPopupPrompts = getSelectionPopupPrompts(changes.customPrompts.newValue);
    activePopups.forEach(refreshSelectionPromptButtons);
  }
});

function applyThemeToPopupContainer(container, theme) {
  if (!container) return;
  if (theme === 'auto') {
    container.removeAttribute('data-theme');
  } else {
    container.setAttribute('data-theme', theme || 'dark');
  }
}

function updateActivePopupsTheme() {
  activePopups.forEach((instance) => {
    if (instance && instance.container) {
      applyThemeToPopupContainer(instance.container, currentUiTheme);
    }
  });
}

// --- Styles ---
const googleSansUrl = chrome.runtime.getURL('fonts/GoogleSans-VariableFont_GRAD,opsz,wght.ttf');
const googleSansItalicUrl = chrome.runtime.getURL('fonts/GoogleSans-Italic-VariableFont_GRAD,opsz,wght.ttf');

function ensurePopupFontsInjected() {
  if (document.getElementById('ai-popup-font-face')) return;
  try {
    const style = document.createElement('style');
    style.id = 'ai-popup-font-face';
    style.textContent = `
      @font-face {
        font-family: 'Google Sans';
        src: url('${googleSansUrl}') format('truetype');
        font-weight: 100 900;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'Google Sans';
        src: url('${googleSansItalicUrl}') format('truetype');
        font-weight: 100 900;
        font-style: italic;
        font-display: swap;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  } catch (e) {}

  if (typeof FontFace !== 'undefined' && document.fonts) {
    try {
      const fNormal = new FontFace('Google Sans', `url('${googleSansUrl}')`, { weight: '100 900', style: 'normal' });
      const fItalic = new FontFace('Google Sans', `url('${googleSansItalicUrl}')`, { weight: '100 900', style: 'italic' });
      fNormal.load().then((f) => document.fonts.add(f)).catch(() => {});
      fItalic.load().then((f) => document.fonts.add(f)).catch(() => {});
    } catch (_) {}
  }
}

// Preload fonts into the document
ensurePopupFontsInjected();

const popupStyles = `
  @font-face {
    font-family: 'Google Sans';
    src: url('${googleSansUrl}') format('truetype');
    font-weight: 100 900;
    font-style: normal;
    font-display: swap;
  }

  @font-face {
    font-family: 'Google Sans';
    src: url('${googleSansItalicUrl}') format('truetype');
    font-weight: 100 900;
    font-style: italic;
    font-display: swap;
  }

  :host {
    --popup-font-family: 'Google Sans', 'Google Sans Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-family: var(--popup-font-family);
    --popup-bg: linear-gradient(145deg, #252a35 0%, #171b24 100%);
    --popup-text: #eef3f8;
    --popup-text-muted: #a8b8cc;
    --popup-text-header: #f8fafc;
    --popup-border: rgba(255, 255, 255, 0.1);
    --popup-card-bg: #111c2c;
    --popup-field-bg: #101827;
    --popup-field-border: #475569;
    --popup-field-text: #eeeeee;
    --popup-accent-rgb: 45, 212, 191; /* #2dd4bf mint */
    --popup-accent-btn-bg: #5eead4;
    --popup-accent-btn-hover: #99f6e4;
    --popup-accent-btn-text: #072b2b;
    --popup-accent-btn-border: #99f6e4;
    --popup-btn-icon-color: #b9f6ed;
    --popup-btn-icon-hover: #e6fffb;
    --popup-toast-bg: #0b1220;
    /* The toast is dark in every theme, so its text has its own light
       colour: --popup-text turns dark in the light theme. */
    --popup-toast-text: #f1f5f9;
    --popup-shadow-1: rgba(0, 0, 0, 0.42);
    --popup-shadow-2: rgba(0, 0, 0, 0.28);
    --popup-dropdown-bg: #0f172a;
    --popup-dropdown-hover: #334155;
    --popup-dropdown-border: #475569;
    --popup-focus-ring-rgb: 45, 212, 191;
    --popup-context-label: #a8b8cc; /* muted: blue is reserved for links */
    --popup-role-user: #a8b8cc;
    --popup-role-ai: #2dd4bf; /* mint accent */
    --popup-link-color: #a5d6ff;
    --popup-error-text: #f87171;
    /* Solid, not translucent white: browsers that force dark mode on web
       pages (Brave, Chrome's flag) darken light colours, which turned a
       translucent white into the background and hid the skeleton. */
    --popup-skeleton: #30353f;
    color-scheme: dark;
  }

  :host([data-theme="light"]) {
    --popup-bg: linear-gradient(145deg, #ffffff 0%, #f8fafc 100%);
    --popup-text: #0f172a;
    --popup-text-muted: #64748b;
    --popup-text-header: #0f172a;
    --popup-border: rgba(15, 23, 42, 0.1);
    --popup-card-bg: #f1f5f9;
    --popup-field-bg: #ffffff;
    --popup-field-border: #cbd5e1;
    --popup-field-text: #0f172a;
    --popup-accent-rgb: 13, 148, 136; /* #0d9488 teal */
    --popup-accent-btn-bg: #0d9488;
    --popup-accent-btn-hover: #0f766e;
    --popup-accent-btn-text: #ffffff;
    --popup-accent-btn-border: #0d9488;
    --popup-btn-icon-color: #0d9488;
    --popup-btn-icon-hover: #115e59;
    --popup-toast-bg: #0f172a;
    --popup-shadow-1: rgba(15, 23, 42, 0.12);
    --popup-shadow-2: rgba(15, 23, 42, 0.08);
    --popup-dropdown-bg: #ffffff;
    --popup-dropdown-hover: #f1f5f9;
    --popup-dropdown-border: #cbd5e1;
    --popup-focus-ring-rgb: 13, 148, 136;
    --popup-context-label: #64748b;
    --popup-role-user: #64748b;
    --popup-role-ai: #0d9488;
    --popup-link-color: #0284c7;
    --popup-error-text: #dc2626;
    --popup-skeleton: #e6eaf0;
    color-scheme: light;
  }

  @media (prefers-color-scheme: light) {
    :host:not([data-theme="dark"]) {
      --popup-bg: linear-gradient(145deg, #ffffff 0%, #f8fafc 100%);
      --popup-text: #0f172a;
      --popup-text-muted: #64748b;
      --popup-text-header: #0f172a;
      --popup-border: rgba(15, 23, 42, 0.1);
      --popup-card-bg: #f1f5f9;
      --popup-field-bg: #ffffff;
      --popup-field-border: #cbd5e1;
      --popup-field-text: #0f172a;
      --popup-accent-rgb: 13, 148, 136;
      --popup-accent-btn-bg: #0d9488;
      --popup-accent-btn-hover: #0f766e;
      --popup-accent-btn-text: #ffffff;
      --popup-accent-btn-border: #0d9488;
      --popup-btn-icon-color: #0d9488;
      --popup-btn-icon-hover: #115e59;
      --popup-toast-bg: #0f172a;
      --popup-shadow-1: rgba(15, 23, 42, 0.12);
      --popup-shadow-2: rgba(15, 23, 42, 0.08);
      --popup-dropdown-bg: #ffffff;
      --popup-dropdown-hover: #f1f5f9;
      --popup-dropdown-border: #cbd5e1;
      --popup-focus-ring-rgb: 13, 148, 136;
      --popup-context-label: #64748b;
      --popup-role-user: #64748b;
      --popup-role-ai: #0d9488;
      --popup-link-color: #0284c7;
      --popup-error-text: #dc2626;
      --popup-skeleton: #e6eaf0;
      color-scheme: light;
    }
  }

  button, input, textarea, select {
    font-family: inherit;
  }

  #ai-definition-popup {
    position: fixed; /* Use fixed positioning relative to the viewport */
    background: var(--popup-bg);
    color: var(--popup-text);
    border: 1px solid var(--popup-border);
    border-radius: 20px;
    padding: 18px 16px 16px 16px;
    font-family: var(--popup-font-family);
    font-size: 14px;
    line-height: 1.5;
    width: min(365px, calc(100vw - 24px));
    max-width: 365px;
    box-sizing: border-box;
    max-height: 85vh; /* Keep the popup within screen bounds */
    display: flex;
    flex-direction: column;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 18px 42px var(--popup-shadow-1), 0 3px 12px var(--popup-shadow-2), inset 0 1px 0 rgba(255, 255, 255, 0.09);
    pointer-events: auto; /* Re-enable pointer events for the popup itself */
    z-index: 1; /* z-index is now relative to its container */
    animation: ai-popup-enter 180ms ease-out;
  }

  /* Resize grip (bottom-left: the popup grows left and down from its
     top-right placement). Quiet until hovered. */
  .ai-popup-resize-grip {
    position: absolute;
    left: 3px;
    bottom: 3px;
    width: 14px;
    height: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--popup-text-muted);
    opacity: 0.45;
    cursor: nesw-resize;
    touch-action: none;
    border-radius: 0 0 0 12px;
    z-index: 2;
    transition: opacity 140ms ease, color 140ms ease;
  }
  .ai-popup-resize-grip:hover,
  #ai-definition-popup.is-resizing .ai-popup-resize-grip {
    opacity: 1;
    color: rgba(var(--popup-accent-rgb), 1);
  }
  #ai-definition-popup.is-resizing { user-select: none; }
  #ai-definition-popup.is-resizing .ai-compare-viewport { transition: none; }
  /* A user-sized popup: the answer body fills the room left in the content
     area (--ai-answer-max, measured in applyCompareScroll) instead of the
     default 38vh cap. The body stays the scroller, so stream re-renders
     keep the reading position. */
  #ai-definition-popup.is-resized .ai-compare-body { max-height: var(--ai-answer-max, 38vh); }
  /* The loading reserve never asks for more than that room either, or the
     card would overflow the content area and the skeleton be clipped. */
  #ai-definition-popup.is-resized .ai-compare-body.ai-compare-body-reserved {
    min-height: min(var(--ai-answer-reserve), var(--ai-answer-max, 100vh));
  }
  #ai-definition-popup.is-resized .ai-popup-skeleton {
    max-height: calc(min(var(--ai-answer-reserve), var(--ai-answer-max, 100vh)) - 40px);
  }
  /* ...which needs the content area to take the popup's spare height (it
     only shrinks in an auto-height popup), keeping the pager, toolbar,
     chips and input at the bottom. */
  #ai-definition-popup.is-resized #ai-popup-content.ai-compare-mode { flex: 1 1 auto; }

  @keyframes ai-popup-enter {
    from { opacity: 0; transform: translateY(6px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  /* --- Loading indicator (initial load, follow-ups, model reloads) --- */
  .ai-popup-loading {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--popup-text-muted);
    font-size: 13px;
    padding: 4px 0;
  }
  .ai-popup-loading-dots {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .ai-popup-loading-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: rgba(var(--popup-accent-rgb), 1);
    animation: ai-popup-dot-bounce 1.2s ease-in-out infinite;
  }
  .ai-popup-loading-dot:nth-child(2) { animation-delay: 0.15s; }
  .ai-popup-loading-dot:nth-child(3) { animation-delay: 0.3s; }
  @keyframes ai-popup-dot-bounce {
    0%, 60%, 100% { transform: translateY(0); opacity: 0.45; }
    30% { transform: translateY(-4px); opacity: 1; }
  }
  .ai-popup-loading-text {
    display: inline-block;
  }

  /* Keep the initial, single-line loader compact until the answer UI arrives.
     User-resized popups retain their chosen dimensions. */
  #ai-definition-popup:not(.is-resized):has(> #ai-popup-content > .ai-popup-loading:only-child) {
    padding-block: 8px;
    border-radius: 14px;
  }
  #ai-definition-popup:not(.is-resized):has(> #ai-popup-content > .ai-popup-loading:only-child) > #ai-popup-content > .ai-popup-loading {
    padding-block: 0;
  }

  /* Skeleton lines under the loading label: they hold the space the answer
     will fill, so the card does not jump from one line to a full answer.
     Clipped to the reserved height with a soft fade instead of a hard cut. */
  .ai-popup-skeleton {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 12px;
    max-height: calc(var(--ai-answer-reserve) - 40px);
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, #000 75%, transparent);
    mask-image: linear-gradient(to bottom, #000 75%, transparent);
    animation: ai-popup-skeleton-pulse 1.6s ease-in-out infinite;
  }
  .ai-popup-skeleton-line {
    display: block;
    height: 9px;
    border-radius: 5px;
    background: var(--popup-skeleton);
    flex-shrink: 0;
  }
  .ai-popup-skeleton-gap { height: 4px; flex-shrink: 0; }
  @keyframes ai-popup-skeleton-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.45; }
  }

  /* --- Toast (save feedback, STT/speech errors) --- */
  .ai-popup-toast {
    position: absolute;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 13px;
    background: var(--popup-toast-bg);
    border: 1px solid rgba(var(--popup-accent-rgb), 0.35);
    border-radius: 8px;
    color: var(--popup-toast-text);
    font-size: 12.5px;
    font-weight: 600;
    box-shadow: 0 6px 18px var(--popup-shadow-1);
    z-index: 3000;
    pointer-events: none;
    white-space: nowrap;
    animation: ai-popup-toast-enter 160ms ease-out;
  }
  .ai-popup-toast.toast-error { border-color: rgba(239, 68, 68, 0.5); }
  .ai-popup-toast.toast-hiding { opacity: 0; transition: opacity 200ms ease; }
  @keyframes ai-popup-toast-enter {
    from { opacity: 0; transform: translate(-50%, 6px); }
    to { opacity: 1; transform: translate(-50%, 0); }
  }

  #ai-popup-context {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
    cursor: grab;
    user-select: none; /* the header drags the popup; text stays copyable via its tooltip */
    flex-shrink: 0;
  }
  #ai-popup-context:active { cursor: grabbing; }
  /* Flex row so the word, the inline pronounce button, and the IPA badge
     (Issue #37) share the header line. The query must NOT grow (flex-grow
     0): growing would push the pronunciation controls to the far edge of
     the card for short words. It only shrinks, so the controls hug the
     word and the word still ellipsizes when space runs out. */
  .ai-popup-context-copy { min-width: 0; flex: 1 1 auto; display: flex; align-items: center; gap: 7px; }
  .ai-popup-context-label {
    display: none;
  }
  .ai-popup-context-query {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--popup-text-header);
    font-size: 19px;
    letter-spacing: -0.02em; /* tighter tracking suits the bold display size */
    font-weight: 700;
    line-height: 1.25;
  }
  .ai-popup-context-model {
    max-width: 110px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 3px 7px;
    color: rgba(var(--popup-accent-rgb), 1);
    background: rgba(var(--popup-accent-rgb), 0.12);
    border: 1px solid rgba(var(--popup-accent-rgb), 0.22);
    border-radius: 999px;
    font-size: 10px;
    font-weight: 650;
  }

  /* DIRECT PRONUNCIATION & IPA BADGE (Issue #37) */
  .ai-popup-pronounce-btn {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--popup-text-muted);
    background: transparent;
    border: none;
    border-radius: 50%;
    cursor: pointer;
    transition: color 140ms ease, background-color 140ms ease, transform 140ms ease;
  }
  .ai-popup-pronounce-btn:hover {
    color: var(--popup-btn-icon-hover);
    background: rgba(var(--popup-accent-rgb), 0.14);
  }
  .ai-popup-pronounce-btn:active { transform: scale(0.92); }
  .ai-popup-ipa-badge {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 8px;
    color: rgba(var(--popup-accent-rgb), 1);
    background: rgba(var(--popup-accent-rgb), 0.1);
    border: 1px solid rgba(var(--popup-accent-rgb), 0.22);
    border-radius: 999px;
    font-size: 12px;
    font-weight: 550;
    letter-spacing: 0.01em;
  }

  /* --- Styles for custom dropdown --- */
  .custom-select-container { position: relative; flex-grow: 1; min-width: 110px; }
  .custom-select {
      display: flex; align-items: center; justify-content: space-between;
      height: 33px; box-sizing: border-box;
      padding: 0 10px; background-color: var(--popup-field-bg);
      border: 1px solid var(--popup-field-border); border-radius: 999px;
      cursor: pointer; user-select: none; color: var(--popup-field-text);
      font-size: 12px; letter-spacing: -0.01em; font-family: inherit;
  }
  .custom-select-value {
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
  }
  .custom-select > span:last-child { flex-shrink: 0; margin-left: 4px; }
  .custom-select:focus { outline: none; border-color: rgba(var(--popup-accent-rgb), 0.8); }

  /* --- Keyboard focus rings (matches the options page's ring pattern) --- */
  #ai-definition-popup button:focus-visible,
  #ai-definition-popup input:focus-visible,
  #ai-definition-popup select:focus-visible,
  #ai-popup-followup-input:focus-visible,
  .custom-select:focus-visible,
  .ai-feedback-close:focus-visible,
  .ai-feedback-btn:focus-visible {
    outline: none;
    border-color: rgba(var(--popup-focus-ring-rgb), 0.9);
    box-shadow: 0 0 0 3px rgba(var(--popup-focus-ring-rgb), 0.35);
  }
  #ai-open-button-popup:focus-visible,
  .ai-selection-prompt-button:focus-visible,
  #ai-clip-button-popup:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px rgba(var(--popup-focus-ring-rgb), 0.45);
  }
  .custom-options {
      position: absolute; bottom: 100%; left: 0; right: 0;
      background-color: var(--popup-dropdown-bg); border: 1px solid var(--popup-dropdown-border);
      border-radius: 16px; margin-bottom: 6px; max-height: 250px; overflow-y: auto;
      z-index: 2000; display: none; box-shadow: 0 -4px 10px var(--popup-shadow-1);
      font-size: 13px; font-family: inherit;
      padding: 6px; transform-origin: bottom center;
  }
  /* Top-row selectors (model/prompt) drop down instead of up */
  .custom-options.drop-down {
      top: 100%; bottom: auto;
      margin-top: 6px; margin-bottom: 0;
      box-shadow: 0 6px 16px var(--popup-shadow-1);
      transform-origin: top center;
  }
  .custom-options.show { display: block; animation: ai-popup-menu-in 130ms ease-out; }
  @keyframes ai-popup-menu-in {
    from { opacity: 0; transform: scale(0.98); }
    to { opacity: 1; transform: scale(1); }
  }
  .custom-option { padding: 7px 10px; border-radius: 10px; cursor: pointer; display: flex; align-items: center; min-width: 0; color: var(--popup-field-text); }
  .custom-option:hover { background-color: var(--popup-dropdown-hover); }
  .custom-option.selected { background-color: rgba(var(--popup-accent-rgb), 0.18); }
  .custom-option-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .custom-option-check { flex-shrink: 0; display: inline-flex; color: rgba(var(--popup-accent-rgb), 1); }
  .custom-select.disabled { opacity: 0.6; cursor: not-allowed; }
  .expand-toggle { cursor: pointer; display: inline-block; width: 16px; text-align: center; color: var(--popup-text-muted); font-size: 10px;}
  .expand-toggle:hover { color: var(--popup-text-header); }
  .indent-spacer { display: inline-block; width: 16px; }

  /* --- Styles for selectors: labeled Model (primary) + Prompt (ghost) --- */
  #ai-popup-selectors-container {
    display: flex;
    gap: 10px;
    margin-bottom: 12px;
    flex-shrink: 0;
  }
  #ai-popup-selectors-container .selector-field {
    flex: 1 1 50%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  #ai-popup-selectors-container .custom-select-container {
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
  }
  /* Compact prompt (no custom prompt in effect): a small "Prompt ▾" chip on
     the Model pill's line, without its label, so the Model pill gets the
     width. Its menu opens right-aligned at a readable width. */
  .ai-prompt-chip-text { display: none; }
  #ai-popup-selectors-container.prompt-compact .selector-field.is-prompt-field {
    flex: 0 0 auto;
    justify-content: flex-end;
  }
  #ai-popup-selectors-container.prompt-compact .is-prompt-field .selector-label { display: none; }
  #ai-popup-selectors-container.prompt-compact .custom-select-container.is-prompt {
    flex: 0 0 auto;
    width: auto;
  }
  #ai-popup-selectors-container.prompt-compact .is-prompt .custom-select-value { display: none; }
  #ai-popup-selectors-container.prompt-compact .ai-prompt-chip-text { display: inline; white-space: nowrap; }
  #ai-popup-selectors-container.prompt-compact .is-prompt .custom-options {
    left: auto;
    right: 0;
    width: 230px;
    max-width: calc(100vw - 48px);
  }
  .selector-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--popup-text-muted);
    line-height: 1;
    padding-left: 10px;
    user-select: none;
  }
  .custom-select-leading-icon {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    margin-right: 6px;
    opacity: 0.75;
  }
  .custom-select-container.is-model .custom-select-leading-icon {
    color: rgba(var(--popup-accent-rgb), 1);
    opacity: 1;
  }
  .custom-select-container.is-model .custom-select {
    background: rgba(var(--popup-accent-rgb), 0.14);
    border-color: rgba(var(--popup-accent-rgb), 0.4);
    font-weight: 600;
  }

  /* Wrapper for the AI-generated text */
  #ai-popup-content {
    position: relative;
    overflow-y: auto; /* Scroll if content overflows */
    padding: 2px 5px 2px 1px; /* Spacing for the scrollbar */
    font-size: 14px;
    line-height: 1.68;
    text-align: left;
    min-height: 0;
    flex: 1 1 auto;
  }

  /* Thin, muted scrollbars that stay out of the way. The answer areas show
     theirs only while hovered (or holding keyboard focus), so the text —
     not a bright bar — draws the eye; open menus keep a visible thin bar.
     The standard properties do the work (Chrome 121+): unlike
     ::-webkit-scrollbar styles, which Chrome does not repaint when the
     element's :hover changes, scrollbar-color follows it. Where they are
     unsupported, the -webkit- rules below draw a faint, always-on thin bar. */
  #ai-popup-content,
  .ai-compare-body {
    scrollbar-width: thin;
    scrollbar-color: transparent transparent;
    transition: scrollbar-color 160ms ease;
  }
  #ai-popup-content:hover,
  #ai-popup-content:focus-within,
  .ai-compare-body:hover,
  .ai-compare-body:focus-within {
    scrollbar-color: rgba(148, 163, 184, 0.45) transparent;
    scrollbar-color: color-mix(in srgb, var(--popup-text-muted) 45%, transparent) transparent;
  }
  .custom-options {
    scrollbar-width: thin;
    scrollbar-color: rgba(148, 163, 184, 0.45) transparent;
    scrollbar-color: color-mix(in srgb, var(--popup-text-muted) 45%, transparent) transparent;
  }
  #ai-popup-content::-webkit-scrollbar,
  .ai-compare-body::-webkit-scrollbar,
  .custom-options::-webkit-scrollbar {
    width: 5px;
  }
  #ai-popup-content::-webkit-scrollbar-track,
  .ai-compare-body::-webkit-scrollbar-track,
  .custom-options::-webkit-scrollbar-track {
    background: transparent;
  }
  #ai-popup-content::-webkit-scrollbar-thumb,
  .ai-compare-body::-webkit-scrollbar-thumb,
  .custom-options::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.3);
    border-radius: 5px;
  }
  
  #ai-popup-content p {
    margin-top: 0;
    margin-bottom: 12px;
    text-align: left;
  }

  #ai-popup-content p:last-child {
    margin-bottom: 0;
  }

  /* --- Markdown blocks inside AI responses --- */
  #ai-popup-content h1, #ai-popup-content h2, #ai-popup-content h3,
  #ai-popup-content h4, #ai-popup-content h5, #ai-popup-content h6 {
    margin: 14px 0 6px;
    line-height: 1.3;
    color: var(--popup-text-header);
  }
  #ai-popup-content h1 { font-size: 1.3em; }
  #ai-popup-content h2 { font-size: 1.2em; }
  #ai-popup-content h3 { font-size: 1.1em; }
  #ai-popup-content h4, #ai-popup-content h5, #ai-popup-content h6 { font-size: 1em; }
  #ai-popup-content h1:first-child, #ai-popup-content h2:first-child,
  #ai-popup-content h3:first-child, #ai-popup-content h4:first-child {
    margin-top: 0;
  }

  #ai-popup-content ul, #ai-popup-content ol {
    margin: 0 0 12px;
    padding-left: 22px;
  }
  #ai-popup-content li { margin: 3px 0; }
  #ai-popup-content ul:last-child, #ai-popup-content ol:last-child,
  #ai-popup-content ul li:last-child, #ai-popup-content ol li:last-child { margin-bottom: 0; }

  #ai-popup-content code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
    font-size: 0.88em;
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-border);
    border-radius: 5px;
    padding: 1px 5px;
    overflow-wrap: anywhere;
  }
  #ai-popup-content pre {
    margin: 0 0 12px;
    padding: 10px 12px;
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-border);
    border-radius: 8px;
    overflow-x: auto;
  }
  #ai-popup-content pre code {
    background: transparent;
    border: none;
    border-radius: 0;
    padding: 0;
    font-size: 0.86em;
    white-space: pre;
  }
  #ai-popup-content pre:last-child { margin-bottom: 0; }

  #ai-popup-content blockquote {
    margin: 0 0 12px;
    padding: 2px 0 2px 12px;
    border-left: 3px solid rgba(var(--popup-accent-rgb), 0.55);
    color: var(--popup-text-muted);
  }
  #ai-popup-content blockquote:last-child { margin-bottom: 0; }

  #ai-popup-content .ai-md-table-wrap {
    max-width: 100%;
    margin: 0 0 12px;
    overflow-x: auto;
  }
  #ai-popup-content table {
    border-collapse: collapse;
    font-size: 0.92em;
  }
  #ai-popup-content th, #ai-popup-content td {
    border: 1px solid var(--popup-field-border);
    padding: 5px 9px;
    text-align: left;
    vertical-align: top;
  }
  #ai-popup-content th {
    background: var(--popup-field-bg);
    color: var(--popup-text-header);
  }

  #ai-popup-content a {
    color: rgb(var(--popup-accent-rgb));
    text-decoration: none;
    border-bottom: 1px solid rgba(var(--popup-accent-rgb), 0.4);
    overflow-wrap: anywhere;
  }
  #ai-popup-content a:hover { border-bottom-color: rgb(var(--popup-accent-rgb)); }

  #ai-popup-content hr {
    border: none;
    border-top: 1px solid var(--popup-border);
    margin: 14px 0;
  }

  /* --- Follow-up conversation rows (chat-style transcript) --- */
  .ai-chat-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-top: 12px;
    min-width: 0;
  }
  .ai-chat-row-user {
    justify-content: flex-end;
  }
  .ai-chat-icon {
    flex-shrink: 0;
    display: inline-flex;
    margin-top: 4px; /* optically centers the glyph on the first text line */
    color: var(--popup-role-ai);
  }
  .ai-chat-bubble {
    box-sizing: border-box;
    max-width: 85%;
    min-width: 0;
    padding: 7px 11px;
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-field-border);
    border-radius: 12px 12px 4px 12px;
    overflow-wrap: anywhere;
  }
  .ai-chat-text {
    min-width: 0;
  }
  .ai-chat-retry {
    font-style: italic;
    color: var(--popup-text-muted);
  }

  /* --- STYLES FOR BUTTONS --- */
  /* Save-row: transparent (not a crowded pill). Icon buttons sit left,
     list picker + primary Save group right via margin-left:auto. */
  .ai-popup-actions {
    display: flex;
    align-items: center; /* Vertically center items */
    gap: 8px;
    margin-top: 10px;
    padding: 0;
    background: transparent;
    border: none;
    border-radius: 0;
    flex-shrink: 0;
  }
  .ai-popup-actions .custom-select-container {
    flex: 1 1 auto;
    min-width: 160px;
    margin-left: auto;
  }
  .ai-popup-actions .custom-select {
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
  }
  .ai-popup-actions .custom-select-value {
    text-align: center;
    padding-left: 14px;
  }

  .ai-popup-button {
    font-family: inherit;
    font-size: 12.5px; 
    font-weight: 600; 
    color: rgba(var(--popup-accent-rgb), 1);
    cursor: pointer;
    background: rgba(var(--popup-accent-rgb), 0.14);
    border: 1px solid rgba(var(--popup-accent-rgb), 0.35);
    border-radius: 999px;
    height: 30px;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 14px;
    white-space: nowrap; /* Prevent wrapping */
    flex-shrink: 0; /* Prevent button from shrinking */
    transition: all 140ms ease;
  }

  .ai-popup-button:hover {
    background: rgba(var(--popup-accent-rgb), 0.24);
    border-color: rgba(var(--popup-accent-rgb), 0.55);
  }

  /* Primary Save: solid accent, pairs with the 33px list picker. */
  .ai-popup-button-save {
    background: var(--popup-accent-btn-bg);
    color: var(--popup-accent-btn-text);
    border-color: var(--popup-accent-btn-border);
    height: 34px;
    padding: 0 18px;
    font-size: 13px;
  }
  .ai-popup-button-save:hover {
    background: var(--popup-accent-btn-hover);
    border-color: var(--popup-accent-btn-hover);
  }
  .ai-popup-button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  /* Resume button under the empty hotkey popup's greeting (Issue #26):
     full-width and quiet — an offer, not a call to action. */
  .ai-popup-restore-btn {
    width: 100%;
    margin-top: 12px;
    background: var(--popup-field-bg);
    border-color: var(--popup-field-border);
    color: var(--popup-text);
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    flex-shrink: 1;
    border-radius: 999px;
  }
  .ai-popup-restore-btn:hover {
    background: var(--popup-field-bg);
    border-color: rgba(var(--popup-accent-rgb), 0.6);
    color: var(--popup-text);
  }
  .ai-popup-button:active {
    transform: translateY(0) scale(0.98);
  }

  /* SPEECH & PDF BUTTONS */
  #ai-popup-speak-btn, #ai-popup-pdf-btn {
    width: 32px;
    height: 32px;
    padding: 0;
    font-size: 15px;
    color: var(--popup-btn-icon-color);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 50%;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 140ms ease;
  }
  #ai-popup-speak-btn:hover, #ai-popup-pdf-btn:hover {
    color: var(--popup-btn-icon-hover);
    background: rgba(var(--popup-accent-rgb), 0.12);
    border-color: rgba(var(--popup-accent-rgb), 0.4);
  }
  #ai-popup-speak-btn:active, #ai-popup-pdf-btn:active {
    transform: translateY(0) scale(0.98);
  }

  /* PIN BUTTON (Header placement) */
  #ai-popup-pin-btn {
    width: 28px;
    height: 28px;
    padding: 0;
    color: var(--popup-text-muted);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-field-border);
    border-radius: 50%;
    transition: transform 140ms ease, background-color 140ms ease, border-color 140ms ease, color 140ms ease;
  }
  #ai-popup-pin-btn:hover {
    color: var(--popup-text-header);
    border-color: rgba(var(--popup-accent-rgb), 0.5);
    background: rgba(var(--popup-accent-rgb), 0.12);
  }
  #ai-popup-pin-btn:active {
    transform: translateY(0) scale(0.96);
  }
  #ai-popup-pin-btn.pinned {
    color: rgba(var(--popup-accent-rgb), 1);
    background: rgba(var(--popup-accent-rgb), 0.2);
    border-color: rgba(var(--popup-accent-rgb), 0.5);
    opacity: 1;
  }

  /* --- Follow-up Prompt --- */
  #ai-popup-followup-container {
    display: flex;
    position: relative;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--popup-border);
    align-items: center;
    flex-shrink: 0;
  }

  /* --- Follow-up action chips (Issue #35) --- */
  /* Pinned just above the follow-up input so they are always in view. One
     line only (scrolls sideways, no visible scrollbar) so the row costs the
     answer just a chip's height. Field-styled pills — quieter than the
     accent action buttons — that pick up the accent on hover. */
  .ai-compare-chips {
    margin-top: 10px;
    flex-shrink: 0;
  }
  .ai-compare-chips-strip {
    position: relative;
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .ai-compare-chips-strip::-webkit-scrollbar { display: none; }
  /* The divider above the input moves above the chips, so chips and input
     read as one "ask more" group. */
  .ai-compare-chips {
    border-top: 1px solid var(--popup-border);
    padding-top: 10px;
  }
  .ai-compare-chips + #ai-popup-followup-container {
    border-top: none;
    margin-top: 8px;
    padding-top: 0;
  }
  .ai-compare-chips .ai-popup-followup-chip { flex-shrink: 0; max-width: 220px; }
  /* One dot per chip, shown only while the strip overflows: a click brings
     that chip into view, so hidden chips are one click away instead of a
     sideways scroll. Filled dots mark the chips currently in view. The
     button is a 12px hit area around a 6px dot. */
  .ai-compare-chip-dots {
    display: flex;
    justify-content: center;
    gap: 1px;
    margin-top: 5px;
    user-select: none;
  }
  .ai-compare-chip-dots[hidden] { display: none; }
  .ai-compare-chip-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .ai-compare-chip-dot::before {
    content: '';
    box-sizing: border-box;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    border: 1px solid var(--popup-text-muted);
    opacity: 0.6;
    transition: background 150ms ease, border-color 150ms ease, opacity 150ms ease, transform 150ms ease;
  }
  .ai-compare-chip-dot.in-view::before {
    background: rgba(var(--popup-accent-rgb), 0.9);
    border-color: transparent;
    opacity: 1;
  }
  .ai-compare-chip-dot:hover::before {
    border-color: rgba(var(--popup-accent-rgb), 0.9);
    opacity: 1;
    transform: scale(1.3);
  }

  .ai-popup-followup-chip {
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    color: var(--popup-text);
    cursor: pointer;
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-field-border);
    border-radius: 999px;
    height: 26px;
    padding: 0 12px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: border-color 140ms ease, background 140ms ease, color 140ms ease;
  }

  .ai-popup-followup-chip:hover {
    background: rgba(var(--popup-accent-rgb), 0.12);
    border-color: rgba(var(--popup-accent-rgb), 0.45);
    color: rgba(var(--popup-accent-rgb), 1);
  }
  
  #ai-popup-followup-input {
    flex-grow: 1;
    background-color: var(--popup-field-bg);
    color: var(--popup-field-text);
    border: 1px solid var(--popup-field-border);
    border-radius: 999px;
    padding: 10px 74px 10px 16px;
    font-family: inherit;
    font-size: 12.5px;
    outline: none;
    width: 100%;
    box-sizing: border-box;
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }

  /* Mouse users get the same ring keyboard users get via :focus-visible. */
  #ai-popup-followup-input:focus {
    outline: none;
    border-color: rgba(var(--popup-focus-ring-rgb), 0.9);
    box-shadow: 0 0 0 3px rgba(var(--popup-focus-ring-rgb), 0.35);
  }
  
  #ai-popup-followup-input::placeholder {
    color: var(--popup-text-muted);
  }

  .ai-popup-followup-send {
    position: absolute;
    right: 5px;
    top: 50%;
    transform: translateY(-50%);
    background: var(--popup-accent-btn-bg);
    color: var(--popup-accent-btn-text);
    border: none;
    border-radius: 50%;
    width: 30px;
    height: 30px;
    padding: 0;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 120ms ease, background-color 120ms ease;
  }

  .ai-popup-followup-send:hover {
    background: var(--popup-accent-btn-hover);
    transform: translateY(-50%) scale(1.05);
  }
  .ai-popup-followup-send:active {
    transform: translateY(-50%) scale(0.95);
  }

  /* --- Stop Button (Issue #24) --- */
  /* While the FRONT model is generating it sits exactly where the mic sits
     (the box is locked, so the two are never shown together). When the front
     card is done but background models still stream, both show at once —
     .ai-popup-followup-straggler then slides Stop left of the mic. */
  .ai-popup-followup-stop {
    position: absolute;
    right: 39px;
    top: 50%;
    transform: translateY(-50%);
    background: rgba(220, 38, 38, 0.92);
    color: #fff;
    border: none;
    border-radius: 50%;
    width: 30px;
    height: 30px;
    padding: 0;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 120ms ease, background-color 120ms ease;
  }
  .ai-popup-followup-stop:hover {
    background: rgba(185, 28, 28, 0.95);
    transform: translateY(-50%) scale(1.05);
  }
  .ai-popup-followup-stop:active {
    transform: translateY(-50%) scale(0.95);
  }
  .ai-popup-followup-stop:disabled {
    opacity: 0.75;
    cursor: default;
    transform: translateY(-50%);
  }

  /* Straggler mode: the follow-up box is unlocked (front card finished) while
     background models still generate, so mic and Stop are shown together.
     Slide Stop left of the mic and reserve its width in the input's right
     padding, or typed text would run underneath the buttons. */
  #ai-popup-followup-container.ai-popup-followup-straggler .ai-popup-followup-stop {
    right: 73px;
  }
  #ai-popup-followup-container.ai-popup-followup-straggler #ai-popup-followup-input {
    padding-right: 108px;
  }

  /* --- Follow-up Mic Button --- */
  .ai-popup-followup-mic {
    position: absolute;
    right: 39px;
    top: 50%;
    transform: translateY(-50%);
    background: transparent;
    color: var(--popup-text-muted);
    border: 1px solid transparent;
    box-sizing: border-box;
    padding: 4px;
    cursor: pointer;
    font-size: 13px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s;
    border-radius: 50%;
    width: 26px;
    height: 26px;
  }

  .ai-popup-followup-mic:hover {
    color: var(--popup-field-text);
    background: rgba(var(--popup-accent-rgb), 0.15);
    border-color: rgba(var(--popup-accent-rgb), 0.4);
  }

  .ai-popup-followup-mic.recording {
    background: #e53935;
    color: #fff;
    border-color: #e53935;
    animation: ai-popup-pulse 1.5s infinite;
  }

  @keyframes ai-popup-pulse {
    0% { transform: scale(1); }
    50% { transform: scale(1.05); }
    100% { transform: scale(1); }
  }

  /* --- Open Button Popup --- */
  #ai-open-button-group {
    position: fixed;
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 6px;
    box-sizing: border-box;
    width: max-content;
    max-width: calc(100vw - 16px);
    max-height: calc(100vh - 16px);
    overflow: auto;
    padding: 4px;
    pointer-events: auto;
    z-index: 1;
  }
  #ai-open-button-popup,
  .ai-selection-prompt-button {
    background-color: var(--popup-accent-btn-bg);
    color: var(--popup-accent-btn-text);
    border: 1px solid var(--popup-accent-btn-border);
    border-radius: 999px;
    padding: 6px 14px;
    font-family: var(--popup-font-family);
    font-size: 13px;
    font-weight: bold;
    cursor: pointer;
    box-shadow: 0 2px 6px var(--popup-shadow-1);
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  #ai-open-button-popup.ai-selection-icon-only,
  .ai-selection-prompt-button.ai-selection-icon-only {
    padding: 6px 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 32px;
    font-size: 14px;
    line-height: 1;
    font-weight: normal;
  }
  #ai-open-button-popup.ai-selection-icon-only svg,
  .ai-selection-prompt-button.ai-selection-icon-only svg,
  #ai-clip-button-popup svg {
    display: block;
  }
  #ai-clip-button-popup {
    background-color: var(--popup-accent-btn-bg);
    color: var(--popup-accent-btn-text);
    border: 1px solid var(--popup-accent-btn-border);
    border-radius: 999px;
    padding: 6px 10px;
    font-family: var(--popup-font-family);
    cursor: pointer;
    box-shadow: 0 2px 6px var(--popup-shadow-1);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  #ai-clip-button-popup:disabled {
    opacity: 0.7;
    cursor: default;
  }
  #ai-open-button-popup:hover,
  .ai-selection-prompt-button:hover,
  #ai-clip-button-popup:hover:not(:disabled) {
    background-color: var(--popup-accent-btn-hover);
  }

  /* --- Feedback Prompt Banner Styles --- */
  .ai-feedback-banner {
    margin-top: 10px;
    padding: 10px 12px;
    background: var(--popup-card-bg);
    border: 1px solid var(--popup-border);
    border-radius: 8px;
    font-size: 12px;
    line-height: 1.4;
    box-sizing: border-box;
    animation: ai-popup-enter 180ms ease-out;
  }
  .ai-feedback-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
    font-weight: 600;
    color: var(--popup-text-header);
    font-size: 12px;
  }
  .ai-feedback-close {
    background: none;
    border: none;
    color: var(--popup-text-muted);
    cursor: pointer;
    font-size: 14px;
    padding: 0 4px;
    line-height: 1;
    border-radius: 8px;
  }
  .ai-feedback-close:hover {
    color: var(--popup-text-header);
    background: rgba(var(--popup-accent-rgb), 0.15);
  }
  .ai-feedback-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ai-feedback-btn {
    background: var(--popup-field-bg);
    border: 1px solid var(--popup-field-border);
    border-radius: 10px;
    color: var(--popup-text);
    padding: 5px 9px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: inherit;
    transition: all 0.15s ease;
  }
  .ai-feedback-btn:hover {
    background: var(--popup-dropdown-hover);
    border-color: var(--popup-field-border);
    color: var(--popup-text-header);
  }
  .ai-feedback-btn.primary {
    background: var(--popup-accent-btn-bg);
    border-color: var(--popup-accent-btn-border);
    color: var(--popup-accent-btn-text);
  }
  .ai-feedback-btn.primary:hover {
    background: var(--popup-accent-btn-hover);
  }

  .ai-popup-error-text {
    color: var(--popup-error-text);
  }
  .ai-popup-error-reload {
    margin-left: 5px;
  }

  .ai-popup-retry-btn {
    background: var(--popup-accent-btn-bg);
    color: var(--popup-accent-btn-text);
    border: 1px solid var(--popup-accent-btn-border);
    border-radius: 10px;
    cursor: pointer;
    padding: 4px 8px;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .ai-popup-retry-btn:hover {
    background: var(--popup-accent-btn-hover);
  }

  /* Citations in Popup */
  .ai-popup-citations {
    margin-top: 8px;
    padding: 7px 9px;
    border-radius: 8px;
    background-color: rgba(var(--popup-accent-rgb), 0.1);
    border-left: 3px solid rgba(var(--popup-accent-rgb), 0.9);
    font-size: 12px;
  }
  .ai-popup-citations summary {
    cursor: pointer;
    color: var(--popup-context-label);
    font-weight: 600;
  }
  .ai-popup-citations a {
    color: var(--popup-link-color);
    text-decoration: underline;
  }

  /* --- Verification (Hallucination Guard) ---
     Checking, clean and unavailable results are a small badge at the end of
     the answer; a clean result's reasoning opens from the badge. Only
     "possible errors" gets a full box, since that is the result to read. */
  .ai-popup-verification { margin-top: 8px; font-size: 12px; color: inherit; }
  .ai-verify-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px 2px 7px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.6;
    color: var(--popup-text-muted);
    background: rgba(100, 116, 139, 0.12);
    list-style: none;
    user-select: none;
  }
  .ai-verify-badge::-webkit-details-marker { display: none; }
  .ai-popup-verification.verified .ai-verify-badge {
    color: rgba(var(--popup-accent-rgb), 1);
    background: rgba(var(--popup-accent-rgb), 0.12);
  }
  summary.ai-verify-badge { cursor: pointer; }
  summary.ai-verify-badge:hover { background: rgba(var(--popup-accent-rgb), 0.2); }
  .ai-verify-caret { display: inline-flex; opacity: 0.7; transition: transform 150ms ease; }
  details[open] > summary .ai-verify-caret { transform: rotate(90deg); }
  .ai-verify-detail {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.55;
    color: var(--popup-text-muted);
  }
  .ai-popup-verification.hallucination {
    margin-top: 12px;
    padding: 8px 10px;
    border-radius: 8px;
    background-color: rgba(239, 68, 68, 0.1);
    border-left: 3px solid #ef4444;
  }
  .ai-verify-title {
    display: flex;
    align-items: center;
    gap: 6px;
    color: #ef4444;
    font-weight: 700;
  }
  .ai-verify-by { margin-top: 2px; font-size: 11.5px; color: var(--popup-text-muted); }
  .ai-popup-verification.hallucination ul { margin: 6px 0 0 18px; padding: 0; }
  .ai-popup-verification.hallucination li { margin-bottom: 3px; }
  .ai-popup-verification.hallucination details { margin-top: 6px; font-size: 11.5px; }
  .ai-popup-verification.hallucination summary { cursor: pointer; color: var(--popup-text-muted); }

  /* --- Multi-model compare (Issue #27): horizontal card slider ---
     One card fills the popup; the row of cards is dragged/swiped/scrolled
     sideways, snapping to the nearest model. Compare is the popup's normal
     answering mode — no toggle, the slider is simply how answers appear. */
  #ai-popup-content.ai-compare-mode {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 0 1 auto;
    overflow: hidden;
    padding: 2px 0 0 0;
  }
  .ai-compare-viewport {
    overflow: hidden;
    position: relative;
    touch-action: pan-y; /* vertical answer scrolling stays native; horizontal is ours */
    flex: 0 1 auto;
    min-height: 0;
    will-change: height;
  }
  .ai-compare-viewport.animating {
    transition: height 200ms ease-out;
  }
  /* The gap keeps each neighbouring card off the viewport's clipping edge:
     at fractional display scales (150%) a card starting exactly on the edge
     bled half a pixel of its status dot into view. The slider steps by
     card width + this gap (compareSlideStep reads it from here). */
  .ai-compare-track {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    width: 100%;
    will-change: transform;
  }
  .ai-compare-track.animating { transition: transform 200ms ease-out; }
  /* The answer sits directly on the popup: no panel around it and no pill
     around its model line, so the text gets the full width. */
  .ai-compare-card {
    flex: 0 0 100%;
    min-width: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }
  /* The line above the answer: the model's name only when it adds something
     (comparing models, or a fallback model answered), and a status only
     while answering, not asked yet, or failed. The right padding keeps the
     status clear of the slider's clipping edge. */
  .ai-compare-header {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 8px;
    padding-right: 2px;
    min-width: 0;
    flex-shrink: 0;
  }
  .ai-compare-header.no-name .ai-compare-status { margin-left: 0; }
  .ai-compare-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--popup-text-muted);
    flex-shrink: 0;
  }
  .ai-compare-dot.streaming {
    background: rgba(var(--popup-accent-rgb), 1);
    animation: ai-popup-dot-bounce 1.2s ease-in-out infinite;
  }
  .ai-compare-dot.done { background: rgba(52, 211, 153, 1); }
  .ai-compare-dot.error { background: var(--popup-error-text); }
  .ai-compare-model {
    font-weight: 600;
    font-size: 11.5px;
    color: var(--popup-text-muted);
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ai-compare-status {
    margin-left: auto;
    font-size: 11.5px;
    color: var(--popup-text-muted);
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .ai-compare-status svg { opacity: 0.9; flex-shrink: 0; }
  .ai-compare-status.is-error { color: var(--popup-error-text); }
  .ai-compare-status.is-error svg { opacity: 1; }
  .ai-compare-body {
    position: relative;
    font-size: 14px;
    line-height: 1.68;
    text-align: left;
    overflow-y: auto;
    overscroll-behavior: contain;
    min-height: 60px;
    max-height: 38vh;
    padding-right: 4px;
    overflow-wrap: break-word;
  }
  /* Until a card's first answer settles, its body keeps the height of a
     typical answer: the skeleton fills it while waiting, and the streaming
     text grows into it instead of stretching the card line by line. */
  .ai-compare-card { --ai-answer-reserve: min(38vh, 260px); }
  .ai-compare-body.ai-compare-body-reserved { min-height: var(--ai-answer-reserve); }
  .ai-compare-body p { margin-top: 0; margin-bottom: 12px; text-align: left; }
  .ai-compare-body p:last-child { margin-bottom: 0; }
  /* Stacked conversation turns: follow-up answers land below earlier ones,
     separated by a hairline so the thread reads clearly. */
  .ai-compare-turn {
    display: flow-root;
    position: relative;
  }
  .ai-saved-history { clear: both; margin-top: 10px; font-size: 12px; color: var(--popup-text-muted); }
  .ai-saved-history summary { cursor: pointer; color: var(--popup-text-muted); }
  .ai-saved-entry { margin-top: 8px; padding: 8px; border: 1px solid var(--popup-border); border-radius: 8px; }
  .ai-saved-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .ai-saved-actions button { font: inherit; color: var(--popup-text); background: rgba(var(--popup-accent-rgb), .1); border: 1px solid var(--popup-border); border-radius: 6px; padding: 5px 8px; cursor: pointer; }
  .ai-saved-actions button:disabled { opacity: .5; cursor: default; }
  .ai-saved-history summary:focus-visible, .ai-saved-actions button:focus-visible { outline: 2px solid rgba(var(--popup-accent-rgb), 1); outline-offset: 2px; }
  .ai-saved-preview { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 220px; overflow-y: auto; margin-top: 8px; color: var(--popup-text); }
  /* Per-answer bookmark: saves that one answer to the "Save to" list. */
  .ai-turn-save-btn {
    float: right;
    margin-left: 8px;
    margin-bottom: 4px;
    background: rgba(var(--popup-accent-rgb), 0.1);
    border: 1px solid rgba(var(--popup-accent-rgb), 0.25);
    color: rgba(var(--popup-accent-rgb), 1);
    border-radius: 6px;
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: all 140ms ease;
    flex-shrink: 0;
    line-height: 1;
  }
  .ai-turn-save-btn:hover {
    background: rgba(var(--popup-accent-rgb), 0.22);
    border-color: rgba(var(--popup-accent-rgb), 0.55);
  }
  .ai-turn-save-btn.is-saved {
    background: rgba(16, 185, 129, 0.15);
    border-color: #10b981;
    color: #059669;
    cursor: default;
  }
  :host([data-theme="dark"]) .ai-turn-save-btn.is-saved {
    background: rgba(52, 211, 153, 0.18);
    border-color: #34d399;
    color: #34d399;
  }

  /* Split Save button in the toolbar: the main part saves the answer on
     screen, the arrow picks the list (which the answers' bookmarks use too).
     One accent pill; the arrow is its own darker segment behind a divider,
     and the list panel anchors to the whole group, not the arrow. */
  .ai-popup-actions .ai-save-split {
    position: relative;
    display: flex;
    align-items: stretch;
    margin-left: auto;
    min-width: 0;
    height: 34px;
    box-sizing: border-box;
    border: 1px solid var(--popup-accent-btn-border);
    border-radius: 999px;
    background: var(--popup-accent-btn-bg);
  }
  .ai-save-main {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 200px;
    padding: 0 10px 0 13px;
    border: none;
    border-radius: 999px 0 0 999px;
    background: transparent;
    color: var(--popup-accent-btn-text);
    font-family: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 140ms ease;
  }
  .ai-save-main svg { flex-shrink: 0; }
  .ai-save-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ai-save-main:hover:not(:disabled) { background: var(--popup-accent-btn-hover); }
  .ai-save-main:disabled { opacity: 0.6; cursor: default; }
  .ai-save-main.is-saved { cursor: default; }
  .ai-popup-actions .ai-save-split .custom-select-container {
    position: static;
    flex: 0 0 auto;
    min-width: 0;
    margin: 0;
  }
  /* The arrow segment: a darker shade of the pill, set off by a divider in
     the button's own text colour (dark on the dark theme's mint, white on
     the light theme's teal, so it shows in both), with its own hover, a
     pressed look while the list is open, and a chevron that flips. */
  .ai-popup-actions .ai-save-split .custom-select {
    position: relative;
    height: 100%;
    padding: 0 12px 0 10px;
    border: none;
    border-radius: 0 999px 999px 0;
    background: rgba(0, 0, 0, 0.13);
    color: var(--popup-accent-btn-text);
    transition: background-color 140ms ease;
  }
  .ai-popup-actions .ai-save-split .custom-select::before {
    content: '';
    position: absolute;
    left: 0;
    top: 7px;
    bottom: 7px;
    width: 1px;
    background: currentColor;
    opacity: 0.5;
  }
  .ai-popup-actions .ai-save-split .custom-select:hover { background: rgba(0, 0, 0, 0.21); }
  .ai-popup-actions .ai-save-split .custom-select[aria-expanded="true"] { background: rgba(0, 0, 0, 0.26); }
  .ai-popup-actions .ai-save-split .custom-select-value { display: none; }
  .ai-popup-actions .ai-save-split .custom-select > span:last-child {
    margin-left: 0;
    display: inline-flex;
    transition: transform 150ms ease;
  }
  .ai-popup-actions .ai-save-split .custom-select svg { width: 15px; height: 15px; stroke-width: 2.5; }
  .ai-popup-actions .ai-save-split .custom-select[aria-expanded="true"] > span:last-child { transform: rotate(180deg); }
  .ai-popup-actions .ai-save-split .custom-options {
    left: auto;
    right: 0;
    width: 230px;
    max-width: calc(100vw - 48px);
  }
  .ai-compare-turn + .ai-compare-turn,
  .ai-compare-turn + .ai-chat-row,
  .ai-chat-row + .ai-compare-turn {
    border-top: 1px solid var(--popup-border);
    margin-top: 10px;
    padding-top: 10px;
  }
  .ai-compare-turn .ai-popup-loading { padding: 2px 0; }
  .ai-compare-idle {
    color: var(--popup-text-muted);
    font-size: 12.5px;
    line-height: 1.55;
    padding: 14px 4px;
    text-align: center;
  }
  .ai-compare-error {
    color: var(--popup-error-text);
    font-size: 13px;
    margin-bottom: 8px;
    overflow-wrap: break-word;
  }
  .ai-compare-actions {
    display: flex;
    gap: 6px;
    margin-top: 9px;
  }
  .ai-compare-actions button {
    flex: 1;
    padding: 6px 8px;
    border-radius: 10px;
    border: 1px solid var(--popup-field-border);
    background: var(--popup-field-bg);
    color: var(--popup-text);
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .ai-compare-actions button:hover:not(:disabled) {
    border-color: rgba(var(--popup-accent-rgb), 0.6);
  }
  .ai-compare-actions button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  /* Slider navigation: arrows for anyone who cannot drag, dots that double as
     per-model status lights, and a plain "1 / 3" position counter. */
  .ai-compare-nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 4px 0 2px 0;
    user-select: none;
    flex-shrink: 0;
  }
  .ai-compare-nav-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border: none;
    background: transparent;
    color: var(--popup-text-muted);
    cursor: pointer;
    padding: 0;
    opacity: 0.65;
    transition: opacity 120ms ease, color 120ms ease, transform 120ms ease;
  }
  .ai-compare-nav-btn svg {
    width: 13px;
    height: 13px;
  }
  .ai-compare-nav-btn:disabled { opacity: 0.15; cursor: default; }
  .ai-compare-nav-btn:not(:disabled):hover {
    opacity: 0.9;
    color: var(--popup-text);
    transform: scale(1.1);
  }
  .ai-compare-dots {
    display: inline-flex;
    align-items: center;
  }
  /* Each dot is a 12 x 24 button (the row is already as tall as the arrows)
     around the 6px dot drawn by ::before: easy to hit, no bigger to look at. */
  .ai-compare-dotnav {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 12px;
    height: 24px;
    padding: 0 3px;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .ai-compare-dotnav::before {
    content: '';
    box-sizing: border-box;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    border: 1px solid var(--popup-field-border);
    background: var(--popup-field-bg);
    transition: all 150ms ease;
  }
  .ai-compare-dotnav.done::before { border-color: rgba(52, 211, 153, 0.8); }
  .ai-compare-dotnav.error::before { border-color: var(--popup-error-text); }
  .ai-compare-dotnav:not(.active):hover::before { border-color: rgba(var(--popup-accent-rgb), 0.9); }
  .ai-compare-dotnav.active::before {
    width: 16px;
    border-radius: 999px;
    background: rgba(var(--popup-accent-rgb), 0.9);
    border-color: transparent;
  }
  .ai-compare-counter {
    font-size: 11px;
    color: var(--popup-text-muted);
    font-variant-numeric: tabular-nums;
    min-width: 28px;
    text-align: center;
    line-height: 1;
    user-select: none;
  }
  .ai-compare-hint {
    min-width: 0;
    margin-left: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(var(--popup-accent-rgb), 0.1);
    color: var(--popup-text);
    font-size: 11px;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    animation: ai-compare-hint-in 220ms ease-out;
  }
  @keyframes ai-compare-hint-in {
    from { opacity: 0; transform: translateX(-4px); }
    to { opacity: 1; transform: translateX(0); }
  }

  /* --- Reduced motion: show elements at rest, no enter/bounce/pulse --- */
  @media (prefers-reduced-motion: reduce) {
    #ai-definition-popup,
    .ai-popup-loading-dot,
    .ai-popup-skeleton,
    .ai-compare-hint,
    .ai-compare-dot.streaming,
    .ai-popup-toast,
    .ai-popup-followup-mic.recording,
    .ai-feedback-banner,
    .custom-options {
      animation: none;
    }
    .ai-popup-toast.toast-hiding {
      transition: none;
    }
  }
`;

// --- Inline SVG icon set (currentColor, inherits hover/state colors) ---
const POPUP_ICON_PATHS = {
  volume: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  alertTriangle: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  thumbsUp: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  thumbsDown: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
  messageCircle: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  xCircle: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  chevronRight: '<polyline points="9 18 15 12 9 6"/>',
  chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
  sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  bookmarkPlus: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/><line x1="12" y1="7" x2="12" y2="13"/><line x1="9" y1="10" x2="15" y2="10"/>',
  bookmarkCheck: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/><polyline points="9 10 11 12 15 8"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  spellCheck: '<path d="m6 16 6-12 6 12"/><path d="M8 12h8"/><path d="m16 20 2 2 4-4"/>'
};

function iconSvg(name, size = 16) {
  const paths = POPUP_ICON_PATHS[name];
  if (!paths) return '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px;" aria-hidden="true">${paths}</svg>`;
}

// --- NEW: Toast feedback inside a popup instance ---
// Message text is set via textContent, so it can never inject HTML.
function showPopupToast(instance, message, type = 'success') {
  const popup = instance && instance.popup;
  if (!popup) return;

  // One toast per popup: replace any toast still on screen.
  popup.querySelector('.ai-popup-toast')?.remove();
  clearTimeout(instance.toastTimer);

  const toast = document.createElement('div');
  toast.className = 'ai-popup-toast' + (type === 'error' ? ' toast-error' : '');
  // Announced by screen readers ("Saved to Words", errors) without moving focus.
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const iconWrap = document.createElement('span');
  iconWrap.style.color = type === 'error' ? '#f87171' : '#5eead4';
  iconWrap.style.display = 'inline-flex';
  iconWrap.innerHTML = iconSvg(type === 'error' ? 'xCircle' : 'checkCircle', 14);

  const text = document.createElement('span');
  text.textContent = message;

  toast.append(iconWrap, text);
  popup.appendChild(toast);

  // Sit just above the action row (read aloud / PDF / Save) instead of over
  // the question box below it: the toast stays up for two seconds and would
  // hide what is being typed. Layout offsets ignore the open animation's
  // transform. A popup without these rows keeps the CSS bottom offset.
  const anchor = ['.ai-popup-actions', '.ai-compare-chips', '#ai-popup-followup-container']
    .map(selector => popup.querySelector(selector))
    .find(el => el && el.offsetParent === popup && el.offsetHeight > 0);
  if (anchor) {
    const bottom = popup.clientHeight - anchor.offsetTop + 8;
    const maxBottom = popup.clientHeight - toast.offsetHeight - 8; // stay inside a short popup
    toast.style.bottom = `${Math.max(12, Math.min(bottom, maxBottom))}px`;
  }

  instance.toastTimer = setTimeout(() => {
    toast.classList.add('toast-hiding');
    setTimeout(() => toast.remove(), 220);
  }, 2200);
}

// --- NEW: Custom Dropdown Helpers ---
function getSortedTreeLists(lists) {
  const listMap = {};
  lists.forEach(l => {
    l.children = [];
    listMap[l.id] = l;
  });

  const roots = [];
  lists.forEach(l => {
    if (l.parentId && listMap[l.parentId]) {
      listMap[l.parentId].children.push(l);
    } else {
      roots.push(l);
    }
  });

  const sortedList = [];
  function traverse(node, depth) {
    sortedList.push({ ...node, depth });
    node.children.forEach(child => traverse(child, depth + 1));
  }
  roots.forEach(root => traverse(root, 0));
  return sortedList;
}

function createCustomDropdown(lists, currentValue, onChange, options = {}) {
  const container = document.createElement('div');
  container.className = 'custom-select-container';

  const selectBtn = document.createElement('div');
  selectBtn.className = 'custom-select';
  selectBtn.tabIndex = 0;
  // A div trigger, so screen readers need the button/listbox semantics
  // spelled out. aria-expanded follows the panel's .show class (observer
  // below), whichever code path opens or closes it.
  selectBtn.setAttribute('role', 'button');
  selectBtn.setAttribute('aria-haspopup', 'listbox');
  selectBtn.setAttribute('aria-expanded', 'false');

  const valueDisplay = document.createElement('span');
  valueDisplay.className = 'custom-select-value';
  valueDisplay.textContent = 'Select a list...';

  function setSelectedLabel(name) {
    valueDisplay.textContent = name;
    // Tooltip on the whole trigger (not just the text span) so the full name
    // shows when hovering anywhere over a truncated label.
    selectBtn.title = selectBtn.dataset.fixedTitle || name;
    valueDisplay.title = name;
    // With a prefix (setDropdownAriaPrefix) the accessible name says what
    // the picker is for AND its current value: "AI model: Gemini 2.5 Flash".
    if (selectBtn.dataset.ariaPrefix) selectBtn.setAttribute('aria-label', `${selectBtn.dataset.ariaPrefix}: ${name}`);
  }

  const arrow = document.createElement('span');
  arrow.innerHTML = iconSvg('chevronDown', 12);

  selectBtn.append(valueDisplay, arrow);

  const optionsContainer = document.createElement('div');
  optionsContainer.className = 'custom-options';
  optionsContainer.setAttribute('role', 'listbox');
  if (options.direction === 'down') optionsContainer.classList.add('drop-down');
  if (options.disabled) {
    selectBtn.classList.add('disabled');
    selectBtn.setAttribute('aria-disabled', 'true');
  }
  new MutationObserver(() => {
    selectBtn.setAttribute('aria-expanded', optionsContainer.classList.contains('show') ? 'true' : 'false');
  }).observe(optionsContainer, { attributes: true, attributeFilter: ['class'] });

  container.append(selectBtn, optionsContainer);

  let selectedId = currentValue;
  const expandedState = {}; 

  const sortedList = getSortedTreeLists(lists);

  const allItems = [];
  if (options.showAllLists) allItems.push({ id: '__all_lists__', name: 'All Lists', depth: 0 });
  if (options.showUnlisted) allItems.push({ id: '__unlisted__', name: '(Unlisted / No list)', depth: 0, color: '#aaa', italic: true });
  allItems.push(...sortedList);
  if (options.showCreateNew) allItems.push({ id: '__create_new__', name: '+ Create New List...', depth: 0, color: 'lightgreen', isCreate: true });

  function renderOptions() {
    optionsContainer.innerHTML = '';
    
    allItems.forEach(item => {
      let visible = true;
      let curr = item;
      while (curr && curr.parentId) {
        if (!expandedState[curr.parentId]) {
          visible = false;
          break;
        }
        curr = allItems.find(i => i.id === curr.parentId);
      }
      
      if (!visible) return;

      const optEl = document.createElement('div');
      optEl.className = 'custom-option';
      optEl.setAttribute('role', 'option');
      optEl.setAttribute('aria-selected', item.id === selectedId ? 'true' : 'false');
      if (item.id === selectedId) {
        optEl.classList.add('selected');
        setSelectedLabel(item.name);
      }
      if (item.color) optEl.style.color = item.color;
      if (item.italic) optEl.style.fontStyle = 'italic';

      for (let i = 0; i < (item.depth || 0); i++) {
        const spacer = document.createElement('span');
        spacer.className = 'indent-spacer';
        optEl.appendChild(spacer);
      }

      const hasChildren = allItems.some(i => i.parentId === item.id);
      if (hasChildren) {
        const toggle = document.createElement('span');
        toggle.className = 'expand-toggle';
        toggle.innerHTML = expandedState[item.id] ? iconSvg('chevronDown', 10) : iconSvg('chevronRight', 10);
        toggle.addEventListener('click', (e) => {
          e.stopPropagation(); 
          expandedState[item.id] = !expandedState[item.id];
          renderOptions();
        });
        optEl.appendChild(toggle);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'indent-spacer';
        optEl.appendChild(spacer);
      }

      const textNode = document.createElement('span');
      textNode.className = 'custom-option-label';
      textNode.textContent = item.name;
      textNode.title = item.name;
      optEl.appendChild(textNode);
      optEl.title = item.name; // row-level tooltip so padding/edges hover too

      if (item.id === selectedId) {
        const check = document.createElement('span');
        check.className = 'custom-option-check';
        check.innerHTML = iconSvg('check', 12);
        optEl.appendChild(check);
      }

      optEl.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedId = item.id;
        setSelectedLabel(item.name);
        optionsContainer.classList.remove('show');
        if (onChange) onChange(selectedId);
        renderOptions();
      });

      optionsContainer.appendChild(optEl);
    });
  }

  let curr = allItems.find(i => i.id === selectedId);
  while (curr && curr.parentId) {
    expandedState[curr.parentId] = true;
    curr = allItems.find(i => i.id === curr.parentId);
  }
  
  if (selectedId == null && allItems.length > 0) {
    selectedId = allItems[0].id;
    setSelectedLabel(allItems[0].name);
  }

  renderOptions();

  function closeOtherDropdowns() {
    const root = container.getRootNode();
    if (root && root.querySelectorAll) {
      root.querySelectorAll('.custom-options.show').forEach(el => {
        if (!container.contains(el)) el.classList.remove('show');
      });
    }
  }

  function toggleDropdown() {
    const willOpen = !optionsContainer.classList.contains('show');
    optionsContainer.classList.toggle('show');
    if (willOpen) closeOtherDropdowns();
  }

  selectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (options.disabled) return;
    toggleDropdown();
  });

  // The trigger is a div, so Enter/Space do not synthesize a click.
  // Escape only closes the panel; stopPropagation keeps the page-level
  // Escape handler from closing the whole popup.
  selectBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (optionsContainer.classList.contains('show')) {
        e.stopPropagation();
        optionsContainer.classList.remove('show');
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (options.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      toggleDropdown();
    }
  });

  // Clicking elsewhere in the same tree closes the panel. Registered one tick
  // later because callers append the container to its host after this returns.
  setTimeout(() => {
    const root = container.getRootNode();
    if (root && root.addEventListener) {
      root.addEventListener('click', (e) => {
        if (!container.contains(e.target)) optionsContainer.classList.remove('show');
      });
    }
  }, 0);

  Object.defineProperty(container, 'value', {
    get: function() { return selectedId; },
    set: function(val) { selectedId = val; renderOptions(); }
  });

  return container;
}

// Names a custom dropdown for screen readers as "<prefix>: <current value>",
// kept current as the selection changes (see setSelectedLabel).
function setDropdownAriaPrefix(dropdownEl, prefix) {
  const trigger = dropdownEl && dropdownEl.querySelector('.custom-select');
  if (!trigger) return;
  trigger.dataset.ariaPrefix = prefix;
  const valueEl = trigger.querySelector('.custom-select-value');
  trigger.setAttribute('aria-label', `${prefix}: ${valueEl ? valueEl.textContent : ''}`);
}

// The floating "Ask AI" button appears for selections up to this many words.
// Longer selections (likely an accidental select-all) fall back to the hotkey,
// which works on any length and also opens the empty-question scratchpad.
const MAX_FLOATING_BUTTON_WORDS = 500;

// --- Implicit lookup context ---
// Captures the sentence around the selection plus the page title so the
// model can pick the right sense of ambiguous words ("bank", "java", ...).
// Best-effort by design: every failure path yields empty context, never an
// exception, and lookups behave exactly as before when nothing is captured.
// Only short selections get context — a long passage the user deliberately
// selected speaks for itself.
const IMPLICIT_CONTEXT_MAX_SELECTION_CHARS = 160;

function normalizeContextText(text) {
  return String(text || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Pure helper: locates selText inside hostText and expands outward to
// sentence boundaries (. ! ? …), capped on both sides so a pathological
// host (a whole table, a script tag) can never produce a huge "sentence".
function sentenceAround(hostText, selText, radius = 240) {
  if (!hostText || !selText) return '';
  let hay = hostText;
  let idx = hay.indexOf(selText);
  if (idx === -1) {
    // Whitespace often differs between a Selection string and textContent
    // (nested tags); compare whitespace-flattened copies instead.
    hay = hay.replace(/\s+/g, ' ');
    idx = hay.indexOf(selText.replace(/\s+/g, ' '));
  }
  if (idx === -1) return '';

  const terminators = '.!?…';
  let start = idx;
  let walked = 0;
  while (start > 0 && walked < radius && !terminators.includes(hay[start - 1])) {
    start--;
    walked++;
  }
  let end = idx + selText.length;
  walked = 0;
  while (end < hay.length && walked < radius) {
    const ch = hay[end];
    end++;
    if (terminators.includes(ch)) break; // keep the terminator itself
    walked++;
  }
  return normalizeContextText(hay.slice(start, end));
}

function extractImplicitContext(selection, selectedText) {
  const context = { sentence: '', pageTitle: '' };

  try {
    const title = normalizeContextText(document.title).slice(0, 200);
    if (title) context.pageTitle = title;
  } catch (e) {
    // Pages without a title (or an exotic environment) just send no title.
  }

  const titleOnly = () => (context.pageTitle ? context : null);
  if (!selectedText || selectedText.length > IMPLICIT_CONTEXT_MAX_SELECTION_CHARS) {
    return titleOnly();
  }

  try {
    if (!selection || selection.rangeCount === 0) return titleOnly();
    const anchor = selection.getRangeAt(0).commonAncestorContainer;
    const host = anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;
    if (!host) return titleOnly();
    const hostText = normalizeContextText(host.textContent);
    if (!hostText) return titleOnly();
    context.sentence = sentenceAround(hostText, normalizeContextText(selectedText)).slice(0, 400);
  } catch (e) {
    // Selection structures vary wildly (shadow DOM, inputs, canvases);
    // context is an enhancement, never a blocker.
  }

  return (context.sentence || context.pageTitle) ? context : null;
}

// --- Google Docs and Slides ---
// These editors draw text on a canvas and keep the selection in their own
// model, so window.getSelection() is empty there. Typing and copying go
// through an offscreen "text event target" iframe instead; a synthetic copy
// event sent to it makes the editor fill in the selected text. Untrusted
// copy events never write to the system clipboard, so the user's clipboard
// is left alone.
const GOOGLE_EDITOR_EVENT_FRAME_SELECTOR = '.docs-texteventtarget-iframe';
let googleEditorPointerDown = null;
let googleEditorLastRect = null;
const googleEditorKeyDocs = new WeakSet();

function getGoogleEditorEventFrame() {
  if (window.location.hostname !== 'docs.google.com') return null;
  return document.querySelector(GOOGLE_EDITOR_EVENT_FRAME_SELECTOR);
}

// The content script also runs inside that offscreen iframe (all_frames +
// match_about_blank). Popups opened there would be invisible, so it defers
// to the editor's top frame.
function isGoogleEditorEventFrame() {
  try {
    return !!(window.frameElement && window.frameElement.matches(GOOGLE_EDITOR_EVENT_FRAME_SELECTOR));
  } catch (e) {
    return false;
  }
}

function readGoogleEditorSelection() {
  const frame = getGoogleEditorEventFrame();
  const doc = frame && frame.contentDocument;
  if (!doc) return '';
  // Keys typed in the editor land in this iframe, not in our document;
  // listen there too so Escape still closes the top popup.
  if (!googleEditorKeyDocs.has(doc)) {
    googleEditorKeyDocs.add(doc);
    doc.addEventListener('keydown', handlePopupEscapeKey);
  }
  try {
    const clipboardData = new DataTransfer();
    const copy = new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true });
    (doc.activeElement || doc.body).dispatchEvent(copy);
    return clipboardData.getData('text/plain');
  } catch (e) {
    return '';
  }
}

// Only a drag, a double/triple click or a shift-click can change the
// selection; plain clicks (toolbar buttons, placing the caret) are skipped.
function isGoogleEditorSelectionGesture(event) {
  if (!getGoogleEditorEventFrame()) return false;
  if (event.target && event.target.closest && event.target.closest('#docs-chrome')) return false;
  if (event.detail >= 2 || event.shiftKey) return true;
  const down = googleEditorPointerDown;
  return !!down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 3;
}

// The highlight is painted on the canvas, so the pointer path stands in for
// the selection's bounds when placing the Ask AI button.
function googleEditorPointerRect(event) {
  const down = googleEditorPointerDown || { x: event.clientX, y: event.clientY };
  const left = Math.min(down.x, event.clientX);
  const right = Math.max(down.x, event.clientX);
  const top = Math.min(down.y, event.clientY) - 10;
  const bottom = Math.max(down.y, event.clientY) + 10;
  return { left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top };
}

document.addEventListener('mousedown', (event) => {
  googleEditorPointerDown = { x: event.clientX, y: event.clientY };
}, true);

// --- Main mouseup listener ---
document.addEventListener('mouseup', (event) => {
  // 1. Check for selection inside existing popups (Nested Selection) FIRST
  let selectedText = "";
  let selectionRect = null;

  let nestedImplicitContext = null;

  // Check from top-most to bottom-most
  for (let i = activePopups.length - 1; i >= 0; i--) {
    const shadowRoot = activePopups[i].container.shadowRoot;
    const selection = shadowRoot.getSelection();
    if (selection && !selection.isCollapsed) {
      const text = selection.toString().trim();
      if (text.length > 0) {
        selectedText = text;
        selectionRect = selection.getRangeAt(0).getBoundingClientRect();
        // Context is captured here, while the shadow selection still exists;
        // it is usually gone by the time the open button is clicked.
        nestedImplicitContext = extractImplicitContext(selection, text);
        break; // Found a nested selection, stop looking
      }
    }
  }

  // 2. If a nested selection was found, trigger NEW popup and ignore "click inside" blocking
  if (selectedText.length > 0) {
    const wordCount = selectedText.split(/\s+/).length;
    if (wordCount > 0 && wordCount <= MAX_FLOATING_BUTTON_WORDS) {
      // Reset flags to avoid sticking
      activePopups.forEach(p => { p.isClickInside = false; p.isInteracting = false; });
      showOpenButtonPopup(selectionRect, selectedText, nestedImplicitContext);
      return;
    }
  }

  // 3. If NO nested selection, check if we clicked inside (Interaction Blocking)
  // We want to block triggering/closing if just clicking inside a popup
  let isInteractionBlocked = false;
  for (let i = activePopups.length - 1; i >= 0; i--) {
    if (activePopups[i].isClickInside) {
      activePopups[i].isClickInside = false; // Reset for next time
      isInteractionBlocked = true;
    }
    // note: we don't strictly block on isInteracting here unless we want to lock UI during load
  }

  if (isInteractionBlocked) return;

  // The word cursor keeps a whole word selected: a click or drag moves it
  // instead of offering the Ask AI button.
  if (wordCursor.active) {
    handleWordCursorMouseUp(event);
    return;
  }

  // 4. Check main window selection
  let selection = window.getSelection();
  selectedText = selection.toString().trim();
  if (selectedText.length > 0) {
    selectionRect = selection.getRangeAt(0).getBoundingClientRect();
  } else if (isGoogleEditorSelectionGesture(event)) {
    selectedText = readGoogleEditorSelection().trim();
    selectionRect = googleEditorPointerRect(event);
    googleEditorLastRect = selectionRect;
    selection = null; // no DOM range to take the surrounding sentence from
  }
  if (selectedText.length > 0) {
    const wordCount = selectedText.split(/\s+/).length;
    if (wordCount > 0 && wordCount <= MAX_FLOATING_BUTTON_WORDS) {

      // --- NEW: Duplicate Check ---
      // If the top-most popup was opened with the SAME text, ignore this trigger.
      // This happens when clicking UI elements inside the popup (like select dropdowns) 
      // where the 'click inside' check might fail but the original page text is still selected.
      if (activePopups.length > 0) {
        const topPopup = activePopups[activePopups.length - 1];
        if (topPopup.sourceText === selectedText) {
          // It's the same selection. Assume user is interacting with existing popup.
          return;
        }
      }

      // --- NEW: Skip automatic open button in custom PDF viewer (handled manually) ---
      if (window.location.pathname.includes('custom-viewer.html')) {
        return;
      }

      showOpenButtonPopup(selectionRect, selectedText, extractImplicitContext(selection, selectedText));
    }
  } else {
    // No text selected anywhere. logic for closing is handled in mousedown (outside click)
  }
});

// --- NEW: Custom event listener for programmatic trigger from custom viewer ---
document.addEventListener('trigger-ai-popup', (e) => {
  if (e.detail && e.detail.rect && e.detail.text) {
    // The viewer's text layer lives in this document, so the selection is
    // still readable here; if it has already been cleared, no context.
    initiatePopupSequence(e.detail.rect, e.detail.text, e.detail.prompt, extractImplicitContext(window.getSelection(), e.detail.text));
  }
});

// --- Word cursor (browser full screen) ---
// While the browser is in full screen (F11) a whole word is always selected
// and the keyboard moves it: ← → by word, ↑ ↓ by line, Ctrl+← → by
// sentence. Shift with those keys grows or shrinks the selection from a
// fixed starting word, still by whole words, up to a phrase limit. Enter
// explains the selected words; Esc closes the popup, then
// turns the cursor off until full screen is entered again. It is opt-in
// (Model Settings → Word Cursor in Full Screen) because those keys belong to
// the page otherwise, and it stands down whenever focus is in a field, a
// widget, a page dialog or the popup's own controls, and while a large
// video plays. A shortcut (unassigned by default) toggles it on any page.
//
// Word boundaries come from Intl.Segmenter rather than Selection.modify:
// native word steps differ by platform (on Windows they take the trailing
// space) and the segmenter also splits languages written without spaces.
// The cursor itself is the real selection, so it looks selected, copies
// with Ctrl+C, and the Ctrl+Shift+Y shortcut reads it.
//
// Element full screen (a video or a slide deck) is not covered: there the
// page owns the keys. In browser full screen Esc reaches the page and does
// not leave full screen, so it is free to close popups and the cursor.
const WORD_CURSOR_MIN_VISIBLE_WORDS = 30;
const WORD_CURSOR_SCROLL_MARGIN = 48;
const WORD_CURSOR_MAX_SCAN_NODES = 20000;
const WORD_CURSOR_MAX_SCAN_WORDS = 5000;
const WORD_CURSOR_MAX_BLOCK_CHARS = 20000;
const WORD_CURSOR_HINT_MS = 4500;
// Holding Shift+→ repeats quickly; past this many words a phrase stops
// growing, so a whole page is never sent as one lookup by accident.
const WORD_CURSOR_MAX_PHRASE_WORDS = 60;
// Text inside these is never a stop: code, form fields, buttons, embedded
// media, and anything the page hides or makes inert.
const WORD_CURSOR_SKIP_SELECTOR = 'script, style, noscript, template, textarea, input, select, option, button, svg, math, iframe, object, embed, canvas, video, audio, [hidden], [inert]';
// Site chrome the starting word avoids; moving can still reach it.
const WORD_CURSOR_PAGE_CHROME_SELECTOR = 'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"]';
// Focus inside one of these keeps every key for the page.
const WORD_CURSOR_WIDGET_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'option', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'radiogroup', 'radio', 'slider', 'spinbutton', 'scrollbar', 'tablist', 'tab', 'tree', 'treeitem', 'treegrid', 'grid', 'gridcell', 'application']);
// Focus on one of these keeps Enter for the page, which activates it.
const WORD_CURSOR_ACTIVATABLE_SELECTOR = 'a[href], button, summary, label, [role="button"], [role="link"], [role="checkbox"], [role="switch"]';
const WORD_CURSOR_MOVES = new Set(['next', 'prev', 'up', 'down', 'nextSentence', 'prevSentence']);
const WORD_CURSOR_EXTENDS = new Set(['extendNext', 'extendPrev', 'extendDown', 'extendUp', 'extendSentenceEnd', 'extendSentenceStart']);

let wordCursorEnabledSetting = false;
const wordCursor = {
  active: false,
  manual: false,    // turned on with the shortcut rather than by full screen
  dismissed: false, // turned off with Esc; stays off until full screen is re-entered
  sel: null,        // { first, last, anchor, focus }, each word as { node, start, end };
                    // Shift moves the focus, the anchor stays where selecting began
  goalX: null,      // column kept across consecutive ↑ / ↓ presses
  popup: null,      // popup the last Enter opened
  popupSel: null,   // the words that popup explains
  swallowedCodes: new Set(), // consumed keydowns whose keypress/keyup the page must not see
  hint: null,
  hintTimer: 0
};
// Style and visibility answers last for one action (a key press, a click,
// a start) and are recomputed on the next, since pages change.
let wordCursorElementCache = new WeakMap();
let wordCursorClipCache = new WeakMap();
let wordCursorChromeCache = new WeakMap();
const wordCursorWordCache = new WeakMap();
const wordCursorSegmenters = {};
let wordCursorRecheckTimer = 0;
const wordCursorFullscreenQuery = typeof window.matchMedia === 'function'
  ? window.matchMedia('(display-mode: fullscreen)')
  : null;

function isBrowserFullscreen() {
  return !!(wordCursorFullscreenQuery && wordCursorFullscreenQuery.matches);
}

function beginWordCursorPass() {
  wordCursorElementCache = new WeakMap();
  wordCursorClipCache = new WeakMap();
  wordCursorChromeCache = new WeakMap();
}

function wordCursorFrameAllowed(manual) {
  if (!document.body || document.body.tagName !== 'BODY' || document.designMode === 'on') return false;
  // Every frame sees the full-screen media query; only the page itself
  // turns the cursor on, so a single word is selected at a time.
  if (!manual && window !== window.top) return false;
  // The PDF viewer and Google's canvas editors handle their own keys.
  if (window.location.pathname.includes('custom-viewer.html')) return false;
  if (isGoogleEditorEventFrame() || getGoogleEditorEventFrame()) return false;
  return true;
}

function wordCursorSegmenter(granularity) {
  if (granularity in wordCursorSegmenters) return wordCursorSegmenters[granularity];
  let segmenter = null;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const lang = (document.documentElement.lang || '').trim() || undefined;
    try {
      segmenter = new Intl.Segmenter(lang, { granularity });
    } catch (e) {
      segmenter = new Intl.Segmenter(undefined, { granularity }); // malformed lang attribute
    }
  }
  wordCursorSegmenters[granularity] = segmenter;
  return segmenter;
}

function wordCursorElementUsable(el) {
  const cached = wordCursorElementCache.get(el);
  if (cached !== undefined) return cached;
  let usable = !el.closest(WORD_CURSOR_SKIP_SELECTOR) && !el.isContentEditable;
  if (usable && typeof el.checkVisibility === 'function') {
    // Both option spellings: Chrome renamed checkOpacity/checkVisibilityCSS.
    usable = el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true });
  }
  if (usable) {
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible' || style.userSelect === 'none' || style.webkitUserSelect === 'none') {
      usable = false;
    } else if (style.display !== 'contents') {
      // A 1px box is a visually hidden label meant for screen readers.
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) usable = false;
    }
  }
  wordCursorElementCache.set(el, usable);
  return usable;
}

function wordCursorTextNodeUsable(node) {
  if (!node || node.nodeType !== Node.TEXT_NODE || !/\S/.test(node.data)) return false;
  const parent = node.parentElement;
  return !!parent && wordCursorElementUsable(parent);
}

function wordCursorWalker(root) {
  return document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (wordCursorTextNodeUsable(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
  });
}

// Word offsets in one text node, cached until its text changes.
function wordCursorWordsIn(node) {
  const data = node.data;
  const cached = wordCursorWordCache.get(node);
  if (cached && cached.data === data) return cached.words;
  const words = [];
  const segmenter = wordCursorSegmenter('word');
  if (segmenter) {
    for (const part of segmenter.segment(data)) {
      if (part.isWordLike) words.push({ start: part.index, end: part.index + part.segment.length });
    }
  } else {
    const pattern = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’_-]*/gu;
    let match;
    while ((match = pattern.exec(data))) words.push({ start: match.index, end: match.index + match[0].length });
  }
  wordCursorWordCache.set(node, { data, words });
  return words;
}

// Words in document order from a point onward (or backward). Text nodes the
// walker rejects are skipped; whether a word is drawn is checked by callers.
function* wordCursorWordsAfter(node, offset) {
  if (node.nodeType === Node.TEXT_NODE && wordCursorTextNodeUsable(node)) {
    for (const w of wordCursorWordsIn(node)) {
      if (w.start >= offset) yield { node, start: w.start, end: w.end };
    }
  }
  const walker = wordCursorWalker(document.body);
  walker.currentNode = node;
  let seen = 0;
  for (let n = walker.nextNode(); n && seen < WORD_CURSOR_MAX_SCAN_NODES; n = walker.nextNode(), seen++) {
    for (const w of wordCursorWordsIn(n)) yield { node: n, start: w.start, end: w.end };
  }
}

function* wordCursorWordsBefore(node, offset) {
  if (node.nodeType === Node.TEXT_NODE && wordCursorTextNodeUsable(node)) {
    const words = wordCursorWordsIn(node);
    for (let i = words.length - 1; i >= 0; i--) {
      if (words[i].end <= offset) yield { node, start: words[i].start, end: words[i].end };
    }
  }
  const walker = wordCursorWalker(document.body);
  walker.currentNode = node;
  let seen = 0;
  for (let n = walker.previousNode(); n && seen < WORD_CURSOR_MAX_SCAN_NODES; n = walker.previousNode(), seen++) {
    const words = wordCursorWordsIn(n);
    for (let i = words.length - 1; i >= 0; i--) yield { node: n, start: words[i].start, end: words[i].end };
  }
}

function wordCursorWordRect(word) {
  const range = document.createRange();
  range.setStart(word.node, word.start);
  range.setEnd(word.node, word.end);
  return range.getBoundingClientRect();
}

function wordCursorClips(el) {
  let clips = wordCursorClipCache.get(el);
  if (clips === undefined) {
    const style = getComputedStyle(el);
    clips = /hidden|clip/.test(style.overflowX) || /hidden|clip/.test(style.overflowY);
    wordCursorClipCache.set(el, clips);
  }
  return clips;
}

// The word's box if it is drawn: not collapsed, and not cut away by an
// overflow-hidden ancestor (a closed accordion, a clipped label).
function wordCursorShownRect(word) {
  if (!wordCursorTextNodeUsable(word.node)) return null;
  const rect = wordCursorWordRect(word);
  if (rect.width <= 0 || rect.height <= 0) return null;
  for (let el = word.node.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (!wordCursorClips(el)) continue;
    const box = el.getBoundingClientRect();
    const width = Math.min(rect.right, box.right) - Math.max(rect.left, box.left);
    const height = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
    if (width < 2 || height < 2) return null;
  }
  return rect;
}

function wordCursorFirstShown(words) {
  let checked = 0;
  for (const word of words) {
    if (wordCursorShownRect(word)) return word;
    if (++checked >= WORD_CURSOR_MAX_SCAN_WORDS) break;
  }
  return null;
}

function wordCursorSameWord(a, b) {
  return !!a && !!b && a.node === b.node && a.start === b.start && a.end === b.end;
}

function wordCursorSameSel(a, b) {
  return !!a && !!b && wordCursorSameWord(a.first, b.first) && wordCursorSameWord(a.last, b.last);
}

function wordCursorSelFromWord(word) {
  return { first: word, last: word, anchor: word, focus: word };
}

// Negative when word a comes before word b in the document.
function wordCursorCompare(a, b) {
  if (a.node === b.node) return a.start - b.start;
  return a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

function wordCursorSelBetween(anchor, focus) {
  const anchorFirst = wordCursorCompare(anchor, focus) <= 0;
  return { first: anchorFirst ? anchor : focus, last: anchorFirst ? focus : anchor, anchor, focus };
}

// Drawn words from the first to the last, stopping once past the limit.
function wordCursorCountWords(sel, limit) {
  if (wordCursorSameWord(sel.first, sel.last)) return 1;
  let count = 1;
  for (const word of wordCursorWordsAfter(sel.first.node, sel.first.end)) {
    if (!wordCursorShownRect(word)) continue;
    count++;
    if (count > limit || wordCursorSameWord(word, sel.last)) break;
  }
  return count;
}

// The drawn word `steps` words from `word` in a direction (or the last one
// there is).
function wordCursorStepWords(word, direction, steps) {
  let current = word;
  let taken = 0;
  const words = direction > 0 ? wordCursorWordsAfter(word.node, word.end) : wordCursorWordsBefore(word.node, word.start);
  for (const candidate of words) {
    if (taken >= steps) break;
    if (!wordCursorShownRect(candidate)) continue;
    current = candidate;
    taken++;
  }
  return current;
}

function wordCursorRangeOf(sel) {
  const range = document.createRange();
  range.setStart(sel.first.node, sel.first.start);
  range.setEnd(sel.last.node, sel.last.end);
  return range;
}

// Still on the page, still drawn, and still the same word (the text may
// have been edited or replaced since it was selected).
function wordCursorWordValid(word) {
  return !!word && word.node.isConnected && document.body.contains(word.node)
    && wordCursorTextNodeUsable(word.node)
    && wordCursorWordsIn(word.node).some(w => w.start === word.start && w.end === word.end);
}

function wordCursorSelValid(sel) {
  return !!sel && wordCursorWordValid(sel.first) && wordCursorWordValid(sel.last);
}

// The fixed or sticky element at a point, if any (a site header, a cookie
// banner); the extension's own popups and hint do not count.
function wordCursorBarAt(x, y) {
  for (let el = document.elementFromPoint(x, y); el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.hasAttribute('data-ai-word-cursor-hint') || activePopups.some(p => p.container === el)) return null;
    const position = getComputedStyle(el).position;
    if (position === 'fixed' || position === 'sticky') return el;
  }
  return null;
}

// How much of the top and bottom of the screen such bars cover. Words
// under them are on screen but hidden, so the cursor keeps clear of them.
function wordCursorViewInsets() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let top = 0;
  let bottom = 0;
  for (const fraction of [0.2, 0.5, 0.8]) {
    const topBar = wordCursorBarAt(vw * fraction, 1);
    if (topBar) {
      const rect = topBar.getBoundingClientRect();
      if (rect.top <= 2 && rect.height > 0 && rect.height < vh / 2) top = Math.max(top, rect.bottom);
    }
    const bottomBar = wordCursorBarAt(vw * fraction, vh - 2);
    if (bottomBar) {
      const rect = bottomBar.getBoundingClientRect();
      if (rect.bottom >= vh - 2 && rect.height > 0 && rect.height < vh / 2) bottom = Math.max(bottom, vh - rect.top);
    }
  }
  return { top, bottom };
}

function wordCursorSelOnScreen(sel) {
  const rect = wordCursorRangeOf(sel).getBoundingClientRect();
  const insets = wordCursorViewInsets();
  return rect.width > 0 && rect.bottom > insets.top && rect.top < window.innerHeight - insets.bottom
    && rect.right > 0 && rect.left < window.innerWidth;
}

function wordCursorSelectionIsOurs() {
  const selection = window.getSelection();
  const sel = wordCursor.sel;
  if (!selection || !sel || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  return range.startContainer === sel.first.node && range.startOffset === sel.first.start
    && range.endContainer === sel.last.node && range.endOffset === sel.last.end;
}

function wordCursorApply(sel, { scroll = true } = {}) {
  if (!sel.anchor) sel = { ...sel, anchor: sel.first, focus: sel.last };
  wordCursor.sel = sel;
  const selection = window.getSelection();
  if (!selection) return;
  try {
    selection.setBaseAndExtent(sel.first.node, sel.first.start, sel.last.node, sel.last.end);
  } catch (e) {
    return;
  }
  // The moving end stays in view, even when a phrase is taller than the screen.
  if (scroll) wordCursorScrollIntoView(wordCursorSelFromWord(sel.focus));
}

// The selected text as it reads on the page: hidden and screen-reader-only
// text inside a phrase is left out, and paragraphs stay apart.
function wordCursorSelText(sel) {
  if (sel.first.node === sel.last.node) {
    return normalizeContextText(sel.first.node.data.slice(sel.first.start, sel.last.end));
  }
  let text = sel.first.node.data.slice(sel.first.start);
  let block = wordCursorBlockFor(sel.first.node);
  const walker = wordCursorWalker(document.body);
  walker.currentNode = sel.first.node;
  let seen = 0;
  for (let n = walker.nextNode(); n && seen < WORD_CURSOR_MAX_SCAN_NODES; n = walker.nextNode(), seen++) {
    const nodeBlock = wordCursorBlockFor(n);
    if (nodeBlock !== block) {
      text += '\n';
      block = nodeBlock;
    }
    if (n === sel.last.node) {
      text += n.data.slice(0, sel.last.end);
      break;
    }
    text += n.data;
  }
  return normalizeContextText(text);
}

// Brings the words on screen with some room around them: scrollable boxes
// between the word and the page first, innermost out, then the page.
function wordCursorScrollIntoView(sel) {
  const target = () => wordCursorRangeOf(sel).getBoundingClientRect();
  for (let el = sel.first.node.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const canScrollY = el.scrollHeight > el.clientHeight + 1;
    const canScrollX = el.scrollWidth > el.clientWidth + 1;
    if (!canScrollY && !canScrollX) continue;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const rect = target();
    if (canScrollY && /auto|scroll|overlay/.test(style.overflowY)) {
      if (rect.top < box.top) el.scrollTop -= box.top - rect.top + 8;
      else if (rect.bottom > box.bottom) el.scrollTop += rect.bottom - box.bottom + 8;
    }
    if (canScrollX && /auto|scroll|overlay/.test(style.overflowX)) {
      if (rect.left < box.left) el.scrollLeft -= box.left - rect.left + 8;
      else if (rect.right > box.right) el.scrollLeft += rect.right - box.right + 8;
    }
  }
  const rect = target();
  const margin = Math.min(WORD_CURSOR_SCROLL_MARGIN, window.innerHeight / 4);
  const insets = wordCursorViewInsets();
  const clearTop = insets.top + margin;
  const clearBottom = window.innerHeight - insets.bottom - margin;
  let dy = 0;
  if (rect.top < clearTop) dy = rect.top - clearTop;
  else if (rect.bottom > clearBottom) dy = rect.bottom - clearBottom;
  let dx = 0;
  if (rect.left < 0) dx = rect.left - 16;
  else if (rect.right > window.innerWidth) dx = rect.right - window.innerWidth + 16;
  if (dy || dx) window.scrollBy({ left: dx, top: dy, behavior: 'instant' });
}

// The word on the next line down (direction 1) or up (-1) closest to the
// column the cursor started from, so a run of ↓ presses keeps its column.
function wordCursorLineNeighbor(word, direction) {
  const current = wordCursorShownRect(word) || wordCursorWordRect(word);
  const goalX = wordCursor.goalX ?? (current.left + current.right) / 2;
  const candidates = direction > 0
    ? wordCursorWordsAfter(word.node, word.end)
    : wordCursorWordsBefore(word.node, word.start);
  let line = null;
  let best = null;
  let bestDistance = Infinity;
  let scanned = 0;
  for (const candidate of candidates) {
    if (++scanned > WORD_CURSOR_MAX_SCAN_WORDS) break;
    const rect = wordCursorShownRect(candidate);
    if (!rect) continue;
    const middle = (rect.top + rect.bottom) / 2;
    if (!line) {
      // Still on the current line (or not past it yet): keep looking.
      if (direction > 0 ? middle <= current.bottom : middle >= current.top) continue;
      line = { top: rect.top, bottom: rect.bottom };
    } else if (middle < line.top || middle > line.bottom) {
      // Text runs line by line, so a word beyond the target line ends it.
      if (direction > 0 ? middle > line.bottom : middle < line.top) break;
      continue;
    }
    const distance = rect.right < goalX ? goalX - rect.right : rect.left > goalX ? rect.left - goalX : 0;
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best ? { word: best, goalX } : null;
}

// --- Sentences: a word's block (paragraph, list item, cell…) as one text ---
function wordCursorBlockFor(node) {
  for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
    const display = getComputedStyle(el).display;
    if (display && !display.startsWith('inline') && display !== 'contents' && !display.startsWith('ruby')) return el;
  }
  return document.body;
}

function wordCursorBlockText(block) {
  const parts = [];
  let text = '';
  const walker = wordCursorWalker(block);
  for (let n = walker.nextNode(); n && text.length < WORD_CURSOR_MAX_BLOCK_CHARS; n = walker.nextNode()) {
    parts.push({ node: n, offset: text.length });
    text += n.data;
  }
  return { text, parts };
}

function wordCursorSentenceStarts(text) {
  const segmenter = wordCursorSegmenter('sentence');
  if (segmenter) return Array.from(segmenter.segment(text), part => part.index);
  const starts = [0];
  const pattern = /[.!?…]+["'”’)\]]*\s+/g;
  let match;
  while ((match = pattern.exec(text))) starts.push(match.index + match[0].length);
  return starts;
}

// Where a word sits in its block's text, and which sentence holds it.
function wordCursorSentenceInfo(word) {
  const { text, parts } = wordCursorBlockText(wordCursorBlockFor(word.node));
  const part = parts.find(p => p.node === word.node);
  if (!part) return null;
  const index = part.offset + word.start;
  const starts = wordCursorSentenceStarts(text);
  let sentence = 0;
  for (let i = 0; i < starts.length && starts[i] <= index; i++) sentence = i;
  return { text, parts, index, starts, sentence };
}

function wordCursorSentenceFirstWord(info, sentence) {
  const target = info.starts[sentence];
  let part = info.parts[0];
  for (const p of info.parts) {
    if (p.offset <= target) part = p;
    else break;
  }
  return wordCursorFirstShown(wordCursorWordsAfter(part.node, Math.min(target - part.offset, part.node.data.length)));
}

function wordCursorNextSentenceWord(word) {
  const info = wordCursorSentenceInfo(word);
  if (info && info.sentence + 1 < info.starts.length) {
    const next = wordCursorSentenceFirstWord(info, info.sentence + 1);
    if (next) return next;
  }
  // The block's last sentence: go on to the first word after the block.
  const lastNode = info && info.parts.length ? info.parts[info.parts.length - 1].node : word.node;
  return wordCursorFirstShown(wordCursorWordsAfter(lastNode, lastNode.data.length));
}

// Like Ctrl+← in an editor: the start of this sentence, or the previous
// sentence when already at the start.
function wordCursorPrevSentenceWord(word) {
  const info = wordCursorSentenceInfo(word);
  if (info) {
    const start = wordCursorSentenceFirstWord(info, info.sentence);
    if (start && !wordCursorSameWord(start, word)) return start;
  }
  const previous = wordCursorFirstShown(wordCursorWordsBefore(word.node, word.start));
  if (!previous) return null;
  const previousInfo = wordCursorSentenceInfo(previous);
  return (previousInfo && wordCursorSentenceFirstWord(previousInfo, previousInfo.sentence)) || previous;
}

function wordCursorSentenceLastWord(info, sentence) {
  const end = sentence + 1 < info.starts.length ? info.starts[sentence + 1] : info.text.length;
  let part = info.parts[0];
  for (const p of info.parts) {
    if (p.offset < end) part = p;
    else break;
  }
  return wordCursorFirstShown(wordCursorWordsBefore(part.node, Math.min(end - part.offset, part.node.data.length)));
}

// Like Ctrl+Shift+→ in an editor: the last word of this sentence, or of the
// next sentence when already there.
function wordCursorSentenceEndWord(word) {
  const info = wordCursorSentenceInfo(word);
  if (info) {
    const last = wordCursorSentenceLastWord(info, info.sentence);
    if (last && wordCursorCompare(last, word) > 0) return last;
  }
  const next = wordCursorNextSentenceWord(word);
  if (!next) return null;
  const nextInfo = wordCursorSentenceInfo(next);
  return (nextInfo && wordCursorSentenceLastWord(nextInfo, nextInfo.sentence)) || next;
}

// The exact sentence holding the selection, so the model sees the right
// occurrence even when the word appears more than once in the paragraph.
function wordCursorContext(sel, text) {
  const context = { sentence: '', pageTitle: '' };
  try {
    context.pageTitle = normalizeContextText(document.title).slice(0, 200);
  } catch (e) {
    // No title: send none.
  }
  if (text.length <= IMPLICIT_CONTEXT_MAX_SELECTION_CHARS) {
    try {
      const info = wordCursorSentenceInfo(sel.first);
      if (info) {
        const start = info.starts[info.sentence];
        const end = info.sentence + 1 < info.starts.length ? info.starts[info.sentence + 1] : info.text.length;
        let sentence = normalizeContextText(info.text.slice(start, end));
        if (sentence.length > 400) {
          sentence = normalizeContextText(info.text.slice(Math.max(start, info.index - 200), Math.min(end, info.index + 200)));
        }
        context.sentence = sentence.slice(0, 400);
      }
    } catch (e) {
      // Context is an enhancement; the lookup goes ahead without it.
    }
  }
  return (context.sentence || context.pageTitle) ? context : null;
}

function wordCursorInPageChrome(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  const cached = wordCursorChromeCache.get(el);
  if (cached !== undefined) return cached;
  let result = el.matches(WORD_CURSOR_PAGE_CHROME_SELECTOR);
  if (!result) {
    const position = getComputedStyle(el).position;
    result = position === 'fixed' || position === 'sticky';
  }
  if (!result) result = wordCursorInPageChrome(el.parentElement);
  wordCursorChromeCache.set(el, result);
  return result;
}

// The first word fully on screen, preferring the page's main content over
// its navigation and fixed bars.
function wordCursorFirstVisibleWord() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const insets = wordCursorViewInsets();
  const nodeRange = document.createRange();
  const scan = (root, avoidChrome) => {
    const walker = wordCursorWalker(root);
    let seen = 0;
    for (let n = walker.nextNode(); n && seen < WORD_CURSOR_MAX_SCAN_NODES; n = walker.nextNode(), seen++) {
      nodeRange.selectNodeContents(n);
      const box = nodeRange.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= vh || box.right <= 0 || box.left >= vw) continue;
      if (avoidChrome && wordCursorInPageChrome(n.parentElement)) continue;
      for (const w of wordCursorWordsIn(n)) {
        const word = { node: n, start: w.start, end: w.end };
        const rect = wordCursorShownRect(word);
        if (rect && rect.top >= insets.top && rect.bottom <= vh - insets.bottom && rect.left >= 0 && rect.right <= vw) return word;
      }
    }
    return null;
  };
  const main = document.querySelector('main, [role="main"]') || document.querySelector('article');
  return (main && scan(main, true)) || scan(document.body, true) || scan(document.body, false);
}

// Enough words on screen to be reading, so a video page or a game with a
// few labels is left alone.
function wordCursorHasReadableText() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const nodeRange = document.createRange();
  const walker = wordCursorWalker(document.body);
  let count = 0;
  let seen = 0;
  for (let n = walker.nextNode(); n && seen < WORD_CURSOR_MAX_SCAN_NODES; n = walker.nextNode(), seen++) {
    nodeRange.selectNodeContents(n);
    const box = nodeRange.getBoundingClientRect();
    if (box.width === 0 || box.bottom <= 0 || box.top >= vh || box.right <= 0 || box.left >= vw) continue;
    count += wordCursorWordsIn(n).length;
    if (count >= WORD_CURSOR_MIN_VISIBLE_WORDS) return true;
  }
  return false;
}

// A playing video covering a quarter of the screen owns the arrow keys
// (seek, volume) and Enter.
function wordCursorLargeVideoPlaying() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (const video of document.getElementsByTagName('video')) {
    if (video.paused || video.ended) continue;
    const rect = video.getBoundingClientRect();
    const width = Math.min(rect.right, vw) - Math.max(rect.left, 0);
    const height = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
    if (width > 0 && height > 0 && width * height >= vw * vh * 0.25) return true;
  }
  return false;
}

// Focus can sit inside a shadow root: the popup's own question box is one.
function wordCursorDeepActiveElement() {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

// True when the key or click belongs to something else: a field, a widget,
// a page dialog, or (for Enter) the link or button that has focus. The
// popup's question box and dropdowns count as a field and a widget, so
// typing there, Enter to send and Esc to leave the box all work as before.
function wordCursorShouldStandDown(kind) {
  if (document.fullscreenElement) return true;
  const el = wordCursorDeepActiveElement();
  if (el && el !== document.body && el !== document.documentElement) {
    if (el.isContentEditable || el.matches('input, textarea, select')) return true;
    for (let n = el; n; n = n.parentElement || (n.getRootNode().host || null)) {
      const role = n.getAttribute && n.getAttribute('role');
      if (role && WORD_CURSOR_WIDGET_ROLES.has(role)) return true;
    }
    if (el.closest('dialog[open], [aria-modal="true"]')) return true;
    if (kind === 'explain' && el.closest(WORD_CURSOR_ACTIVATABLE_SELECTOR)) return true;
  }
  if ((kind === 'move' || kind === 'explain') && wordCursorLargeVideoPlaying()) return true;
  return false;
}

// After the cursor moves, Enter should explain the word rather than click
// a link or popup button left focused by an earlier click.
function wordCursorReleaseFocus() {
  const el = wordCursorDeepActiveElement();
  if (el && el !== document.body && el.closest && el.closest(WORD_CURSOR_ACTIVATABLE_SELECTOR) && typeof el.blur === 'function') {
    el.blur();
  }
}

function wordCursorKeyAction(event) {
  const key = event.key;
  if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowUp' || key === 'ArrowDown') {
    // Shift grows or shrinks by whole words; the browser's own Shift+arrow
    // would select letter by letter, so none of these reach it.
    if (event.shiftKey) {
      if (event.ctrlKey) {
        if (key === 'ArrowRight') return 'extendSentenceEnd';
        if (key === 'ArrowLeft') return 'extendSentenceStart';
        return 'swallow';
      }
      return { ArrowRight: 'extendNext', ArrowLeft: 'extendPrev', ArrowDown: 'extendDown', ArrowUp: 'extendUp' }[key];
    }
    if (event.ctrlKey) {
      if (key === 'ArrowRight') return 'nextSentence';
      if (key === 'ArrowLeft') return 'prevSentence';
      return null; // Ctrl+↑ / Ctrl+↓ stay with the page
    }
    return { ArrowRight: 'next', ArrowLeft: 'prev', ArrowDown: 'down', ArrowUp: 'up' }[key];
  }
  if ((key === 'Home' || key === 'End') && event.shiftKey) return 'swallow';
  if (event.ctrlKey || event.shiftKey) return null;
  if (key === 'Enter') return 'explain';
  if (key === 'Escape') return 'escape';
  return null;
}

function handleWordCursorKeydown(event) {
  const code = event.code || event.key;
  // A keyup that never arrived (focus left the window) must not leave its
  // key marked: this press decides afresh.
  wordCursor.swallowedCodes.delete(code);
  if (!wordCursor.active || event.isComposing || event.keyCode === 229) return;
  // Alt+← is Back, and Meta combinations belong to the system.
  if (event.altKey || event.metaKey) return;
  const action = wordCursorKeyAction(event);
  if (!action) return;
  if (wordCursorShouldStandDown(WORD_CURSOR_MOVES.has(action) || WORD_CURSOR_EXTENDS.has(action) ? 'move' : action)) return;

  // Consumed in the capture phase, so neither the page nor the popup's own
  // Escape handler also acts on this press.
  event.preventDefault();
  event.stopImmediatePropagation();
  wordCursor.swallowedCodes.add(code);

  if (action === 'swallow') return;
  if (action === 'escape') {
    if (!event.repeat) wordCursorEscape(); // holding Esc must not run through popups and the cursor
    return;
  }
  beginWordCursorPass();
  if (action === 'explain') {
    if (!event.repeat) explainWordCursorSelection();
    return;
  }
  if (WORD_CURSOR_EXTENDS.has(action)) extendWordCursor(action);
  else moveWordCursor(action);
}

function swallowWordCursorKeyEcho(event) {
  const code = event.code || event.key;
  if (!wordCursor.swallowedCodes.has(code)) return;
  if (event.type === 'keyup') wordCursor.swallowedCodes.delete(code);
  event.preventDefault();
  event.stopImmediatePropagation();
}

// One action per press: close the top popup if there is one, otherwise
// turn the cursor off.
function wordCursorEscape() {
  for (let i = activePopups.length - 1; i >= 0; i--) {
    if (!activePopups[i].isPinned) {
      removePopupInstance(activePopups[i]);
      return;
    }
  }
  stopWordCursor({ dismiss: true, announce: true });
}

function moveWordCursor(action) {
  const sel = wordCursor.sel;
  // The word was removed, hidden, or scrolled away: start again from the
  // top of the screen instead of jumping back to it.
  if (!wordCursorSelValid(sel) || !wordCursorSelOnScreen(sel)) {
    wordCursor.goalX = null;
    const first = wordCursorFirstVisibleWord();
    if (first) wordCursorApply(wordCursorSelFromWord(first));
    return;
  }
  let target = null;
  let goalX = null;
  if (action === 'next') {
    target = wordCursorFirstShown(wordCursorWordsAfter(sel.last.node, sel.last.end));
  } else if (action === 'prev') {
    target = wordCursorFirstShown(wordCursorWordsBefore(sel.first.node, sel.first.start));
  } else if (action === 'down' || action === 'up') {
    const found = action === 'down' ? wordCursorLineNeighbor(sel.last, 1) : wordCursorLineNeighbor(sel.first, -1);
    if (found) {
      target = found.word;
      goalX = found.goalX;
    } else {
      goalX = wordCursor.goalX;
    }
  } else if (action === 'nextSentence') {
    target = wordCursorNextSentenceWord(sel.last);
  } else if (action === 'prevSentence') {
    target = wordCursorPrevSentenceWord(sel.first);
  }
  wordCursor.goalX = goalX;
  wordCursorReleaseFocus();
  // At either end of the text the word stays put, and stays selected.
  wordCursorApply(target ? wordCursorSelFromWord(target) : sel);
}

// Shift moves only the focus end; the anchor (where selecting began) stays,
// so going back past it grows the selection the other way.
function extendWordCursor(action) {
  const sel = wordCursor.sel;
  if (!wordCursorSelValid(sel) || !wordCursorSelOnScreen(sel)) {
    moveWordCursor('next'); // gone or scrolled away: restart at the top of the screen
    return;
  }
  const anchor = sel.anchor || sel.first;
  const focus = sel.focus || sel.last;
  let target = null;
  let goalX = null;
  if (action === 'extendNext') {
    target = wordCursorFirstShown(wordCursorWordsAfter(focus.node, focus.end));
  } else if (action === 'extendPrev') {
    target = wordCursorFirstShown(wordCursorWordsBefore(focus.node, focus.start));
  } else if (action === 'extendDown' || action === 'extendUp') {
    const found = wordCursorLineNeighbor(focus, action === 'extendDown' ? 1 : -1);
    if (found) {
      target = found.word;
      goalX = found.goalX;
    } else {
      goalX = wordCursor.goalX;
    }
  } else if (action === 'extendSentenceEnd') {
    target = wordCursorSentenceEndWord(focus);
  } else if (action === 'extendSentenceStart') {
    target = wordCursorPrevSentenceWord(focus);
  }
  wordCursor.goalX = goalX;
  wordCursorReleaseFocus();
  if (!target) {
    wordCursorApply(sel);
    return;
  }
  let next = wordCursorSelBetween(anchor, target);
  const growing = wordCursorCompare(next.first, sel.first) < 0 || wordCursorCompare(next.last, sel.last) > 0;
  if (growing && wordCursorCountWords(next, WORD_CURSOR_MAX_PHRASE_WORDS) > WORD_CURSOR_MAX_PHRASE_WORDS) {
    showWordCursorHint(`Selection limit: ${WORD_CURSOR_MAX_PHRASE_WORDS} words`, []);
    if (wordCursorCountWords(sel, WORD_CURSOR_MAX_PHRASE_WORDS) >= WORD_CURSOR_MAX_PHRASE_WORDS) {
      wordCursorApply(sel);
      return;
    }
    // A line or sentence jump past the limit stops at it.
    const direction = wordCursorCompare(anchor, target) <= 0 ? 1 : -1;
    next = wordCursorSelBetween(anchor, wordCursorStepWords(anchor, direction, WORD_CURSOR_MAX_PHRASE_WORDS - 1));
  }
  wordCursorApply(next);
}

function explainWordCursorSelection() {
  const sel = wordCursor.sel;
  if (!wordCursorSelValid(sel)) {
    // The word is gone; select a fresh one rather than explain nothing.
    const first = wordCursorFirstVisibleWord();
    if (first) wordCursorApply(wordCursorSelFromWord(first));
    return;
  }
  wordCursorApply(sel, { scroll: false }); // put it back if the page cleared it
  const range = wordCursorRangeOf(sel);
  const text = wordCursorSelText(sel);
  if (!text) return;
  const open = wordCursor.popup && activePopups.includes(wordCursor.popup) ? wordCursor.popup : null;
  // Already explaining these words: leave that popup alone (no repeat
  // request, and Enter never closes anything).
  if (open && wordCursorSameSel(wordCursor.popupSel, sel)) return;
  // Stepping through words replaces the previous answer instead of stacking
  // cards; a pinned popup stays.
  if (open && !open.isPinned) removePopupInstance(open);
  wordCursor.popup = initiatePopupSequence(range.getBoundingClientRect(), text, undefined, wordCursorContext(sel, text)) || null;
  wordCursor.popupSel = sel;
}

// --- Clicks: snap to whole words ---
// The first word at or after a selection boundary (forward), or the last
// word at or before it; a boundary inside a word takes that whole word.
function wordCursorSnapBoundary(container, offset, forward) {
  if (container.nodeType === Node.TEXT_NODE) {
    if (wordCursorTextNodeUsable(container)) {
      const inside = wordCursorWordsIn(container).find(w => w.start < offset && offset < w.end);
      if (inside) {
        const word = { node: container, start: inside.start, end: inside.end };
        if (wordCursorShownRect(word)) return word;
      }
    }
    return wordCursorFirstShown(forward ? wordCursorWordsAfter(container, offset) : wordCursorWordsBefore(container, offset));
  }
  if (forward) {
    let node = container.childNodes[offset];
    if (!node) {
      // After the element's last child: continue past its content.
      node = container;
      while (node.lastChild) node = node.lastChild;
      return wordCursorFirstShown(wordCursorWordsAfter(node, node.nodeType === Node.TEXT_NODE ? node.data.length : 0));
    }
    return wordCursorFirstShown(wordCursorWordsAfter(node, 0));
  }
  const before = offset > 0 ? container.childNodes[offset - 1] : null;
  if (!before) return wordCursorFirstShown(wordCursorWordsBefore(container, 0));
  let node = before;
  while (node.lastChild) node = node.lastChild;
  return wordCursorFirstShown(wordCursorWordsBefore(node, node.nodeType === Node.TEXT_NODE ? node.data.length : 0));
}

function wordCursorSnapRange(range) {
  const first = wordCursorSnapBoundary(range.startContainer, range.startOffset, true);
  const last = wordCursorSnapBoundary(range.endContainer, range.endOffset, false);
  if (!first || !last) return null;
  const check = document.createRange();
  check.setStart(first.node, first.start);
  check.setEnd(last.node, last.end); // an end before the start collapses the range
  return check.collapsed ? null : { first, last, anchor: first, focus: last };
}

function wordCursorWordAtPoint(x, y) {
  let node = null;
  let offset = 0;
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    if (position) {
      node = position.offsetNode;
      offset = position.offset;
    }
  } else if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(x, y);
    if (range) {
      node = range.startContainer;
      offset = range.startOffset;
    }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || !document.body.contains(node) || !wordCursorTextNodeUsable(node)) return null;
  for (const w of wordCursorWordsIn(node)) {
    if (w.start > offset) break;
    if (w.end < offset) continue;
    // The caret lands on the nearest text even for a click in empty space,
    // so the word must actually be under the pointer.
    const word = { node, start: w.start, end: w.end };
    const rect = wordCursorShownRect(word);
    if (rect && x >= rect.left - 2 && x <= rect.right + 2 && y >= rect.top - 2 && y <= rect.bottom + 2) return word;
  }
  return null;
}

function handleWordCursorMouseUp(event) {
  if (event.button !== 0 || wordCursorShouldStandDown('mouse')) return;
  beginWordCursorPass();
  wordCursor.goalX = null;
  const selection = window.getSelection();
  let next = null;
  const clicked = event.shiftKey ? wordCursorWordAtPoint(event.clientX, event.clientY) : null;
  if (clicked && wordCursorSelValid(wordCursor.sel)) {
    // Shift+click: select from where selecting began to the clicked word.
    // (The browser's own Shift+click would start from the edge of the old
    // selection and could leave the first word out.)
    next = wordCursorSelBetween(wordCursor.sel.anchor || wordCursor.sel.first, clicked);
  } else if (selection && selection.rangeCount > 0 && !selection.isCollapsed && !wordCursorSelectionIsOurs()) {
    // A drag or double-click: widen to whole words. Pressing on a link (or
    // anything draggable) leaves the old selection in place, so an
    // unchanged selection means a plain click and is handled below.
    const range = selection.getRangeAt(0);
    if (document.body.contains(range.commonAncestorContainer)) {
      next = wordCursorSnapRange(range);
      // A drag from right to left keeps its starting word as the anchor.
      const backward = !(selection.anchorNode === range.startContainer && selection.anchorOffset === range.startOffset);
      if (next && backward) next = { ...next, anchor: next.last, focus: next.first };
    }
  } else {
    const word = wordCursorWordAtPoint(event.clientX, event.clientY);
    if (word) next = wordCursorSelFromWord(word);
  }
  // Nothing readable under the pointer: the current word stays selected.
  if (!next && wordCursorSelValid(wordCursor.sel)) next = wordCursor.sel;
  if (next) wordCursorApply(next, { scroll: false });
}

// --- Turning it on and off ---
function startWordCursor(manual) {
  beginWordCursorPass();
  let start = null;
  // A selection the user already made becomes the first stop.
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
    const range = selection.getRangeAt(0);
    if (document.body.contains(range.commonAncestorContainer)) {
      const snapped = wordCursorSnapRange(range);
      if (snapped && wordCursorSelOnScreen(snapped)) start = snapped;
    }
  }
  if (!start) {
    const word = wordCursorFirstVisibleWord();
    if (word) start = wordCursorSelFromWord(word);
  }
  if (!start) return false;
  wordCursor.active = true;
  wordCursor.manual = manual;
  wordCursor.goalX = null;
  wordCursorApply(start, { scroll: false });
  showWordCursorHint('Word cursor', [['← →', 'word'], ['↑ ↓', 'line'], ['Ctrl+← →', 'sentence'], ['Shift+arrows', 'select more'], ['Enter', 'explain'], ['Esc', 'exit']]);
  return true;
}

function stopWordCursor({ dismiss = false, announce = false } = {}) {
  if (!wordCursor.active) return;
  if (wordCursorSelectionIsOurs()) window.getSelection().removeAllRanges();
  wordCursor.active = false;
  wordCursor.manual = false;
  wordCursor.sel = null;
  wordCursor.goalX = null;
  if (dismiss) wordCursor.dismissed = true;
  if (announce) {
    const note = isBrowserFullscreen() && wordCursorEnabledSetting ? 'Back the next time you enter full screen' : '';
    showWordCursorHint('Word cursor off', [], note);
  } else {
    hideWordCursorHint();
  }
}

function hideWordCursorHint() {
  clearTimeout(wordCursor.hintTimer);
  if (wordCursor.hint) wordCursor.hint.remove();
  wordCursor.hint = null;
}

// A short status pill at the bottom of the screen. It is dark in every
// theme, like the popup's toast, and solid so forced dark modes leave it be.
function showWordCursorHint(title, keys, note) {
  hideWordCursorHint();
  ensurePopupFontsInjected();
  const host = document.createElement('div');
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.zIndex = String(baseZIndex + 1000);
  host.style.pointerEvents = 'none';
  host.setAttribute('data-ai-word-cursor-hint', '');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .hint {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
      box-sizing: border-box; max-width: calc(100vw - 32px);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 14px;
      padding: 10px 18px; border-radius: 14px;
      background: #0b1220; color: #f1f5f9; border: 1px solid #334155;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
      font: 13px/1.4 'Google Sans', 'Segoe UI', system-ui, sans-serif;
      animation: word-cursor-hint-in 160ms ease-out;
    }
    strong { font-weight: 600; color: #5eead4; }
    .note { color: #cbd5e1; }
    kbd {
      font: inherit; font-weight: 600; padding: 1px 6px; border-radius: 5px;
      background: #1e293b; border: 1px solid #475569; color: #f8fafc;
    }
    @keyframes word-cursor-hint-in { from { opacity: 0; transform: translate(-50%, 6px); } }
    @media (prefers-reduced-motion: reduce) { .hint { animation: none; } }
  `;
  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.setAttribute('role', 'status');
  const heading = document.createElement('strong');
  heading.textContent = title;
  hint.appendChild(heading);
  keys.forEach(([key, label]) => {
    const item = document.createElement('span');
    const kbd = document.createElement('kbd');
    kbd.textContent = key;
    item.append(kbd, ` ${label}`);
    hint.appendChild(item);
  });
  if (note) {
    const noteEl = document.createElement('span');
    noteEl.className = 'note';
    noteEl.textContent = note;
    hint.appendChild(noteEl);
  }
  shadow.append(style, hint);
  document.documentElement.appendChild(host);
  wordCursor.hint = host;
  wordCursor.hintTimer = setTimeout(hideWordCursorHint, WORD_CURSOR_HINT_MS);
}

// Follows the full-screen state: on when the browser enters full screen
// (setting on, enough text, no big video playing), off when it leaves.
function syncWordCursorWithFullscreen() {
  const browserFullscreen = isBrowserFullscreen();
  if (!browserFullscreen) wordCursor.dismissed = false;
  if (!browserFullscreen || document.fullscreenElement) {
    if (wordCursor.active && !wordCursor.manual) stopWordCursor();
    return;
  }
  if (wordCursor.active || wordCursor.dismissed || !wordCursorEnabledSetting) return;
  if (document.visibilityState === 'hidden' || !wordCursorFrameAllowed(false)) return;
  beginWordCursorPass();
  if (wordCursorLargeVideoPlaying() || !wordCursorHasReadableText()) return;
  startWordCursor(false);
}

// A page that had too little text or a playing video when full screen
// began gets another look after scrolling or pausing, when it finishes
// loading, and a few times in the first seconds (text that arrives late).
function scheduleWordCursorRecheck() {
  if (wordCursor.active || wordCursor.dismissed || !wordCursorEnabledSetting || !isBrowserFullscreen()) return;
  clearTimeout(wordCursorRecheckTimer);
  wordCursorRecheckTimer = setTimeout(syncWordCursorWithFullscreen, 400);
}

function wordCursorRecheckSoon() {
  [1000, 2500, 5000].forEach(ms => setTimeout(scheduleWordCursorRecheck, ms));
}

function handleWordCursorFullscreenChange() {
  syncWordCursorWithFullscreen();
  wordCursorRecheckSoon();
}

chrome.storage.sync.get({ wordCursorInFullscreen: false }, (data) => {
  wordCursorEnabledSetting = !!(data && data.wordCursorInFullscreen);
  syncWordCursorWithFullscreen();
  wordCursorRecheckSoon();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !changes.wordCursorInFullscreen) return;
  wordCursorEnabledSetting = !!changes.wordCursorInFullscreen.newValue;
  if (!wordCursorEnabledSetting) {
    if (wordCursor.active && !wordCursor.manual) stopWordCursor();
  } else {
    syncWordCursorWithFullscreen();
  }
});

// The "Toggle word cursor" shortcut works on any page, full screen or not.
chrome.runtime.onMessage.addListener((request) => {
  if (!request || request.type !== 'toggleWordCursor' || !shouldHandleHotkeyInThisFrame()) return;
  if (wordCursor.active) {
    stopWordCursor({ dismiss: isBrowserFullscreen(), announce: true });
  } else if (wordCursorFrameAllowed(true)) {
    wordCursor.dismissed = false;
    if (!startWordCursor(true)) showWordCursorHint('Word cursor: no text on screen to select', []);
  }
});

if (wordCursorFullscreenQuery && typeof wordCursorFullscreenQuery.addEventListener === 'function') {
  wordCursorFullscreenQuery.addEventListener('change', handleWordCursorFullscreenChange);
}
document.addEventListener('fullscreenchange', handleWordCursorFullscreenChange);
window.addEventListener('load', scheduleWordCursorRecheck);
document.addEventListener('visibilitychange', syncWordCursorWithFullscreen);
document.addEventListener('scroll', scheduleWordCursorRecheck, { capture: true, passive: true });
document.addEventListener('pause', scheduleWordCursorRecheck, true);
window.addEventListener('keydown', handleWordCursorKeydown, true);
window.addEventListener('keyup', swallowWordCursorKeyEcho, true);
window.addEventListener('keypress', swallowWordCursorKeyEcho, true);

// --- Saved words on pages ---
// Words and phrases already in the user's lists get a dotted underline
// wherever they appear, and hovering one shows the saved meaning with no
// request to the model. The marks are CSS custom highlights (StaticRanges
// painted through ::highlight()), so the page's DOM is never changed and
// frameworks, copying and selecting behave as before. The worker keeps a
// compact index of the saved words (savedWordIndex); the history itself is
// read only when a card is about to show. A phrase is matched within one
// text node, so "Silicon <b>Valley</b>" is not marked.
const SAVED_MARK_HIGHLIGHT = 'ai-infopedia-saved-word';
const SAVED_MARK_MAX_TERM_WORDS = 6;
const SAVED_MARK_MAX_TERM_CHARS = 80;
const SAVED_MARK_MAX_RANGES = 2000;     // marks in one document
const SAVED_MARK_MAX_NODES = 50000;     // text nodes looked at per scan
const SAVED_MARK_MAX_NODE_CHARS = 50000;
const SAVED_MARK_SLICE_MS = 8;
const SAVED_MARK_MUTATION_DELAY_MS = 500;
const SAVED_MARK_SHOW_DELAY_MS = 300;
const SAVED_MARK_HIDE_DELAY_MS = 300;
const SAVED_MARK_CARD_MEANINGS = 2;
const SAVED_MARK_CARD_DEFINITION_CHARS = 600;
// Fields, editors, code, and text that is not drawn as page text.
const SAVED_MARK_SKIP_TAGS = new Set(['HEAD', 'TITLE', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT',
  'SELECT', 'OPTION', 'BUTTON', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO', 'CODE', 'PRE', 'KBD', 'SAMP',
  'svg', 'math', 'SVG', 'MATH']);
// Scripts written without spaces between words: a term in them needs no
// word boundary.
const SAVED_MARK_NO_SPACE_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const SAVED_MARK_WORD_RE = /[\p{L}\p{N}\p{M}]/u;
const SAVED_MARK_COMBINING_RE = /\p{M}/u;
const SAVED_MARK_SPACE_RE = /\s/u;

const savedMarks = {
  setting: false,
  words: null,          // the worker's index; null until read
  indexLoading: false,
  indexVersion: 0,
  indexRequested: false,
  terms: [],            // eligible term keys, sorted
  trie: null,
  running: false,
  highlight: null,
  style: null,
  observer: null,
  hits: new Map(),      // text node -> [{ start, end, key, range }]
  count: 0,
  roots: [],            // nodes waiting to be scanned
  walker: null,
  scanTimer: 0,
  scannedNodes: 0,
  dirty: new Set(),     // nodes added or changed since the last flush
  prune: false,         // nodes were removed since the last flush
  mutationTimer: 0,
  flushOnVisible: false,
  details: null,        // Promise of Map: term key -> saved entries
  pointer: null,
  pointerFrame: 0,
  pending: null,        // { node, hit, range } the pointer rests on
  showTimer: 0,
  showToken: 0,
  hideTimer: 0,
  card: null            // { host, node, hit }
};
const savedMarkClassCache = new Map();

// 0: not part of a word; 1: part of a word; 2: a letter of a script
// written without spaces (never needs a boundary).
function savedMarkCharClass(cp) {
  if (cp < 128) return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 65 && cp <= 90) ? 1 : 0;
  let cls = savedMarkClassCache.get(cp);
  if (cls === undefined) {
    const ch = String.fromCodePoint(cp);
    cls = SAVED_MARK_NO_SPACE_RE.test(ch) ? 2 : SAVED_MARK_WORD_RE.test(ch) ? 1 : 0;
    if (savedMarkClassCache.size < 10000) savedMarkClassCache.set(cp, cls);
  }
  return cls;
}

function savedMarkCodePointBefore(text, index) {
  const unit = text.charCodeAt(index - 1);
  if (unit >= 0xdc00 && unit <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.codePointAt(index - 2);
  }
  return unit;
}

// Lowercased NFKC text with each run of whitespace turned into one space
// (none at the start), and map: for each code unit of the result, the
// offset in the original text it came from, plus the original length at the
// end. A character and the combining marks after it are normalized
// together, so "e" + U+0301 matches "é". NFKC and lowercasing can change
// the length ("ﬁ" -> "fi"); the map keeps offsets in the original text.
// Saved Word Recognition compares words the same way (normalizeSavedWord).
function savedMarkNormalize(text) {
  let out = '';
  const map = [];
  let space = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const code = text.charCodeAt(i);
    if (code < 128) {
      if (code === 32 || (code >= 9 && code <= 13)) {
        if (!space && out.length) {
          out += ' ';
          map.push(i);
        }
        space = true;
        i++;
        continue;
      }
      // Combining marks start at U+0300.
      if (i + 1 >= n || text.charCodeAt(i + 1) < 0x300) {
        out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text[i];
        map.push(i);
        space = false;
        i++;
        continue;
      }
    }
    const cp = text.codePointAt(i);
    let j = i + (cp > 0xffff ? 2 : 1);
    if (SAVED_MARK_SPACE_RE.test(text.slice(i, j))) {
      if (!space && out.length) {
        out += ' ';
        map.push(i);
      }
      space = true;
      i = j;
      continue;
    }
    while (j < n) {
      const next = text.codePointAt(j);
      if (next < 0x300 || !SAVED_MARK_COMBINING_RE.test(String.fromCodePoint(next))) break;
      j += next > 0xffff ? 2 : 1;
    }
    const piece = text.slice(i, j).normalize('NFKC').toLowerCase();
    for (let k = 0; k < piece.length; k++) map.push(i);
    out += piece;
    space = false;
    i = j;
  }
  map.push(n);
  return { text: out, map };
}

// The original offset where a match ending at normalized index `end` stops.
// When the match ends inside the expansion of one character, the whole
// character is included.
function savedMarkOriginalEnd(map, end) {
  let k = end;
  while (k < map.length - 1 && map[k] === map[end - 1]) k++;
  return map[k];
}

// The normalized form a saved word is matched by, or '' when it should not
// be marked: follow-up turns (saved as "word: question"), whole questions
// and clips longer than a phrase, and lone letters or digits.
function savedMarkTermKey(word) {
  if (typeof word !== 'string') return '';
  const key = savedMarkNormalize(word).text.trim();
  if (!key || key.length > SAVED_MARK_MAX_TERM_CHARS) return '';
  if (key.includes(': ') || key.split(' ').length > SAVED_MARK_MAX_TERM_WORDS) return '';
  let letters = 0;
  let noSpaceScript = false;
  let length = 0;
  for (const ch of key) {
    const cls = savedMarkCharClass(ch.codePointAt(0));
    if (cls) letters++;
    if (cls === 2) noSpaceScript = true;
    length++;
  }
  // "C++" is a term; a lone "a" or "I" would mark half the page.
  if (!letters || (length < 2 && !noSpaceScript)) return '';
  return key;
}

// A character trie of the term keys (Maps keyed by UTF-16 code unit); the
// node where a key ends carries it as `term`.
function savedMarkBuildTrie(keys) {
  if (!keys.length) return null;
  const root = new Map();
  for (const key of keys) {
    let node = root;
    for (let i = 0; i < key.length; i++) {
      const unit = key.charCodeAt(i);
      let next = node.get(unit);
      if (!next) {
        next = new Map();
        node.set(unit, next);
      }
      node = next;
    }
    node.term = key;
  }
  return root;
}

// Matches in one text, as [{ start, end, key }] in original offsets: the
// longest term at the leftmost position, no overlaps, each starting and
// ending at a word boundary (so "cell" is not marked inside "cellular").
function savedMarkFindMatches(text, trie) {
  const matches = [];
  if (!trie || !text) return matches;
  const { text: norm, map } = savedMarkNormalize(text);
  const len = norm.length;
  let prevClass = 0;
  let i = 0;
  while (i < len) {
    const cp = norm.codePointAt(i);
    const cls = savedMarkCharClass(cp);
    let matchEnd = -1;
    let matchKey = null;
    if (!(prevClass === 1 && cls === 1)) {
      let node = trie;
      let j = i;
      while (j < len) {
        node = node.get(norm.charCodeAt(j));
        if (!node) break;
        j++;
        if (node.term === undefined) continue;
        const joined = j < len && savedMarkCharClass(savedMarkCodePointBefore(norm, j)) === 1 &&
          savedMarkCharClass(norm.codePointAt(j)) === 1;
        if (!joined) {
          matchEnd = j;
          matchKey = node.term;
        }
      }
    }
    if (matchEnd > i) {
      const start = map[i];
      const end = savedMarkOriginalEnd(map, matchEnd);
      if (end > start) matches.push({ start, end, key: matchKey });
      prevClass = savedMarkCharClass(savedMarkCodePointBefore(norm, matchEnd));
      i = matchEnd;
    } else {
      prevClass = cls;
      i += cp > 0xffff ? 2 : 1;
    }
  }
  return matches;
}

function savedMarksSupported() {
  return typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight === 'function' && typeof StaticRange === 'function';
}

function savedMarksFrameAllowed() {
  if (!document.body || document.body.tagName !== 'BODY' || document.designMode === 'on') return false;
  // The PDF viewer draws its own text layer; Google's editors draw on a canvas.
  if (window.location.pathname.includes('custom-viewer.html')) return false;
  if (isGoogleEditorEventFrame() || getGoogleEditorEventFrame()) return false;
  // Small frames are ads and widgets, not reading.
  if (window !== window.top && (window.innerWidth < 200 || window.innerHeight < 60)) return false;
  return true;
}

function savedMarksSkipElement(el) {
  if (SAVED_MARK_SKIP_TAGS.has(el.tagName)) return true;
  if (el.hidden || el.hasAttribute('inert') || el.hasAttribute('data-ai-saved-word-card')) return true;
  const editable = el.getAttribute('contenteditable');
  return editable !== null && editable.toLowerCase() !== 'false';
}

function savedMarksInSkipped(node) {
  for (let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement; el; el = el.parentElement) {
    if (savedMarksSkipElement(el)) return true;
  }
  return false;
}

function savedMarksAcceptNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
  return savedMarksSkipElement(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
}

// Turns the marks on or off to match the setting, the index and the page.
function savedMarksSync() {
  if (!savedMarks.setting || !savedMarksSupported() || !savedMarksFrameAllowed()) {
    savedMarksStop();
    return;
  }
  if (savedMarks.words === null) {
    savedMarksLoadIndex();
    return;
  }
  if (!savedMarks.trie) {
    savedMarksStop();
    return;
  }
  // A tab in the background starts when it is first shown.
  if (savedMarks.running || document.visibilityState === 'hidden') return;
  savedMarksStart();
}

function savedMarksLoadIndex() {
  if (savedMarks.indexLoading) return;
  savedMarks.indexLoading = true;
  const version = savedMarks.indexVersion;
  try {
    chrome.storage.local.get({ savedWordIndex: null }, (data) => {
      savedMarks.indexLoading = false;
      if (chrome.runtime.lastError || version !== savedMarks.indexVersion) return;
      const index = data && data.savedWordIndex;
      if (!index && !savedMarks.indexRequested && window === window.top) {
        savedMarks.indexRequested = true;
        try {
          chrome.runtime.sendMessage({ type: 'buildSavedWordIndex' }, () => { void chrome.runtime.lastError; });
        } catch (e) {
          // The extension was reloaded; this old script can no longer reach it.
        }
      }
      savedMarksApplyIndex(index);
    });
  } catch (e) {
    savedMarks.indexLoading = false;
  }
}

function savedMarksApplyIndex(index) {
  savedMarks.words = index && Array.isArray(index.words) ? index.words : [];
  const terms = [...new Set(savedMarks.words.map(savedMarkTermKey).filter(Boolean))].sort();
  const same = terms.length === savedMarks.terms.length && terms.every((term, i) => term === savedMarks.terms[i]);
  if (!same) {
    savedMarks.terms = terms;
    savedMarks.trie = savedMarkBuildTrie(terms);
    savedMarksStop(); // started again below with the new words
  }
  savedMarksSync();
}

function savedMarksStart() {
  savedMarks.running = true;
  savedMarks.highlight = new Highlight();
  savedMarksEnsureRegistered();
  savedMarks.observer = new MutationObserver(savedMarksOnMutations);
  savedMarks.observer.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['hidden', 'inert', 'contenteditable']
  });
  savedMarks.roots = [document.body];
  savedMarks.walker = null;
  savedMarks.scannedNodes = 0;
  savedMarksScheduleScan();
}

function savedMarksStop() {
  savedMarksHideCard();
  savedMarksCancelShow();
  if (!savedMarks.running) return;
  savedMarks.running = false;
  savedMarksCancelScan();
  clearTimeout(savedMarks.mutationTimer);
  savedMarks.mutationTimer = 0;
  if (savedMarks.observer) savedMarks.observer.disconnect();
  savedMarks.observer = null;
  if (CSS.highlights.get(SAVED_MARK_HIGHLIGHT) === savedMarks.highlight) CSS.highlights.delete(SAVED_MARK_HIGHLIGHT);
  savedMarks.highlight = null;
  if (savedMarks.style) savedMarks.style.remove();
  savedMarks.style = null;
  savedMarks.hits.clear();
  savedMarks.count = 0;
  savedMarks.roots = [];
  savedMarks.walker = null;
  savedMarks.dirty.clear();
  savedMarks.prune = false;
  savedMarks.flushOnVisible = false;
}

// The highlight registry belongs to the page: only our own name is set or
// deleted, and it is set again if the page cleared the registry.
function savedMarksEnsureRegistered() {
  if (!savedMarks.running) return;
  if (!savedMarks.style || !savedMarks.style.isConnected) {
    const style = document.createElement('style');
    style.setAttribute('data-ai-saved-word-marks', '');
    // The underline takes the text's own colour, so it reads on light and
    // dark pages alike.
    style.textContent = `::highlight(${SAVED_MARK_HIGHLIGHT}) { text-decoration-line: underline; text-decoration-style: dotted; text-decoration-thickness: max(1px, 0.1em); }
@media print { ::highlight(${SAVED_MARK_HIGHLIGHT}) { text-decoration-line: none; } }`;
    (document.head || document.documentElement).appendChild(style);
    savedMarks.style = style;
  }
  if (CSS.highlights.get(SAVED_MARK_HIGHLIGHT) !== savedMarks.highlight) {
    CSS.highlights.set(SAVED_MARK_HIGHLIGHT, savedMarks.highlight);
  }
}

function savedMarksScheduleScan() {
  if (savedMarks.scanTimer || !savedMarks.running) return;
  savedMarks.scanTimer = typeof requestIdleCallback === 'function'
    ? requestIdleCallback(savedMarksScanSlice, { timeout: 500 })
    : setTimeout(savedMarksScanSlice, 0);
}

function savedMarksCancelScan() {
  if (!savedMarks.scanTimer) return;
  if (typeof cancelIdleCallback === 'function') cancelIdleCallback(savedMarks.scanTimer);
  else clearTimeout(savedMarks.scanTimer);
  savedMarks.scanTimer = 0;
}

// Scans the waiting roots in short slices so a long page never blocks
// typing or scrolling.
function savedMarksScanSlice() {
  savedMarks.scanTimer = 0;
  if (!savedMarks.running) return;
  savedMarksEnsureRegistered();
  const deadline = performance.now() + SAVED_MARK_SLICE_MS;
  for (let steps = 1; ; steps++) {
    if (savedMarks.count >= SAVED_MARK_MAX_RANGES || savedMarks.scannedNodes >= SAVED_MARK_MAX_NODES) {
      savedMarks.roots = [];
      savedMarks.walker = null;
      return;
    }
    if (steps % 32 === 0 && performance.now() > deadline) {
      savedMarksScheduleScan();
      return;
    }
    if (!savedMarks.walker) {
      const root = savedMarks.roots.shift();
      if (!root) return;
      if (!root.isConnected) continue;
      if (savedMarksInSkipped(root)) {
        savedMarksDropHitsWithin(root); // it was hidden or made editable
        continue;
      }
      if (root.nodeType === Node.TEXT_NODE) {
        savedMarksScanText(root);
        continue;
      }
      savedMarks.walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: savedMarksAcceptNode });
    }
    const node = savedMarks.walker.nextNode();
    if (node) savedMarksScanText(node);
    else savedMarks.walker = null;
  }
}

function savedMarksScanText(node) {
  savedMarks.scannedNodes++;
  savedMarksDropHits(node);
  const text = node.data;
  if (text.length > SAVED_MARK_MAX_NODE_CHARS || !/\S/.test(text)) return;
  const hits = [];
  for (const match of savedMarkFindMatches(text, savedMarks.trie)) {
    if (savedMarks.count >= SAVED_MARK_MAX_RANGES) break;
    const range = new StaticRange({ startContainer: node, startOffset: match.start, endContainer: node, endOffset: match.end });
    savedMarks.highlight.add(range);
    savedMarks.count++;
    hits.push({ start: match.start, end: match.end, key: match.key, range });
  }
  if (hits.length) savedMarks.hits.set(node, hits);
}

function savedMarksDropHits(node) {
  const hits = savedMarks.hits.get(node);
  if (!hits) return;
  for (const hit of hits) savedMarks.highlight.delete(hit.range);
  savedMarks.count -= hits.length;
  savedMarks.hits.delete(node);
}

function savedMarksDropHitsWithin(root) {
  for (const node of [...savedMarks.hits.keys()]) {
    if (root === node || root.contains(node)) savedMarksDropHits(node);
  }
}

// StaticRanges do not follow DOM changes, so changed text is scanned again
// and marks on removed text are dropped, at most every half second.
function savedMarksOnMutations(records) {
  if (!savedMarks.running) return;
  for (const record of records) {
    // Changed text, or an element shown, hidden or made editable.
    if (record.type === 'characterData' || record.type === 'attributes') {
      savedMarks.dirty.add(record.target);
      continue;
    }
    if (record.removedNodes.length) savedMarks.prune = true;
    for (const node of record.addedNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        savedMarks.dirty.add(node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        // Children of <html> other than <body> are the extension's own
        // popups and styles, or the page's <head>.
        if (record.target === document.documentElement && node !== document.body) continue;
        savedMarks.dirty.add(node);
      }
    }
  }
  if ((savedMarks.dirty.size || savedMarks.prune) && !savedMarks.mutationTimer) {
    savedMarks.mutationTimer = setTimeout(savedMarksFlushMutations, SAVED_MARK_MUTATION_DELAY_MS);
  }
}

function savedMarksFlushMutations() {
  savedMarks.mutationTimer = 0;
  if (!savedMarks.running) return;
  if (document.visibilityState === 'hidden') {
    savedMarks.flushOnVisible = true;
    return;
  }
  if (savedMarks.prune) {
    savedMarks.prune = false;
    for (const node of [...savedMarks.hits.keys()]) {
      if (!node.isConnected) savedMarksDropHits(node);
    }
  }
  const dirty = savedMarks.dirty;
  savedMarks.dirty = new Set();
  // A fresh batch gets its own node budget.
  if (!savedMarks.walker && !savedMarks.roots.length) savedMarks.scannedNodes = 0;
  for (const node of dirty) {
    // Text inside an added element is scanned with that element.
    if (node.nodeType === Node.TEXT_NODE && dirty.has(node.parentElement)) continue;
    savedMarks.roots.push(node);
  }
  savedMarksEnsureRegistered();
  savedMarksScheduleScan();
}

// --- Saved words on pages: hover card ---
// The mark under the pointer: the caret position at that point picks the
// text node and offset, and the mark's own boxes must contain the point,
// since the caret snaps to the nearest character (past the end of a line,
// for instance).
function savedMarksHitAt(x, y) {
  let node = null;
  let offset = 0;
  try {
    if (typeof document.caretPositionFromPoint === 'function') {
      const position = document.caretPositionFromPoint(x, y);
      if (position) {
        node = position.offsetNode;
        offset = position.offset;
      }
    } else if (typeof document.caretRangeFromPoint === 'function') {
      const caret = document.caretRangeFromPoint(x, y);
      if (caret) {
        node = caret.startContainer;
        offset = caret.startOffset;
      }
    }
  } catch (e) {
    return null;
  }
  const hits = node && savedMarks.hits.get(node);
  if (!hits) return null;
  for (const hit of hits) {
    if (offset < hit.start || offset > hit.end || hit.end > node.length) continue;
    const range = document.createRange();
    range.setStart(node, hit.start);
    range.setEnd(node, hit.end);
    for (const rect of range.getClientRects()) {
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return { node, hit, range };
    }
  }
  return null;
}

function savedMarksOnPointerMove(event) {
  if (!savedMarks.running || event.pointerType === 'touch' || (!savedMarks.count && !savedMarks.card)) return;
  savedMarks.pointer = {
    x: event.clientX,
    y: event.clientY,
    buttons: event.buttons,
    overCard: !!savedMarks.card && event.composedPath().includes(savedMarks.card.host)
  };
  if (!savedMarks.pointerFrame) savedMarks.pointerFrame = requestAnimationFrame(savedMarksCheckPointer);
}

function savedMarksCheckPointer() {
  savedMarks.pointerFrame = 0;
  const pointer = savedMarks.pointer;
  if (!pointer || !savedMarks.running) return;
  if (pointer.overCard) {
    savedMarksCancelHide();
    savedMarksCancelShow();
    return;
  }
  // Nothing shows while a button is down (selecting text, dragging).
  const found = pointer.buttons ? null : savedMarksHitAt(pointer.x, pointer.y);
  if (found && savedMarks.card && savedMarks.card.hit === found.hit) {
    savedMarksCancelHide();
    savedMarksCancelShow();
    return;
  }
  if (found) {
    if (!savedMarks.pending || savedMarks.pending.hit !== found.hit) {
      savedMarksCancelShow();
      savedMarks.pending = found;
      savedMarks.showTimer = setTimeout(() => savedMarksShowCard(found), SAVED_MARK_SHOW_DELAY_MS);
    }
    return;
  }
  savedMarksCancelShow();
  savedMarksScheduleHide();
}

function savedMarksCancelShow() {
  clearTimeout(savedMarks.showTimer);
  savedMarks.showTimer = 0;
  savedMarks.pending = null;
}

function savedMarksScheduleHide() {
  if (savedMarks.card && !savedMarks.hideTimer) {
    savedMarks.hideTimer = setTimeout(savedMarksHideCard, SAVED_MARK_HIDE_DELAY_MS);
  }
}

function savedMarksCancelHide() {
  clearTimeout(savedMarks.hideTimer);
  savedMarks.hideTimer = 0;
}

function savedMarksHideCard() {
  savedMarksCancelHide();
  if (!savedMarks.card) return;
  savedMarks.card.host.remove();
  savedMarks.card = null;
}

// Saved entries by term key, read from the history once and kept until it
// changes. Unexplained clips have no meaning to show.
function savedMarksDetails() {
  if (!savedMarks.details) {
    savedMarks.details = new Promise(resolve => {
      const byKey = new Map();
      try {
        chrome.storage.local.get({ history: [], wordLists: [] }, (data) => {
          if (chrome.runtime.lastError || !data) {
            savedMarks.details = null;
            resolve(byKey);
            return;
          }
          const lists = new Map((Array.isArray(data.wordLists) ? data.wordLists : [])
            .filter(list => list && list.id).map(list => [list.id, list.name]));
          for (const item of Array.isArray(data.history) ? data.history : []) {
            if (!item || typeof item.word !== 'string' || typeof item.definition !== 'string' || !item.definition.trim()) continue;
            const key = savedMarkTermKey(normalizeSavedWord(item.word));
            if (!key) continue;
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key).push({ word: item.word.trim(), definition: item.definition, listName: lists.get(item.listId) || 'Unlisted', timestamp: item.timestamp });
          }
          resolve(byKey);
        });
      } catch (e) {
        savedMarks.details = null;
        resolve(byKey);
      }
    });
  }
  return savedMarks.details;
}

// Stored definitions are Markdown written by a model: show plain text.
function savedMarkPlainText(definition) {
  const text = String(definition)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > SAVED_MARK_CARD_DEFINITION_CHARS
    ? text.slice(0, SAVED_MARK_CARD_DEFINITION_CHARS).trimEnd() + '…'
    : text;
}

// Selected text is about to be looked up (Ask AI, the word cursor): no card
// over a mark the selection overlaps. Other marks nearby still show one.
function savedMarksSelectionOverlaps(range) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return false;
  try {
    const selected = selection.getRangeAt(0);
    // The selection starts before the mark ends (END_TO_START compares the
    // selection's start with the mark's end) and ends after it starts.
    return selected.compareBoundaryPoints(Range.END_TO_START, range) < 0 &&
      selected.compareBoundaryPoints(Range.START_TO_END, range) > 0;
  } catch (e) {
    return false;
  }
}

function savedMarksShowCard(found) {
  savedMarks.showTimer = 0;
  if (savedMarks.pending !== found || !savedMarks.running) return;
  if (savedMarksSelectionOverlaps(found.range)) {
    savedMarks.pending = null;
    return;
  }
  const token = ++savedMarks.showToken;
  savedMarksDetails().then(details => {
    if (token !== savedMarks.showToken || savedMarks.pending !== found || !savedMarks.running) return;
    savedMarks.pending = null;
    const items = details.get(found.hit.key) || [];
    if (!items.length || !found.node.isConnected) return;
    savedMarksRenderCard(found, items);
  });
}

const SAVED_MARK_CARD_STYLES = `
  :host {
    --card-bg: #0f172a; --card-text: #e2e8f0; --card-muted: #94a3b8; --card-border: #334155;
    --card-accent: #5eead4; --card-button: rgba(94, 234, 212, 0.12);
  }
  :host([data-theme="light"]) {
    --card-bg: #ffffff; --card-text: #0f172a; --card-muted: #64748b; --card-border: #e2e8f0;
    --card-accent: #0f766e; --card-button: rgba(15, 118, 110, 0.08);
  }
  @media (prefers-color-scheme: light) {
    :host(:not([data-theme])) {
      --card-bg: #ffffff; --card-text: #0f172a; --card-muted: #64748b; --card-border: #e2e8f0;
      --card-accent: #0f766e; --card-button: rgba(15, 118, 110, 0.08);
    }
  }
  .card {
    position: fixed; box-sizing: border-box; min-width: 220px; max-width: min(360px, calc(100vw - 16px));
    padding: 10px 12px; border-radius: 12px; background: var(--card-bg); color: var(--card-text);
    border: 1px solid var(--card-border); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
    font: 13px/1.45 'Google Sans', 'Segoe UI', system-ui, sans-serif; text-align: left;
    pointer-events: auto; animation: saved-card-in 120ms ease-out;
  }
  .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 4px; }
  .word { font-weight: 600; font-size: 14px; overflow-wrap: anywhere; }
  .tag { margin-left: auto; font-size: 11px; color: var(--card-accent); white-space: nowrap; }
  .meaning + .meaning { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--card-border); }
  .meta { font-size: 11px; color: var(--card-muted); }
  .definition {
    margin-top: 2px; white-space: pre-line; overflow-wrap: anywhere; overflow: hidden;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; line-clamp: 5;
  }
  .more { margin-top: 6px; font-size: 11px; color: var(--card-muted); }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  button {
    font: inherit; font-size: 12px; color: var(--card-text); background: var(--card-button);
    border: 1px solid var(--card-border); border-radius: 6px; padding: 4px 8px; cursor: pointer;
  }
  button:hover { border-color: var(--card-accent); }
  button:focus-visible { outline: 2px solid var(--card-accent); outline-offset: 2px; }
  @keyframes saved-card-in { from { opacity: 0; transform: translateY(2px); } }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
`;

function savedMarksRenderCard(found, items) {
  savedMarksHideCard();
  ensurePopupFontsInjected();
  const host = document.createElement('div');
  host.setAttribute('data-ai-saved-word-card', '');
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.zIndex = String(baseZIndex + 900);
  applyThemeToPopupContainer(host, currentUiTheme);
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = SAVED_MARK_CARD_STYLES;
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'tooltip');

  // Stored text is untrusted: every piece goes in as text, never HTML.
  const head = document.createElement('div');
  head.className = 'head';
  const word = document.createElement('span');
  word.className = 'word';
  word.textContent = items[0].word;
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.textContent = items.length > 1 ? `Saved · ${items.length} meanings` : 'Saved';
  head.append(word, tag);
  card.appendChild(head);
  items.slice(0, SAVED_MARK_CARD_MEANINGS).forEach(item => {
    const meaning = document.createElement('div');
    meaning.className = 'meaning';
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${item.listName} · ${savedRelativeTime(item.timestamp)}`;
    const definition = document.createElement('div');
    definition.className = 'definition';
    definition.textContent = savedMarkPlainText(item.definition);
    meaning.append(meta, definition);
    card.appendChild(meaning);
  });
  const hidden = items.length - SAVED_MARK_CARD_MEANINGS;
  if (hidden > 0) {
    const more = document.createElement('div');
    more.className = 'more';
    more.textContent = `${hidden} more ${hidden === 1 ? 'meaning' : 'meanings'} in Saved Words`;
    card.appendChild(more);
  }
  const actions = document.createElement('div');
  actions.className = 'actions';
  const button = (label, handler) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      handler();
    });
    actions.appendChild(btn);
  };
  button('Explain again', () => savedMarksExplain(found));
  button('Saved Words', () => {
    savedMarksHideCard();
    try {
      chrome.runtime.sendMessage({ type: 'openOptionsTab', tab: 'history-content' }, () => { void chrome.runtime.lastError; });
    } catch (e) {
      // The extension was reloaded; this old script can no longer reach it.
    }
  });
  card.appendChild(actions);
  shadow.append(style, card);
  document.documentElement.appendChild(host);
  savedMarks.card = { host, node: found.node, hit: found.hit };

  // Below the word, or above it when there is no room below.
  const rect = found.range.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const margin = 8;
  const gap = 6;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - box.width - margin));
  let top = rect.bottom + gap;
  if (top + box.height > window.innerHeight - margin && rect.top - gap - box.height >= margin) {
    top = rect.top - gap - box.height;
  }
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(margin, top)}px`;
}

// Explain again: the regular popup for the word as written on the page,
// with its sentence as context, as if it had been selected.
function savedMarksExplain(found) {
  savedMarksHideCard();
  const { node, hit } = found;
  if (!node.isConnected || hit.end > node.length) return;
  const range = document.createRange();
  range.setStart(node, hit.start);
  range.setEnd(node, hit.end);
  const text = range.toString().trim();
  if (!text) return;
  const context = extractImplicitContext({ rangeCount: 1, getRangeAt: () => range }, text);
  initiatePopupSequence(range.getBoundingClientRect(), text, undefined, context);
}

chrome.storage.sync.get({ markSavedWordsOnPages: false }, (data) => {
  savedMarks.setting = !!(data && data.markSavedWordsOnPages);
  savedMarksSync();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.markSavedWordsOnPages) {
    savedMarks.setting = !!changes.markSavedWordsOnPages.newValue;
    savedMarksSync();
  }
  if (area !== 'local') return;
  if (changes.savedWordIndex) {
    savedMarks.indexVersion++;
    if (savedMarks.setting || savedMarks.words !== null) savedMarksApplyIndex(changes.savedWordIndex.newValue);
  }
  if (changes.history || changes.wordLists) savedMarks.details = null;
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    savedMarksHideCard();
    savedMarksCancelShow();
  } else if (!savedMarks.running) {
    savedMarksSync();
  } else {
    savedMarksEnsureRegistered();
    if (savedMarks.flushOnVisible) {
      savedMarks.flushOnVisible = false;
      savedMarksFlushMutations();
    }
  }
});
document.addEventListener('pointermove', savedMarksOnPointerMove, { capture: true, passive: true });
document.documentElement.addEventListener('pointerleave', () => {
  savedMarksCancelShow();
  savedMarksScheduleHide();
});
document.addEventListener('pointerdown', (event) => {
  savedMarksCancelShow();
  if (savedMarks.card && !event.composedPath().includes(savedMarks.card.host)) savedMarksHideCard();
}, true);
window.addEventListener('scroll', () => {
  savedMarksCancelShow();
  savedMarksHideCard();
}, { capture: true, passive: true });
window.addEventListener('blur', () => {
  savedMarksCancelShow();
  savedMarksHideCard();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    savedMarksCancelShow();
    savedMarksHideCard();
  }
}, true);

// Hotkey commands reach every frame. Only the focused frame acts, with the
// top frame as the fallback when no frame has focus. Google's editors keep
// focus in their offscreen typing iframe, so their top frame acts for it.
function shouldHandleHotkeyInThisFrame() {
  if (isGoogleEditorEventFrame()) return false;
  if (!document.hasFocus()) return window === window.top;
  const active = document.activeElement;
  if (active && active.tagName === 'IFRAME') {
    // Focus is inside a child iframe. The child will handle it.
    return active.matches(GOOGLE_EDITOR_EVENT_FRAME_SELECTOR) && !!getGoogleEditorEventFrame();
  }
  return true;
}

// --- NEW: Message Listener for activation ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Live streamed answer deltas from the background for a request this popup
  // initiated (keyed by requestId). Unknown requestIds (e.g. a delta landing
  // in a different frame) are simply ignored. No response is expected.
  if (request.type === "aiDefinitionDelta" && request.requestId) {
    const record = activeStreamHandlers.get(request.requestId);
    if (record) record.handle(request);
    return;
  }

  if (request.type === "triggerPopup") {
    if (shouldHandleHotkeyInThisFrame()) {
      const selection = window.getSelection();
      const selectedText = selection.toString().trim();
      const editorText = selectedText ? '' : readGoogleEditorSelection().trim();
      if (selectedText.length > 0) {
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        // For manual trigger, we skip the Open button and just show the popup.
        initiatePopupSequence(rect, selectedText, undefined, extractImplicitContext(selection, selectedText));
      } else if (editorText.length > 0) {
        const rect = googleEditorLastRect || { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
        initiatePopupSequence(rect, editorText, undefined, extractImplicitContext(null, editorText));
      } else {
        // NEW: Trigger empty popup for questioning when no text is selected
        initiateEmptyPopupSequence();
      }
    }
  }

  // --- Issue #26: reopen the stashed (accidentally dismissed) conversation ---
  if (request.type === "reopenLastConversation") {
    if (shouldHandleHotkeyInThisFrame()) {
      const top = activePopups[activePopups.length - 1];
      if (popupHasConversation(top)) return; // already reading something — leave it be
      if (top) removePopupInstance(top); // an empty/greeting popup makes way
      reopenLastConversationPopup();
    }
  }
});

// Unified accessor for configured models and prompts across sync and local storage.
// Ensures that whether models are kept in sync or local storage (or if a storage
// desync occurred), the popup always retrieves the full list of user-configured models.
function readConfiguredModels(callback) {
  chrome.storage.sync.get({ secretsLocalOnly: false, models: [], defaultModelId: null, customPrompts: [], defaultPromptId: null }, (syncData) => {
    chrome.storage.local.get(['secretsLocalOnly', 'models', 'defaultModelId'], (localData) => {
      const isLocal = Boolean(syncData?.secretsLocalOnly || localData?.secretsLocalOnly);
      const syncModels = Array.isArray(syncData?.models) ? syncData.models : [];
      const localModels = Array.isArray(localData?.models) ? localData.models : [];

      // Combine models by unique ID, prioritizing the active storage area
      const primary = isLocal ? localModels : syncModels;
      const secondary = isLocal ? syncModels : localModels;

      const modelMap = new Map();
      secondary.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });
      primary.forEach(m => { if (m && m.id) modelMap.set(m.id, m); });

      let models = Array.from(modelMap.values());
      const defaultModelId = (isLocal ? localData?.defaultModelId : syncData?.defaultModelId)
        || (isLocal ? syncData?.defaultModelId : localData?.defaultModelId)
        || (models.length > 0 ? models[0].id : null);

      // Reorder default model to the front so the first card matches default selection
      if (defaultModelId && models.length > 1) {
        const def = models.find(m => m.id === defaultModelId);
        if (def) {
          models = [def, ...models.filter(m => m.id !== defaultModelId)];
        }
      }

      const customPrompts = Array.isArray(syncData?.customPrompts) ? syncData.customPrompts.filter(isUsableCustomPrompt) : [];
      const defaultPromptId = syncData?.defaultPromptId || null;

      callback({ models, defaultModelId, customPrompts, defaultPromptId });
    });
  });
}

function initiateEmptyPopupSequence() {
  const popupInstance = showPopup(0, 0, "Initializing...");
  popupInstance.sourceText = ""; 
  popupInstance.sourceWord = "Custom Question";

  readConfiguredModels(({ models, defaultModelId, customPrompts, defaultPromptId }) => {
    if (!activePopups.includes(popupInstance)) return;

    // The greeting stays in .messages (popupHasConversation treats a
    // talking popup as occupied) but renders as a single bare bubble.
    popupInstance.messages = [
      { role: 'assistant', content: "Hi! What would you like to ask?" }
    ];
    const greetingEl = popupInstance.popup && popupInstance.popup.querySelector('#ai-popup-content');
    if (greetingEl) {
      greetingEl.innerHTML = '';
      greetingEl.insertAdjacentHTML('beforeend', `<div>${renderMarkdownHtml("Hi! What would you like to ask?")}</div>`);
    }

    if (models && models.length > 0) {
      popupInstance.models = models;
      createSelectors(popupInstance, models, customPrompts, defaultModelId, null, "Custom Question", defaultPromptId);
      // The typed question fans out through the compare slider; only the
      // follow-up box (with its mic) is needed up front.
      createFollowupInput(popupInstance, "Custom Question");

    } else {
      // Keep drafting available even before a model has been configured.
      createActionButtons(popupInstance, "Custom Question", "Conversation started from hotkey.", 'Unknown Model', "Default");
    }

    // An unfinished question resumes automatically. Completed threads
    // without a draft retain the explicit recovery action.
    chrome.runtime.sendMessage({ type: 'getLastConversation' }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.payload) return;
      if (!activePopups.includes(popupInstance)) return;
      const input = popupInstance.popup.querySelector('#ai-popup-followup-input');
      const stash = resp.payload;
      if (!popupInstance.followupDraftEdited && input && !input.value &&
          typeof stash.followupDraft === 'string' && stash.followupDraft.trim()) {
        if (restoreConversationFromStash(popupInstance, stash, models)) {
          if (models.length) createSelectors(popupInstance, models, customPrompts, defaultModelId, popupInstance.comparePrompt, stash.word || 'Custom Question', defaultPromptId);
          adjustPopupPosition(popupInstance, null);
          return;
        }
      }
      if (!Array.isArray(stash.slots) || !stash.slots.length) return;
      const contentEl = popupInstance.popup.querySelector('#ai-popup-content');
      if (!contentEl) return;
      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'ai-popup-button ai-popup-restore-btn';
      restoreBtn.innerHTML = iconSvg('refresh', 13) + '<span>Open last conversation</span>';
      restoreBtn.title = 'Reopen the conversation that was closed';
      restoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        restoreBtn.disabled = true;
        removePopupInstance(popupInstance);
        reopenLastConversationPopup();
      });
      contentEl.appendChild(restoreBtn);
    });

    adjustPopupPosition(popupInstance, null);

    setTimeout(() => {
      if (!activePopups.includes(popupInstance)) return;
      const input = popupInstance.popup.querySelector('#ai-popup-followup-input');
      if (input) input.focus();
    }, 100);
  });
}

// Source attribution for saved history entries. Inside the custom PDF
// viewer this content script runs on the extension's own page, so
// location.href/document.title describe the viewer chrome — not the
// document. Record the original PDF instead; its URL arrives as the
// ?file= query parameter.
function collectSourceMetadata() {
  let sourceUrl = window.location.href;
  let sourceTitle = document.title;
  if (window.location.pathname.includes('custom-viewer.html')) {
    const pdfUrl = new URLSearchParams(window.location.search).get('file');
    if (pdfUrl) {
      sourceUrl = pdfUrl;
      try {
        // Label the entry by the PDF's filename. Prefer a "*.pdf"
        // segment (path first, then query values) so endpoint URLs
        // like /getdoc?id=…&name=thesis.pdf still get a human label;
        // otherwise the last path segment. Falls back on odd URLs.
        // Each candidate is decoded exactly once — pathname segments
        // need explicit decoding while searchParams values arrive
        // already decoded, so a blanket second pass threw on names
        // containing a literal '%' ("Report 50% Final") and collapsed
        // the whole title to 'PDF document'.
        const url = new URL(pdfUrl, window.location.href);
        const safeDecode = (s) => {
          try { return decodeURIComponent(s); } catch { return s; }
        };
        const label = url.pathname.split('/')
          .map(safeDecode)
          .filter(seg => /\.pdf$/i.test(seg)).pop()
          || [...url.searchParams.values()].find(v => /\.pdf$/i.test(v))
          || safeDecode(url.pathname.split('/').pop());
        sourceTitle = label || 'PDF document';
      } catch {
        sourceTitle = 'PDF document';
      }
    }
  }
  return { sourceUrl, sourceTitle };
}

function isUsableCustomPrompt(prompt) {
  return prompt && typeof prompt.id === 'string' && prompt.id.trim()
    && typeof prompt.name === 'string' && prompt.name.trim()
    && typeof prompt.content === 'string' && prompt.content.trim();
}

function getSelectionPopupPrompts(prompts) {
  return Array.isArray(prompts)
    ? prompts.filter(prompt => isUsableCustomPrompt(prompt) && prompt.showInSelectionPopup === true)
    : [];
}

function positionSelectionButtonGroup(instance) {
  if (!instance.selectionRect) return;
  const group = instance.popup;
  const rect = instance.selectionRect;
  const bounds = group.getBoundingClientRect();
  const margin = 8;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - bounds.width - margin));
  const preferredTop = rect.top - bounds.height - margin;
  const top = preferredTop >= margin ? preferredTop : rect.bottom + margin;
  group.style.left = `${left}px`;
  group.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - bounds.height - margin))}px`;
}

function applyAskAiButtonContent(button, iconMode) {
  if (!button) return;
  const mode = typeof iconMode === 'string' ? iconMode.trim() : '';
  if (!mode || mode === 'text') {
    button.textContent = 'Ask AI';
    button.title = 'Explain the selection with AI';
    button.removeAttribute('aria-label');
    button.classList.remove('ai-selection-icon-only');
  } else if (POPUP_ICON_PATHS[mode]) {
    button.innerHTML = iconSvg(mode, 15);
    button.title = 'Ask AI: Explain the selection with AI';
    button.setAttribute('aria-label', 'Ask AI');
    button.classList.add('ai-selection-icon-only');
  } else {
    button.textContent = mode;
    button.title = 'Ask AI: Explain the selection with AI';
    button.setAttribute('aria-label', 'Ask AI');
    button.classList.add('ai-selection-icon-only');
  }
}

function refreshSelectionPromptButtons(instance) {
  if (!instance.selectionRect) return;
  const group = instance.popup;
  group.querySelectorAll('.ai-selection-prompt-button').forEach(button => button.remove());
  selectionPopupPrompts.forEach(prompt => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ai-selection-prompt-button';
    button.dataset.promptId = prompt.id;
    const icon = typeof prompt.icon === 'string' ? prompt.icon.trim() : '';
    if (icon) {
      if (POPUP_ICON_PATHS[icon]) {
        button.innerHTML = iconSvg(icon, 15);
      } else {
        button.textContent = icon;
      }
      button.classList.add('ai-selection-icon-only');
      button.setAttribute('aria-label', prompt.name);
      button.title = `Run ${prompt.name} on the selected text`;
    } else {
      button.textContent = prompt.name;
      button.title = `Run ${prompt.name} on the selected text`;
    }
    button.addEventListener('click', event => {
      event.stopPropagation();
      removePopupInstance(instance);
      initiatePopupSequence(instance.selectionRect, instance.sourceText, prompt.content, instance.implicitContext);
    });
    group.appendChild(button);
  });
  positionSelectionButtonGroup(instance);
}

window.addEventListener('resize', () => activePopups.forEach(positionSelectionButtonGroup));

// Selection actions share the text and context captured before the user clicks.
function showOpenButtonPopup(rect, selectedText, implicitContext) {
  ensurePopupFontsInjected();
  const popupContainer = document.createElement('div');
  popupContainer.style.all = 'initial';
  popupContainer.style.position = 'fixed';
  popupContainer.style.top = '0';
  popupContainer.style.left = '0';
  popupContainer.style.width = '0';
  popupContainer.style.height = '0';
  popupContainer.style.zIndex = (baseZIndex + activePopups.length).toString();
  popupContainer.style.pointerEvents = 'none';
  applyThemeToPopupContainer(popupContainer, currentUiTheme);

  const shadow = popupContainer.attachShadow({ mode: 'open' });

  const styleTag = document.createElement('style');
  styleTag.textContent = popupStyles;
  shadow.appendChild(styleTag);

  const buttonGroup = document.createElement('div');
  buttonGroup.id = 'ai-open-button-group';
  buttonGroup.setAttribute('role', 'toolbar');
  buttonGroup.setAttribute('aria-label', 'AI actions for the selected text');

  // Position it a bit above the selection if possible
  const topPos = rect.top >= 40 ? rect.top - 40 : rect.bottom + 10;
  buttonGroup.style.left = `${rect.left}px`;
  buttonGroup.style.top = `${topPos}px`;

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.id = 'ai-open-button-popup';
  applyAskAiButtonContent(openBtn, currentAskAiButtonIcon);


  openBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    removePopupInstance(instance);
    initiatePopupSequence(rect, selectedText, undefined, implicitContext);
  });

  // One-click clip: save the raw selection to history without calling any
  // model. The full text is stored; the history view clamps it for display,
  // and its "Explain" action can turn it into a real definition later.
  const clipBtn = document.createElement('button');
  clipBtn.type = 'button';
  clipBtn.id = 'ai-clip-button-popup';
  clipBtn.title = 'Clip: save the selection to history (no AI call)';
  clipBtn.setAttribute('aria-label', 'Clip selection');
  clipBtn.innerHTML = iconSvg('bookmark', 15);
  clipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clipBtn.disabled = true;

    const finish = (label) => {
      clipBtn.innerHTML = iconSvg(label === 'duplicate' ? 'bookmark' : 'check', 15);
      clipBtn.title = label === 'duplicate' ? 'Already clipped' : 'Clipped to history';
      setTimeout(() => removePopupInstance(instance), 900);
    };

    const { sourceUrl, sourceTitle } = collectSourceMetadata();
    chrome.runtime.sendMessage({
      type: 'saveClip',
      text: selectedText,
      sourceUrl: sourceUrl,
      sourceTitle: sourceTitle,
      context: implicitContext || null
    }, (response) => {
      if (chrome.runtime.lastError) {
        clipBtn.innerHTML = iconSvg('xCircle', 15);
        clipBtn.title = 'Clip failed — please try again';
        clipBtn.disabled = false;
        console.error('Clip save failed:', chrome.runtime.lastError.message);
        return;
      }
      finish(response && response.status === 'duplicate' ? 'duplicate' : 'saved');
    });
  });

  buttonGroup.append(openBtn, clipBtn);
  shadow.appendChild(buttonGroup);
  document.documentElement.appendChild(popupContainer);

  const instance = {
    container: popupContainer,
    popup: buttonGroup,
    shadow: shadow,
    isInteracting: false,
    isClickInside: false,
    messages: [],
    selectionRect: rect,
    implicitContext: implicitContext || null,
    sourceText: selectedText // prevents duplicate triggers
  };

  activePopups.push(instance);
  refreshSelectionPromptButtons(instance);
  return instance;
}

// --- NEW: Helper to start the popup logic (extracted from mouseup) ---
function initiatePopupSequence(rect, selectedText, customPrompt, implicitContext) {
  // A second selection while a request is still running used to leave another
  // loading card on the page. Keep normal stacked conversations, but replace
  // an unfinished request so the UI never accumulates stuck loaders.
  const loadingPopup = activePopups.find(instance => instance.isLoading);
  if (loadingPopup) {
    removePopupInstance(loadingPopup);
  }

  // Create a new popup instance
  // Note: we track the instance object to manage its state updates
  const initialQuote = initLoadingQuote();
  const popupInstance = showPopup(rect.left, rect.top, initialQuote);
  // Straight to the corner, so the loading state never flashes over the
  // selected word first.
  adjustPopupPosition(popupInstance, rect);
  popupInstance.isLoading = true;
  popupInstance.quoteIndex = LOADING_QUOTES.indexOf(initialQuote);
  startLoadingQuoteRotation(popupInstance);

  // --- NEW: Store the source text to prevent duplicate triggers ---
  popupInstance.sourceText = selectedText;

  // Implicit context (surrounding sentence + page title) rides along on
  // every request this popup makes — initial lookup, redefine, follow-ups,
  // retries, and Hallucination Guard verification all reuse the instance
  // copy captured at selection time.
  popupInstance.implicitContext = implicitContext || null;

  // --- Always-on compare (Issue #27) ---
  // Every lookup answers through the horizontal compare slider: the default
  // model and the one after it respond immediately, further models join when
  // their card is slid to. Models live in sync storage, or in local storage
  // while the local-only API-key mode is on — the same split the empty
  // hotkey popup uses. With no models configured the popup renders the
  // setup error below instead of asking anyone.
  readConfiguredModels(({ models, defaultModelId, customPrompts, defaultPromptId }) => {
    if (!activePopups.includes(popupInstance)) return;

    const begin = (curModels, curPrompts, curDefaultModelId) => {
      if (!activePopups.includes(popupInstance)) return;
      if (curModels.length > 0) {
        popupInstance.models = curModels;
        createSelectors(popupInstance, curModels, curPrompts, curDefaultModelId, customPrompt ?? null, selectedText, defaultPromptId);
        startCompareLookup(popupInstance, selectedText, customPrompt ?? null);
        adjustPopupPosition(popupInstance, rect);
      } else {
        showModelsNotConfiguredError();
      }
    };

    // No models configured: the background would only refuse, so the popup
    // renders the setup error itself. Reload re-checks storage — models
    // configured in the meantime upgrade this popup into a compare lookup.
    function showModelsNotConfiguredError() {
      stopLoadingQuoteRotation(popupInstance);
      popupInstance.isLoading = false;

      const contentEl = popupInstance.popup && popupInstance.popup.querySelector('#ai-popup-content');
      if (!contentEl) return;

      const errorId = 'error-' + Date.now();
      const errorText = 'Error: No default AI model configured. Please set one in the options page.';
      popupInstance.messages = [{ role: 'assistant', content: errorText, isError: true }];
      contentEl.innerHTML = '';
      contentEl.insertAdjacentHTML('beforeend',
        `<div class="ai-chat-row ai-chat-row-ai"><span class="ai-chat-icon">${iconSvg('sparkles', 13)}</span>` +
        `<div class="ai-chat-text"><span class="ai-popup-error-text">${errorText}</span> ` +
        `<button id="${errorId}-retry" class="ai-popup-retry-btn ai-popup-error-reload">Reload</button></div></div>`);
      adjustPopupPosition(popupInstance, rect);

      setTimeout(() => {
        const retryBtn = popupInstance.popup && popupInstance.popup.querySelector(`#${errorId}-retry`);
        if (!retryBtn) return;
        retryBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.target.textContent = "Working...";
          e.target.style.opacity = "0.7";
          e.target.style.cursor = "wait";
          readConfiguredModels((res) => begin(res.models, res.customPrompts, res.defaultModelId));
        });
      }, 0);
    }

    begin(models, customPrompts, defaultModelId);
  });

  return popupInstance;
}


// --- Mousedown listener ---
document.addEventListener('mousedown', (event) => {
  // Check interaction for ALL popups
  let clickedInsideAny = false;

  activePopups.forEach(instance => {
    if (instance.container && instance.container.shadowRoot) {
      const path = event.composedPath();
      // Check if click path includes the shadow root's content
      if (path.includes(instance.container)) {
        instance.isClickInside = true;
        // instance.isInteracting = true; // Dropped this as it sticks. 
        clickedInsideAny = true;
      } else {
        instance.isClickInside = false;
      }
    }
  });

  if (!clickedInsideAny) {
    // Click was outside ALL active popups
    // Close ALL popups
    removeAllPopups();
  }
});

// --- Keydown listener ---
function handlePopupEscapeKey(event) {
  if (event.key === 'Escape') {
    if (activePopups.length > 0) {
      // Close the most recently added popup (top-most)
      removeLastPopup();
    }
  }
}
document.addEventListener('keydown', handlePopupEscapeKey);

// Ctrl+S saves the top-most popup's conversation as a PDF — the same action
// as the popup's Save-as-PDF button. While ANY popup is open the shortcut
// belongs to the popup (even mid-answer, so the browser's Save-Page-As
// dialog never surprises); with no popup open it falls through to the
// browser. Bound on BOTH window and document in the capture phase so no
// page-level handler can swallow it first; event.code (the physical key)
// keeps it working on non-QWERTY layouts.
function handlePopupSaveShortcut(event) {
  if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyS') return;
  if (event.repeat) return;
  if (activePopups.length === 0) return;
  const top = activePopups[activePopups.length - 1];
  event.preventDefault();
  event.stopImmediatePropagation();
  // Compare popups keep no single conversation: export the card on screen.
  if (top.compareSlots && top.compareSlots.length > 0) {
    const slot = top.compareSlots[top.compareIndex || 0];
    const answer = slot && latestCompareAnswer(slot);
    if (!answer) {
      showPopupToast(top, 'Nothing to save yet — wait for the answer');
      return;
    }
    saveConversationAsPdf(top, slot.messages, slot.answerModelName || slot.modelName);
    return;
  }
  const hasAnswer = top.messages && top.messages.some(m => m.role === 'assistant' && !m.isThinking && !m.isError);
  if (!hasAnswer) {
    showPopupToast(top, 'Nothing to save yet — wait for the answer');
    return;
  }
  saveConversationAsPdf(top);
}
window.addEventListener('keydown', handlePopupSaveShortcut, true);
document.addEventListener('keydown', handlePopupSaveShortcut, true);

// --- Issue #26: stash conversations when the page goes away ---
// Outside clicks and Escape funnel through the removal functions above, but
// navigation and tab close bypass them. pagehide fires in all those cases
// (and on bfcache suspend); the stash write is best-effort.
window.addEventListener('pagehide', () => {
  activePopups.forEach(instance => {
    if (!instance.isPinned) stashConversationFromPopup(instance);
  });
});

// MV3 service workers are idle-killed ~30s after their last event. A popup
// that outlives its answer (reading, follow-ups, then Save) would otherwise
// pay a cold-start wake on its next message — most visibly the dead air
// between clicking Save and the print dialog appearing. While any popup is
// open, a tiny ping every 20s keeps the worker warm; with no popups the
// interval is a no-op.
setInterval(() => {
  if (activePopups.length === 0) return;
  chrome.runtime.sendMessage({ type: "keepAlivePing" }, () => { void chrome.runtime.lastError; });
}, 20000);

// --- Motivational Loading Quotes ---
const LOADING_QUOTES = [
  "We're almost there...",
  "Great things take time...",
  "Connecting the dots...",
  "Gathering insights for you...",
  "Patience brings the best results...",
  "Brewing up knowledge...",
  "Distilling wisdom...",
  "Crafting a thoughtful response...",
  "Hang tight, magic in progress...",
  "Putting the pieces together...",
  "Analyzing and synthesizing...",
  "Almost ready for you...",
  "Unlocking fresh insights...",
  "Every second brings us closer...",
  "Good things come to those who wait...",
  "Formulating the explanation...",
  "Exploring the knowledge base...",
  "Polishing the final thoughts...",
  "Consulting the digital oracle...",
  "Curating the best answer...",
  "Thinking deeply for you...",
  "Assembling the right words...",
  "Illuminating the details...",
  "Synthesizing the concepts..."
];

// Returns a random quote when initializing, or advances sequentially on each tick
function getNextLoadingQuote(instance) {
  if (!instance) {
    return LOADING_QUOTES[Math.floor(Math.random() * LOADING_QUOTES.length)];
  }
  if (typeof instance.quoteIndex !== 'number') {
    instance.quoteIndex = Math.floor(Math.random() * LOADING_QUOTES.length);
  } else {
    instance.quoteIndex = (instance.quoteIndex + 1) % LOADING_QUOTES.length;
  }
  return LOADING_QUOTES[instance.quoteIndex];
}

// Resets/picks a random starting quote for a new request on this instance
function initLoadingQuote(instance) {
  const randIdx = Math.floor(Math.random() * LOADING_QUOTES.length);
  if (instance) {
    instance.quoteIndex = randIdx;
  }
  return LOADING_QUOTES[randIdx];
}

function startLoadingQuoteRotation(instance) {
  if (!instance) return;
  if (instance.loadingQuoteTimer) return;

  if (typeof instance.quoteIndex !== 'number') {
    instance.quoteIndex = Math.floor(Math.random() * LOADING_QUOTES.length);
  }

  instance.loadingQuoteTimer = setInterval(() => {
    if (!activePopups.includes(instance) || !instance.container || !instance.container.isConnected) {
      stopLoadingQuoteRotation(instance);
      return;
    }

    const shadow = instance.shadow || instance.container?.shadowRoot;
    if (!shadow) {
      stopLoadingQuoteRotation(instance);
      return;
    }

    const labelEls = shadow.querySelectorAll('.ai-popup-loading-text');
    if (!labelEls || labelEls.length === 0) {
      stopLoadingQuoteRotation(instance);
      return;
    }

    const nextQuote = getNextLoadingQuote(instance);
    labelEls.forEach(el => {
      el.textContent = nextQuote;
    });
  }, 1000);
}

function stopLoadingQuoteRotation(instance) {
  if (instance && instance.loadingQuoteTimer) {
    clearInterval(instance.loadingQuoteTimer);
    instance.loadingQuoteTimer = null;
  }
}

// --- Response watchdogs ---
// The background bounds every provider stream, but anything that leaves the
// sendMessage callback uninvoked forever (a service worker dying mid-request,
// a stuck pipeline) would spin the popup on loading quotes indefinitely.
// Every AI fetch arms one watchdog: the callback settles it, and a fired
// watchdog takes over the UI so a late real response is ignored. Deltas
// intentionally do not reset the clock — the budget is sized for a full
// fallback chain of slow-but-alive streams.
const AI_REQUEST_WATCHDOG_MS = 35000;

function createResponseWatchdog(onTimeout) {
  let settled = false;
  let timedOut = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    timedOut = true;
    try {
      onTimeout();
    } catch (e) {
      console.error('[AI Popup] watchdog handler failed:', e);
    }
  }, AI_REQUEST_WATCHDOG_MS);
  return {
    done: () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
      }
    },
    // True only when the TIMEOUT took over the UI — never merely because
    // the response arrived and settled the watchdog.
    fired: () => timedOut
  };
}

// --- Streaming answer display ---
// The background service worker streams answer deltas on a separate
// tab-targeted message channel (sendResponse is one-shot). Callers register
// the popup message slot that is currently the thinking placeholder; the
// first delta converts it in place into a live streaming message, so the
// surrounding conversation (and every existing completed-state behavior)
// is untouched. The final sendResponse still rebuilds the messages
// authoritatively, which also cleans up any half-rendered markdown.
const activeStreamHandlers = new Map();

// Optional renderFn: compare mode (Issue #27) runs several streams at once and
// repaints its own sectioned view instead of the linear conversation.
function trackAiStream(instance, locateStreamingSlot, renderFn) {
  const requestId = 'sr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  let renderScheduled = false;

  activeStreamHandlers.set(requestId, {
    instance: instance,
    handle: (msg) => {
    if (!activePopups.includes(instance)) {
      activeStreamHandlers.delete(requestId);
      return;
    }
    const target = locateStreamingSlot();
    if (!target || target.isError) return;

    if (msg.standby) {
      // The background's model fallback chain lost a model (4xx, timeout,
      // network). Swap the possibly-partial streamed answer back into the
      // animated thinking state, labeled with what happened, while the next
      // model in the chain is tried.
      target.isStreaming = false;
      target.isStatus = false;
      target.isThinking = true;
      const who = typeof msg.failedName === 'string' && msg.failedName ? msg.failedName : 'Model';
      target.content = `${who} didn't respond — trying next model…`;
    } else {

    if (msg.reset || !target.isStreaming) {
      // First visible token of a pass: retire the thinking placeholder and
      // start streaming into the same slot. `reset` handles the web-search
      // orchestrator re-asking the model — its earlier partial text (if any)
      // must not be glued onto the final answer.
      target.isThinking = false;
      target.isStatus = false;
      target.isStreaming = true;
      target.content = '';
    }
    if (typeof msg.delta === 'string') target.content += msg.delta;
    }

    // Tokens arrive far faster than repaints are worth; render at most every
    // 80ms. The final full render happens in the sendMessage callback anyway.
    if (!renderScheduled) {
      renderScheduled = true;
      setTimeout(() => {
        renderScheduled = false;
        if (activePopups.includes(instance)) {
          if (renderFn) {
            try { renderFn(instance); } catch (e) { console.error('crash in stream render', e); }
          }
        }
      }, 80);
    }
    }
  });

  return {
    requestId: requestId,
    done: () => { activeStreamHandlers.delete(requestId); }
  };
}

// Drops any in-flight stream registration for a popup being destroyed, so a
// closed popup does not linger in the handler map (and hold its DOM) until a
// stray delta or the final sendResponse happens to arrive.
function cleanupStreamHandlersFor(instance) {
  for (const [requestId, record] of activeStreamHandlers) {
    if (record.instance === instance) activeStreamHandlers.delete(requestId);
  }
}

// --- NEW: Loading indicator markup ---
// The label is message/model text, never trusted HTML, so escape it here.
// withSkeleton adds placeholder lines where the answer will appear.
function buildLoadingHtml(label, withSkeleton) {
  const quoteText = (label && label !== 'Loading...' && label !== 'Thinking...') ? label : getNextLoadingQuote();
  const safeLabel = String(quoteText)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
  const loading = `<div class="ai-popup-loading"><span class="ai-popup-loading-dots"><span class="ai-popup-loading-dot"></span><span class="ai-popup-loading-dot"></span><span class="ai-popup-loading-dot"></span></span><span class="ai-popup-loading-text">${safeLabel}</span></div>`;
  return withSkeleton ? loading + buildSkeletonHtml() : loading;
}

// Line widths read like a short definition: a lead line, a paragraph, then
// a list. Compare cards re-render while waiting, so the pulse is phased to
// the clock (negative delay) — a rebuilt skeleton continues the same beat
// instead of restarting it.
const SKELETON_LINE_WIDTHS = [46, 100, 94, 97, 71, null, 88, 79, 92, 64];
function buildSkeletonHtml() {
  const phase = Math.round(performance.now() % 1600);
  const lines = SKELETON_LINE_WIDTHS.map(w => w === null
    ? '<span class="ai-popup-skeleton-gap"></span>'
    : `<span class="ai-popup-skeleton-line" style="width:${w}%"></span>`).join('');
  return `<div class="ai-popup-skeleton" aria-hidden="true" style="animation-delay:-${phase}ms">${lines}</div>`;
}

// --- UPDATED showPopup ---
function showPopup(x, y, content) {
  ensurePopupFontsInjected();
  // Do NOT remove existing popups. Stack them.

  // Create the isolated container
  const popupContainer = document.createElement('div');
  popupContainer.style.all = 'initial'; // Reset all inherited styles
  popupContainer.style.position = 'fixed';
  popupContainer.style.top = '0';
  popupContainer.style.left = '0';
  popupContainer.style.width = '0';
  popupContainer.style.height = '0';
  // Increment z-index for stacking
  popupContainer.style.zIndex = (baseZIndex + activePopups.length).toString();
  popupContainer.style.pointerEvents = 'none'; // Click-through wrapper
  applyThemeToPopupContainer(popupContainer, currentUiTheme);

  // Attach the shadow root
  const shadow = popupContainer.attachShadow({ mode: 'open' });

  // Inject our styles
  const styleTag = document.createElement('style');
  styleTag.textContent = popupStyles;
  shadow.appendChild(styleTag);

  // Create the popup element
  const popup = document.createElement('div');
  popup.id = 'ai-definition-popup';
  // Non-modal: the page stays usable around it. createSelectors names it
  // after the looked-up text once that is known.
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'AI explanation');

  const contentWrapper = document.createElement('div');
  contentWrapper.id = 'ai-popup-content';
  contentWrapper.innerHTML = buildLoadingHtml(content); // Animated loading indicator
  popup.appendChild(contentWrapper);

  // Set initial position (viewport-relative)
  popup.style.left = `${x}px`;
  popup.style.top = `${y}px`;

  // Add the popup to the shadow DOM
  shadow.appendChild(popup);

  // Add our container to the main page
  document.documentElement.appendChild(popupContainer);

  const instance = {
    container: popupContainer,
    popup: popup, // The inner div
    shadow: shadow,
    isInteracting: false,
    isClickInside: false,
    messages: [],
    showUserQuestions: false, // Default to false
    // --- Multi-model compare state (Issue #27) ---
    // The horizontal card slider IS the answer view; with no models
    // configured the popup renders a setup error instead of asking.
    compareSlots: null,      // one answer card per model while comparing
    compareGen: 0,           // fan-out generation; stale responses are dropped
    compareIndex: 0,         // which model's card is on screen
    compareWord: null,       // the word the current compare cards answer
    comparePrompt: null,     // prompt content chosen when the compare started
    compareFirstMessages: null, // opening turn for custom-question compares
    models: []               // configured models (filled by createSelectors / init)
  };

  chrome.storage.sync.get({ showUserQuestions: false, followupChips: DEFAULT_FOLLOWUP_CHIPS, enableFollowupSuggestions: true }, (data) => {
    instance.showUserQuestions = data.showUserQuestions;
    // Issue #35 chip settings, cached for the card renderer — the compare
    // cards rebuild on every stream tick, so storage reads belong here at
    // popup creation, not in render. Edits apply to the next popup, the
    // same freshness showUserQuestions has.
    instance.followupChips = Array.isArray(data.followupChips) ? data.followupChips : [];
    instance.enableFollowupSuggestions = data.enableFollowupSuggestions !== false;
  });

  makePopupDraggable(instance);
  makePopupResizable(instance);

  activePopups.push(instance);
  return instance;
}

// --- NEW: Drag the popup by its context header ---
// The header is created later (createSelectors), so the mousedown handler
// resolves it at drag time. Positions are clamped so at least 40px of the
// card always stays reachable on screen.
function makePopupDraggable(instance) {
  const popup = instance.popup;
  if (!popup) return;

  popup.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return; // left button only
    const header = popup.querySelector('#ai-popup-context');
    if (!header || !header.contains(e.target)) return;
    if (e.target.closest('button')) return;

    e.preventDefault(); // keep the page's text selection out of the drag

    const rect = popup.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    // Switch from the right-anchored default (adjustPopupPosition) to
    // explicit coordinates pinned at the card's current spot.
    popup.style.right = 'auto';
    popup.style.left = `${rect.left}px`;
    popup.style.top = `${rect.top}px`;

    function onMove(ev) {
      const nx = Math.min(Math.max(ev.clientX - offsetX, 40 - rect.width), window.innerWidth - 40);
      const ny = Math.min(Math.max(ev.clientY - offsetY, 0), window.innerHeight - 40);
      popup.style.left = `${nx}px`;
      popup.style.top = `${ny}px`;
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      popup.style.cursor = '';
      // Once the user placed the popup, stop auto-repositioning it.
      instance.isDragged = true;
    }

    popup.style.cursor = 'grabbing';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

// --- Resizable popup with a remembered size ---
// A grip in the BOTTOM-LEFT corner: the popup opens in the top-right corner,
// so the room to grow is to the left and down. The right edge stays put
// while the left edge and the bottom follow the pointer. The size is saved
// on release and new popups open at it; double-clicking the grip returns to
// the default size. Pointer-only, so the grip is hidden from screen readers.
const POPUP_RESIZE_MIN_WIDTH = 320;
const POPUP_RESIZE_MAX_WIDTH = 900;
const POPUP_RESIZE_MIN_HEIGHT = 280;
const POPUP_RESIZE_MARGIN = 12;

function sanitizePopupSize(size) {
  if (!size || typeof size !== 'object') return null;
  const width = Number(size.width);
  const height = Number(size.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return { width: Math.round(width), height: Math.round(height) };
}

// Limits for a popup whose top edge is at `top` and right edge at `right`
// (viewport px): never past the viewport margins, never below the minimums
// unless the viewport itself is smaller.
function popupSizeLimits(top, right) {
  const margin = POPUP_RESIZE_MARGIN;
  const minWidth = Math.min(POPUP_RESIZE_MIN_WIDTH, window.innerWidth - 2 * margin);
  const maxWidth = Math.max(minWidth, Math.min(POPUP_RESIZE_MAX_WIDTH, right - margin));
  const minHeight = Math.min(POPUP_RESIZE_MIN_HEIGHT, window.innerHeight - 2 * margin);
  const maxHeight = Math.max(minHeight, window.innerHeight - top - margin);
  return { minWidth, maxWidth, minHeight, maxHeight };
}

function applyPopupSize(popup, width, height) {
  popup.style.width = `${width}px`;
  popup.style.maxWidth = 'none';
  popup.style.height = `${height}px`;
  popup.style.maxHeight = 'none';
  popup.classList.add('is-resized');
}

function clearPopupSize(popup) {
  popup.style.width = '';
  popup.style.maxWidth = '';
  popup.style.height = '';
  popup.style.maxHeight = '';
  popup.style.removeProperty('--ai-answer-max');
  popup.classList.remove('is-resized');
}

function makePopupResizable(instance) {
  const popup = instance.popup;
  if (!popup) return;

  // A new popup opens at the saved size, fitted to this viewport (it starts
  // in the top-right corner: 20px from the top and right edges).
  if (savedPopupSize) {
    const limits = popupSizeLimits(20, window.innerWidth - 20);
    applyPopupSize(popup,
      Math.min(Math.max(savedPopupSize.width, limits.minWidth), limits.maxWidth),
      Math.min(Math.max(savedPopupSize.height, limits.minHeight), limits.maxHeight));
  }

  const grip = document.createElement('div');
  grip.className = 'ai-popup-resize-grip';
  grip.title = 'Drag to resize · double-click for the default size';
  grip.setAttribute('aria-hidden', 'true');
  grip.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1.5 2.5l8 8M1.5 7l3.5 3.5"/></svg>';
  popup.appendChild(grip);

  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection while dragging
    e.stopPropagation();
    // Layout size, not getBoundingClientRect: the entry animation's scale
    // transform would skew a drag that starts while the popup opens.
    const startWidth = popup.offsetWidth;
    const startHeight = popup.offsetHeight;
    const rect = popup.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    // The corner placement anchors the right edge (style.right); a dragged
    // popup is anchored by style.left, which must move as the width grows.
    const leftAnchored = popup.style.left && popup.style.left !== 'auto';
    const startLeft = leftAnchored ? parseFloat(popup.style.left) || rect.left : rect.left;
    const right = startLeft + startWidth;
    const limits = popupSizeLimits(rect.top, right);
    grip.setPointerCapture(e.pointerId);
    popup.classList.add('is-resizing');

    const onMove = (ev) => {
      const width = Math.round(Math.min(Math.max(startWidth + (startX - ev.clientX), limits.minWidth), limits.maxWidth));
      const height = Math.round(Math.min(Math.max(startHeight + (ev.clientY - startY), limits.minHeight), limits.maxHeight));
      applyPopupSize(popup, width, height);
      if (leftAnchored) popup.style.left = `${Math.round(right - width)}px`;
    };
    const onEnd = () => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onEnd);
      grip.removeEventListener('pointercancel', onEnd);
      popup.classList.remove('is-resizing');
      if (!popup.classList.contains('is-resized')) return; // a click, not a drag
      const size = { width: Math.round(popup.offsetWidth), height: Math.round(popup.offsetHeight) };
      savedPopupSize = size;
      chrome.storage.local.set({ popupSize: size }, () => { void chrome.runtime.lastError; });
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onEnd);
    grip.addEventListener('pointercancel', onEnd);
  });

  grip.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearPopupSize(popup);
    savedPopupSize = null;
    chrome.storage.local.remove('popupSize', () => { void chrome.runtime.lastError; });
  });

  // Re-fitting the compare slider to the new size is observeCompareLayout's
  // job: it watches the popup's size too.
}

// --- Markdown rendering (shared by the popup and the PDF export) ---
// AI responses arrive as Markdown, so render them to HTML here instead of
// leaking raw `**`, backticks and bullet markers into the UI. The text is
// HTML-escaped first and the only markup produced is what this function
// itself emits, so untrusted model output can never inject elements.
function escapeHtmlText(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderMarkdownHtml(raw) {
  // NUL is the code-span placeholder marker, so it cannot appear in input.
  const text = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');

  // Only http(s)/mailto links are emitted; everything else (javascript:,
  // data:, ...) degrades to plain text.
  function safeUrl(url) {
    try {
      const parsed = new URL(url);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:')
        ? parsed.href
        : null;
    } catch (err) {
      return null;
    }
  }

  // Runs on already-escaped text. Backtick spans are pulled out first (as
  // \u0000<n>\u0000 placeholders) so emphasis/link rules never touch them.
  function renderInline(escaped) {
    const codeSpans = [];
    let out = escaped.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m, ticks, body) => {
      codeSpans.push('<code>' + body.replace(/^ | $/g, '') + '</code>');
      return '\u0000' + (codeSpans.length - 1) + '\u0000';
    });

    // Underscore emphasis (__bold__, _ital_) is intentionally NOT supported:
    // this popup explains code, and rendering `__init__` or `snake_case` as
    // emphasis would corrupt the very names being explained. Asterisk and
    // tilde markers cover what models actually emit.
    out = out.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>');
    out = out.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*(?=\S)([^*\n]*?\S)\*/g, '<em>$1</em>');
    out = out.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');

    // URL part allows one level of balanced parens (wiki links) and an
    // optional "title" suffix: [text](url "title")
    const urlPart = '([^()\\s]*(?:\\([^()]*\\)[^()\\s]*)*)(?:\\s+&quot;[\\s\\S]*?&quot;)?';
    const imageRe = new RegExp('!\\[([^\\]]*)\\]\\(' + urlPart + '\\)');
    const linkRe = new RegExp('\\[([^\\]]*)\\]\\(' + urlPart + '\\)');
    out = out.replace(imageRe, (m, alt, url) => {
      const safe = safeUrl(url);
      // `safe` is a slice of already-escaped text and URL normalization only
      // percent-encodes, so it must NOT be escaped again (double-escaping
      // would corrupt query strings like ?a=1&b=2).
      return safe ? `<a href="${safe}" target="_blank" rel="noopener noreferrer">${alt || safe}</a>` : (alt || m);
    });
    out = out.replace(linkRe, (m, label, url) => {
      const safe = safeUrl(url);
      return safe ? `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label || safe}</a>` : (label || m);
    });

    return out.replace(/\u0000(\d+)\u0000/g, (m, idx) => codeSpans[+idx]);
  }

  // Builds a (possibly nested) list starting at lines[start]; returns the
  // index of the first line after the list.
  function parseList(lines, start) {
    const stack = []; // { ordered, indent, items: [html] }

    function closeTop() {
      const list = stack.pop();
      const tag = list.ordered ? 'ol' : 'ul';
      const html = '<' + tag + '>' + list.items.map(it => '<li>' + it + '</li>').join('') + '</' + tag + '>';
      if (stack.length) {
        const parentItems = stack[stack.length - 1].items;
        parentItems[parentItems.length - 1] += html;
        return null;
      }
      return html;
    }

    let result = '';
    let i = start;
    while (i < lines.length) {
      const m = lines[i].match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
      if (m) {
        const indent = m[1].replace(/\t/g, '  ').length;
        const ordered = /\d/.test(m[2]);
        while (stack.length && (indent < stack[stack.length - 1].indent ||
               (indent === stack[stack.length - 1].indent && ordered !== stack[stack.length - 1].ordered))) {
          const html = closeTop();
          if (html !== null) result += html;
        }
        const top = stack[stack.length - 1];
        if (!top || indent >= top.indent + 2) {
          stack.push({ ordered, indent, items: [] });
        }
        let itemText = m[3];
        const checkbox = itemText.match(/^\[( |x|X)\]\s+(.*)$/);
        if (checkbox) itemText = (checkbox[1].trim() ? '☑ ' : '☐ ') + checkbox[2];
        stack[stack.length - 1].items.push(renderInline(escapeHtmlText(itemText)));
        i++;
      } else if (/^\s{0,3}(#{1,6}\s|>)/.test(lines[i]) || /^\s{0,3}-{3,}\s*$/.test(lines[i])) {
        // Headings, blockquotes and horizontal rules interrupt the list
        // instead of being swallowed into the last item.
        break;
      } else if (lines[i].trim() && stack.length) {
        // Non-list line directly under a list continues the current item.
        const stripped = lines[i].replace(/^\s+/, '');
        const items = stack[stack.length - 1].items;
        if (/^(`{3,}|~{3,})/.test(stripped)) {
          // Indented fenced code under a bullet (models do this often):
          // emit a real code block attached to the item.
          const closeRe = new RegExp('^\\s{0,3}\\' + stripped[0] + '{3,}\\s*$');
          const body = [];
          i++;
          while (i < lines.length && !closeRe.test(lines[i])) {
            body.push(lines[i]);
            i++;
          }
          i++; // past the closing fence (or EOF)
          const indents = body.filter(l => l.trim()).map(l => l.match(/^ */)[0].length);
          const common = indents.length ? Math.min(...indents) : 0;
          items[items.length - 1] += '<pre><code>' + escapeHtmlText(body.map(l => l.slice(common)).join('\n')) + '</code></pre>';
        } else {
          items[items.length - 1] += '<br>' + renderInline(escapeHtmlText(stripped));
          i++;
        }
      } else {
        break;
      }
    }
    while (stack.length) {
      const html = closeTop();
      if (html !== null) result += html;
    }
    return { html: result, next: i };
  }

  const lines = text.split('\n');
  let htmlOut = '';
  let paragraphLines = [];
  let i = 0;

  function flushParagraph() {
    if (!paragraphLines.length) return;
    htmlOut += '<p>' + paragraphLines.map(l => renderInline(escapeHtmlText(l))).join('<br>') + '</p>';
    paragraphLines = [];
  }

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      flushParagraph();
      i++;
      continue;
    }

    // Fenced code block: content is escaped verbatim, no inline parsing.
    // The info string is anything after the fence; only its first token is
    // kept as the language class.
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      flushParagraph();
      const fenceChar = fence[1][0];
      const lang = fence[2].trim().split(/\s+/)[0] || '';
      const closeRe = new RegExp('^\\s{0,3}\\' + fenceChar + '{3,}\\s*$');
      const body = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // skip the closing fence when present, else step past EOF
      htmlOut += '<pre><code' + (lang ? ' class="language-' + escapeHtmlText(lang) + '"' : '') + '>' + escapeHtmlText(body.join('\n')) + '</code></pre>';
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const content = heading[2].replace(/\s+#+\s*$/, '');
      htmlOut += '<h' + level + '>' + renderInline(escapeHtmlText(content)) + '</h' + level + '>';
      i++;
      continue;
    }

    // GFM table: a header row of cells followed by a |---|---| separator.
    const isTableSep = (l) => l.includes('|') && /^\s{0,3}\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(l);
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      flushParagraph();
      const splitRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const aligns = splitRow(lines[i + 1]).map(c => {
        if (c.startsWith(':') && c.endsWith(':')) return 'center';
        if (c.endsWith(':')) return 'right';
        return 'left';
      });
      const headerCells = splitRow(line);
      const alignAttr = (idx) => ` style="text-align:${aligns[idx] || 'left'}"`;
      let t = '<div class="ai-md-table-wrap"><table><thead><tr>';
      headerCells.forEach((c, idx) => { t += `<th${alignAttr(idx)}>${renderInline(escapeHtmlText(c))}</th>`; });
      t += '</tr></thead><tbody>';
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
        const cells = splitRow(lines[j]);
        t += '<tr>';
        headerCells.forEach((_, idx) => { t += `<td${alignAttr(idx)}>${renderInline(escapeHtmlText(cells[idx] ?? ''))}</td>`; });
        t += '</tr>';
        j++;
      }
      t += '</tbody></table></div>';
      htmlOut += t;
      i = j;
      continue;
    }

    if (/^\s{0,3}((-\s*){3,}|(\*\s*){3,}|(_\s*){3,})$/.test(line)) {
      flushParagraph();
      htmlOut += '<hr>';
      i++;
      continue;
    }

    if (/^\s{0,3}>/.test(line)) {
      flushParagraph();
      const inner = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        inner.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      htmlOut += '<blockquote>' + renderMarkdownHtml(inner.join('\n')) + '</blockquote>';
      continue;
    }

    const listMarker = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+/);
    if (listMarker) {
      flushParagraph();
      const parsed = parseList(lines, i);
      htmlOut += parsed.html;
      i = parsed.next;
      continue;
    }

    paragraphLines.push(line);
    i++;
  }
  flushParagraph();

  return htmlOut;
}

// Helper: calculate absolute scroll offset for an element inside a scrolling container
function getAnchorScrollTop(container, el) {
  if (!container || !el) return 0;
  let top = 0;
  let curr = el;
  let reached = false;
  while (curr) {
    if (curr === container) {
      reached = true;
      break;
    }
    top += curr.offsetTop;
    curr = curr.offsetParent;
  }
  if (!reached) {
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return Math.max(0, container.scrollTop + (eRect.top - cRect.top) - 8);
  }
  return Math.max(0, top - 8);
}

// Sources are external search results, so create every element through the DOM
// rather than interpolating titles or URLs into HTML.
function appendCitations(container, citations) {
  const validCitations = citations.filter(citation => {
    if (!citation || typeof citation.url !== 'string') return false;
    try {
      const url = new URL(citation.url);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (error) {
      return false;
    }
  });

  if (validCitations.length === 0) return;

  const details = document.createElement('details');
  details.className = 'ai-popup-citations';

  const summary = document.createElement('summary');
  summary.textContent = `Sources used (${validCitations.length})`;
  details.appendChild(summary);

  const list = document.createElement('ol');
  list.style.margin = '7px 0 0';
  list.style.paddingLeft = '19px';

  validCitations.forEach(citation => {
    const item = document.createElement('li');
    item.style.marginTop = '4px';

    const link = document.createElement('a');
    link.href = citation.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = citation.title || citation.domain || citation.url;
    link.addEventListener('click', event => event.stopPropagation());
    item.appendChild(link);

    const domain = document.createElement('span');
    domain.textContent = ` · ${citation.domain || new URL(citation.url).hostname}`;
    domain.style.opacity = '0.72';
    item.appendChild(domain);
    list.appendChild(item);
  });

  details.appendChild(list);
  container.appendChild(details);
}

// --- Multi-model compare mode (Issue #27) ---
// One question, every configured model, all answering at once. The popup fans
// out one getAiDefinition per model (each with its own requestId so the
// existing streaming plumbing carries every stream independently) and shows
// the answers as labeled sections. Everything a user touches stays familiar:
// one obvious follow-up box, and Save/Copy inside each answer card. A
// per-instance generation counter (compareGen) invalidates late responses
// after a re-ask or a newer fan-out.
const COMPARE_MODEL_CAP = 6;

// Fans the word out to the configured models (capped) — but LAZILY: only the
// first two cards are asked up front. Each further model is asked when the
// user slides onto its card, so a popup with six models only spends tokens
// on the models actually read.
function startCompareLookup(instance, word, customPrompt) {
  const allModels = instance.models || [];
  if (allModels.length === 0) return;
  const models = allModels.slice(0, COMPARE_MODEL_CAP);
  const gen = ++instance.compareGen;

  instance.compareWord = word;
  instance.comparePrompt = customPrompt ?? null;
  instance.compareFirstMessages = null; // word-lookup conversations start from the prompt
  instance.compareIndex = 0; // every new question starts on the first model's card
  instance.compareSlots = models.map(m => ({
    modelId: m.id,
    modelName: m.name,
    messages: [],
    started: false,        // lazy: false until this model is actually asked
    status: 'idle',        // idle | waiting | streaming | done | error
    settled: false,
    errorText: null,
    answerModelName: null,  // who actually answered (set from the response)
    answerModelId: null,    // its id: differs from modelId when a fallback answered
    promptName: null,
    lastRequest: null,
    bodyPinned: false
  }));

  instance.isLoading = true;
  startLoadingQuoteRotation(instance);
  renderCompareView(instance);

  // The follow-up box is shared by every section and stays locked while the
  // card on screen is answering (updateCompareFollowupState). Create it if
  // this popup does not have one yet (compare can start before any
  // single-model answer ever arrived).
  if (!instance.popup.querySelector('#ai-popup-followup-container')) {
    createFollowupInput(instance, word);
  }
  const followupInput = instance.popup.querySelector('#ai-popup-followup-input');
  const followupSend = instance.popup.querySelector('.ai-popup-followup-send');
  if (followupInput) followupInput.disabled = true;
  if (followupSend) followupSend.disabled = true;

  // One card has nothing to swipe to. Otherwise a one-time hint sits beside
  // the pager (a toast here covered the follow-up box and send button).
  if (models.length > 1) {
    showCompareHintOnce(instance, allModels.length > COMPARE_MODEL_CAP
      ? `First ${COMPARE_MODEL_CAP} of ${allModels.length} models · swipe for more`
      : 'Swipe or use arrows to compare');
  }

  // Lazy fan-out: only the primary model is asked up front.
  // Other models answer on demand as soon as you slide to their card.
  ensureCompareSlotLoaded(instance, 0);
  // The first card is usually asked during the render above, before the
  // follow-up box existed, so its lock and Stop button were never applied;
  // settle them now that the box is there.
  updateCompareFollowupState(instance, false);
}

// Asks one model on demand (first visit of its card, or a retry elsewhere).
// A model picked up late joins the conversation at the ORIGINAL question —
// follow-ups, which only already-started models receive, append from there,
// so every card stays a coherent per-model thread.
function ensureCompareSlotLoaded(instance, index) {
  const slots = instance.compareSlots;
  if (!slots || index < 0 || index >= slots.length) return;
  const slot = slots[index];
  if (slot.started) return;

  if (instance.compareFirstMessages && slot.messages.length === 0) {
    // Custom-question popup: the opening turn is a typed question, so the
    // first ask must carry it as conversation history.
    instance.compareFirstMessages.forEach(m => slot.messages.push({ ...m }));
    issueCompareRequest(instance, instance.compareGen, slot, instance.compareWord || 'Custom Question', null, true);
  } else {
    issueCompareRequest(instance, instance.compareGen, slot, instance.compareWord, instance.comparePrompt, false);
  }
}

// Zero-models fallback for a popup that already has its follow-up box (the
// empty hotkey popup): there is nobody to ask, so the typed question gets a
// persistent setup error under the greeting. Reload re-checks storage —
// models configured in the meantime upgrade the popup straight into a
// compare fan-out of the same question.
function showSetupErrorForQuestion(instance, promptToSend, displayText) {
  const contentEl = instance.popup && instance.popup.querySelector('#ai-popup-content');
  if (!contentEl) return;

  if (instance.showUserQuestions && displayText) {
    contentEl.insertAdjacentHTML('beforeend',
      `<div class="ai-chat-row ai-chat-row-user"><div class="ai-chat-bubble">${escapeHtmlText(displayText).replace(/\n/g, '<br>')}</div></div>`);
  }

  const errorId = 'error-' + Date.now();
  const errorText = 'Error: No default AI model configured. Please set one in the options page.';
  contentEl.insertAdjacentHTML('beforeend',
    `<div class="ai-chat-row ai-chat-row-ai"><span class="ai-chat-icon">${iconSvg('sparkles', 13)}</span>` +
    `<div class="ai-chat-text"><span class="ai-popup-error-text">${errorText}</span> ` +
    `<button id="${errorId}-retry" class="ai-popup-retry-btn ai-popup-error-reload">Reload</button></div></div>`);

  setTimeout(() => {
    const retryBtn = instance.popup && instance.popup.querySelector(`#${errorId}-retry`);
    if (!retryBtn) return;
    retryBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      retryBtn.textContent = "Working...";
      retryBtn.style.opacity = "0.7";
      retryBtn.style.cursor = "wait";
      readConfiguredModels(({ models, defaultModelId, customPrompts, defaultPromptId }) => {
        if (!activePopups.includes(instance)) return;
        if (models.length === 0) {
          // Still unconfigured: restore the button; the error row stays.
          retryBtn.textContent = "Reload";
          retryBtn.style.opacity = "";
          retryBtn.style.cursor = "";
          return;
        }
        instance.models = models;
        createSelectors(instance, models, customPrompts, defaultModelId, null, instance.sourceWord || 'Custom Question', defaultPromptId);
        runCompareFollowup(instance, promptToSend, displayText);
      });
    });
  }, 0);
}

// Sends the same question to every model ALREADY in the conversation. Models
// the user has not slid to yet stay idle (un-billed); they join at the
// original question whenever their card is first visited. A model still
// finishing an older turn keeps that answer — the question queues behind it
// (slot.pendingFollowups) and fires when the older answer lands.
function runCompareFollowup(instance, promptToSend, displayText) {
  if (!instance.compareSlots || instance.compareSlots.length === 0) {
    // Compare was enabled on the empty hotkey popup: build the sections now.
    // The typed question is the OPENING turn every model must see, so it is
    // kept as the join seed for late-visited cards.
    const models = (instance.models || []).slice(0, COMPARE_MODEL_CAP);
    if (models.length === 0) {
      // No models to ask — unlock the box, say so, and leave a persistent
      // setup error under the greeting; the typed question must never be
      // silently swallowed.
      updateCompareFollowupState(instance, false);
      showPopupToast(instance, 'No models configured to compare', 'error');
      showSetupErrorForQuestion(instance, promptToSend, displayText);
      return;
    }
    instance.compareWord = instance.sourceWord || 'Custom Question';
    instance.comparePrompt = null;
    instance.compareFirstMessages = [{ role: 'user', content: promptToSend, displayContent: displayText }];
    instance.compareSlots = models.map(m => ({
      modelId: m.id, modelName: m.name, messages: [], started: false, status: 'idle',
      settled: false, errorText: null, answerModelName: null, answerModelId: null, promptName: null, lastRequest: null, bodyPinned: false
    }));
    instance.isLoading = true;
    startLoadingQuoteRotation(instance);
    renderCompareView(instance);
    ensureCompareSlotLoaded(instance, 0);
    return;
  }

  const activeSlots = instance.compareSlots.filter(s => s.started);
  if (activeSlots.length === 0) {
    // Unreachable in practice (slot creation always starts the first two),
    // but if it ever happens the box must unlock rather than stick disabled.
    updateCompareFollowupState(instance, false);
    return;
  }

  const followupId = 'fu_' + Date.now();
  const followup = { promptToSend: promptToSend, displayText: displayText, followupId: followupId };
  const readySlots = [];

  // A straggler still answering an OLDER turn keeps that answer: interrupting
  // it would discard work that may be nearly finished. Instead the question
  // queues behind the turn — settleCompareSlot drains it the moment the older
  // answer lands — so every card still answers every question, in order.
  activeSlots.forEach(slot => {
    if (!slot.settled) {
      (slot.pendingFollowups || (slot.pendingFollowups = [])).push({ ...followup });
      return;
    }
    readySlots.push(slot);
  });

  if (readySlots.length > 0) {
    instance.isLoading = true;
    startLoadingQuoteRotation(instance);
    readySlots.forEach(slot => deliverFollowupToSlot(instance, slot, followup));
  }
}

// Pushes one follow-up question into a SETTLED slot's thread and asks it —
// the shared body of the fan-out (slots that were free) and the queue drain
// (stragglers that finished an older turn after the question was asked).
function deliverFollowupToSlot(instance, slot, followup) {
  const { promptToSend, displayText, followupId } = followup;
  slot.latestFollowupId = followupId;
  slot.pendingFollowupScroll = true;
  slot.bodyPinned = false;
  // A slot whose opening turn never landed anything (a failed or stopped
  // first ask) has an EMPTY thread: the opening question lived only inside
  // that request's payload, and the follow-up alone would reach the model
  // with zero context ("examples of what?"). Seed the original question —
  // the same join seed late-visited cards use in ensureCompareSlotLoaded.
  if (slot.messages.length === 0) {
    if (Array.isArray(instance.compareFirstMessages) && instance.compareFirstMessages.length > 0) {
      instance.compareFirstMessages.forEach(m => slot.messages.push({ ...m }));
    } else {
      const seedWord = instance.compareWord || instance.sourceWord || '';
      if (seedWord && seedWord !== 'Custom Question') {
        slot.messages.push({ role: 'user', content: seedWord, displayContent: seedWord });
      }
    }
  }
  slot.messages.push({ role: 'user', content: promptToSend, displayContent: displayText, followupId: followupId });
  issueCompareRequest(instance, instance.compareGen, slot, instance.compareWord || instance.sourceWord || 'Custom Question', null, true);
}

// One model's share of a fan-out: thinking placeholder, stream registration,
// watchdog, and the request itself. disableFallback keeps the answer honestly
// attributable to this slot's model. Marking the slot started here (not in
// the callers) makes "has this model been billed yet" single-sourced.
function issueCompareRequest(instance, gen, slot, word, customPrompt, isFollowup) {
  slot.started = true;
  slot.stopped = false;
  slot.lastRequest = { word: word, customPrompt: customPrompt ?? null, isFollowup: !!isFollowup };
  slot.status = 'streaming';
  slot.settled = false;
  slot.bodyPinned = false;
  if (isFollowup && slot.latestFollowupId) {
    slot.pendingFollowupScroll = true;
  }
  slot.messages.push({ role: 'assistant', content: initLoadingQuote(instance), isThinking: true, followupId: slot.latestFollowupId });
  renderCompareView(instance);
  // A model just joined the conversation (late-visited card or retry): the
  // follow-up box must lock while it works, exactly as during a fan-out.
  updateCompareFollowupState(instance, false);

  // Request-scoped cancellation state (Issue #24). A slot flag alone cannot
  // guard the sendMessage callback: stop → Regenerate reuses the slot, and a
  // late response from the STOPPED request would settle the new one. The
  // closure keeps its own ref, so only the request it belongs to ignores it.
  const requestState = { requestId: null, cancelled: false };
  slot.activeRequest = requestState;

  const stream = trackAiStream(instance, () => {
    if (slot.settled || requestState.cancelled) return null;
    const msgs = slot.messages;
    const last = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    return (last && last.role === 'assistant') ? last : null;
  }, (inst) => renderCompareView(inst));
  requestState.requestId = stream.requestId;

  const watchdog = createResponseWatchdog(() => {
    if (!activePopups.includes(instance)) return;
    if (gen !== instance.compareGen) return;
    // Already settled (user Stop, or a Regenerate replaced this request):
    // a late timeout must not rewrite the stopped card's state.
    if (slot.settled || requestState.cancelled) return;
    settleCompareSlot(instance, slot, { error: 'The request timed out with no response.' });
  });

  const payload = {
    type: 'getAiDefinition',
    word: word,
    modelId: slot.modelId,
    requestId: stream.requestId,
    disableFallback: true,
    context: instance.implicitContext || undefined
  };
  if (isFollowup) {
    payload.messages = slot.messages.filter(m => !m.isThinking && !m.isError && !m.isStreaming);
  } else if (typeof customPrompt === 'string') {
    payload.customPrompt = customPrompt;
  }

  chrome.runtime.sendMessage(payload, (response) => {
    watchdog.done();
    stream.done();
    if (watchdog.fired()) return; // watchdog already took over this slot
    if (!activePopups.includes(instance)) return;
    if (gen !== instance.compareGen) return; // mode switched / superseded
    if (requestState.cancelled) return; // stopped by the user (Issue #24)
    if (chrome.runtime.lastError) response = { error: chrome.runtime.lastError.message };
    settleCompareSlot(instance, slot, response);
  });
}

// Final render for one model's answer (or failure), plus the shared
// busy-state bookkeeping that gates the follow-up input.
function settleCompareSlot(instance, slot, response) {
  slot.settled = true;
  slot.activeRequest = null; // its cancel path can never matter again
  slot.messages = slot.messages.filter(m => !m.isThinking && !m.isStreaming);

  if (response && !response.error && typeof response.definition === 'string') {
    slot.status = 'done';
    slot.errorText = null;
    slot.answerModelName = response.usedModelName || slot.modelName;
    slot.answerModelId = response.usedModelId || slot.modelId;
    slot.promptName = response.promptName || slot.promptName;
    const assistantMsg = { role: 'assistant', content: response.definition, citations: response.citations || [], followupId: slot.latestFollowupId };
    // Issue #35: contextual chips the model piggybacked onto this reply
    // (the background worker already stripped the [[SUGGESTIONS]] trailer
    // out of `content`). Stored per message so stash/restore and the chip
    // row can find the latest turn's suggestions.
    if (Array.isArray(response.suggestions)) assistantMsg.suggestions = response.suggestions;
    slot.messages.push(assistantMsg);

    chrome.storage.sync.get(['enableHallucinationGuard'], (guardData) => {
      if (!activePopups.includes(instance)) return;
      if (guardData && guardData.enableHallucinationGuard) {
        if (response.usedWebSearch) {
          assistantMsg.searchGrounded = true;
          renderCompareView(instance);
        } else {
          const userMsgs = slot.messages.filter(m => m.role === 'user');
          const originalPrompt = userMsgs.length > 0
            ? userMsgs[userMsgs.length - 1].content
            : (instance.compareWord || instance.sourceWord || 'Definition');

          triggerCompareVerification(instance, slot, assistantMsg, originalPrompt, response.definition);
        }
      }
    });
  } else {
    slot.status = 'error';
    slot.errorText = String((response && response.error) || 'The model returned an empty response.');
  }

  renderCompareView(instance);

  // The shared loading rotation ends only when every asked model has
  // finished; idle (never visited) models are excluded or it would spin
  // forever. The follow-up box itself is gated by updateCompareFollowupState
  // on the card in front, so a settled front card unlocks it even while a
  // background straggler is still streaming here.
  const slots = instance.compareSlots;
  const allSettled = slots && slots.length > 0 && slots.every(s => !s.started || s.settled);
  if (allSettled) {
    instance.isLoading = false;
    stopLoadingQuoteRotation(instance);
  }
  // Refocus the follow-up input the moment the FRONT card's follow-up answer
  // lands — that is the answer the user is waiting to continue from. A
  // background straggler settling seconds later must never steal focus back
  // (the reader may be mid-selection on a card), so only the settling slot
  // BEING the front slot earns the focus; allSettled no longer gates it.
  const frontIndex = slots ? Math.max(0, Math.min(instance.compareIndex || 0, slots.length - 1)) : -1;
  const settlesFrontCard = !!(slots && slots[frontIndex] === slot);
  updateCompareFollowupState(instance, !!(settlesFrontCard && slot.lastRequest && slot.lastRequest.isFollowup));

  // Queue drain: a follow-up asked while this slot was still finishing an
  // older turn waited in slot.pendingFollowups. That answer has now landed
  // (or failed), so the question appends cleanly after it — nothing was
  // interrupted, nothing was lost. One drain per settle keeps a deep queue
  // advancing one turn at a time.
  if (Array.isArray(slot.pendingFollowups) && slot.pendingFollowups.length > 0) {
    const next = slot.pendingFollowups.shift();
    instance.isLoading = true;
    startLoadingQuoteRotation(instance);
    deliverFollowupToSlot(instance, slot, next);
  }
}

// Locks or unlocks the shared follow-up box from live slot state. The gate is
// the card ON SCREEN: while the model you are reading is still answering, a
// question could interleave with its pending reply, so the box stays locked —
// but a straggler finishing an OLDER turn in the background must not block
// the model in front (runCompareFollowup interrupts stragglers instead). The
// Stop button is separate: it tracks ANY live generation, so background
// stragglers can always be aborted from wherever the user is reading.
function updateCompareFollowupState(instance, wasFollowup) {
  if (!instance.popup) return;
  const input = instance.popup.querySelector('#ai-popup-followup-input');
  const send = instance.popup.querySelector('.ai-popup-followup-send');
  if (!input || !send) return;
  const slots = instance.compareSlots || [];
  const front = slots[Math.max(0, Math.min(instance.compareIndex || 0, slots.length - 1))];
  const busy = !!(front && front.started && !front.settled) || !!instance.followupSubmitPending;
  const anyBusy = slots.some(s => s.started && !s.settled);
  input.disabled = busy;
  send.disabled = busy;
  // The mic follows the lock (front card): hidden only while the box is
  // locked. Stop follows generation itself (Issue #24): visible while ANY
  // asked model still runs, so background stragglers stay abortable without
  // swiping to their card.
  const mic = instance.popup.querySelector('.ai-popup-followup-mic');
  const stop = instance.popup.querySelector('.ai-popup-followup-stop');
  if (mic) mic.style.display = busy ? 'none' : '';
  if (stop) {
    stop.style.display = anyBusy ? '' : 'none';
    if (anyBusy) stop.disabled = false;
  }
  // Straggler mode (box unlocked + background generation): mic and Stop are
  // both visible; the class slides Stop left of the mic and widens the
  // input's right padding to match.
  const container = instance.popup.querySelector('#ai-popup-followup-container');
  if (container) container.classList.toggle('ai-popup-followup-straggler', anyBusy && !busy);
  if (!busy && wasFollowup) input.focus();
}

// --- Follow-up action chips (Issue #35) ---
// One-click prompts: the user's customizable static chips (options →
// Follow-up Settings) plus contextual suggestions the answering model
// piggybacked onto its reply through the [[SUGGESTIONS]] trailer — parsed
// and stripped by the background worker, so the answer text never contains
// them. They sit in one row pinned just above the follow-up input, so they
// are always in view instead of below the fold of a long answer. The row is
// a single line (it scrolls sideways when full), so it takes only a chip's
// height from the answer, and it shows the chips of the model card on
// screen — each compare model keeps its OWN suggestions.
const DEFAULT_FOLLOWUP_CHIPS = ['💡 Simpler', '📝 2 Examples', '🏛️ Etymology'];
const FOLLOWUP_CHIPS_MAX = 8;

// The chip labels for one card. Only when the slot's last non-volatile
// message is a settled assistant turn: the chips appear after the AI output
// ends and vanish the moment a new question is asked (the pending turn's
// placeholder becomes the last message).
function followupChipLabels(instance, slot) {
  const msgs = slot && Array.isArray(slot.messages) ? slot.messages : [];
  let lastAnswer = null;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!m || m.isError || m.isThinking || m.isStreaming || m.isStatus) continue;
    if (m.role === 'assistant') lastAnswer = m;
    break; // the first settled message from the end decides
  }
  if (!lastAnswer) return [];

  const chips = [];
  const seen = new Set();
  const addChip = (label) => {
    const text = String(label || '').trim();
    if (!text || seen.has(text.toLowerCase())) return;
    seen.add(text.toLowerCase());
    chips.push(text);
  };
  (Array.isArray(instance.followupChips) ? instance.followupChips : []).forEach(addChip);
  if (instance.enableFollowupSuggestions !== false && Array.isArray(lastAnswer.suggestions)) {
    lastAnswer.suggestions.forEach(addChip);
  }
  return chips.slice(0, FOLLOWUP_CHIPS_MAX);
}

// Syncs the pinned chip row with the card on screen; runs on every compare
// render and slide (applyCompareScroll). The row is rebuilt only when its
// labels change, so a stream re-render never resets its sideways scroll.
// Clicks go through dispatchFollowupText, exactly like a typed question;
// while ANOTHER card is still streaming, the shared pending-followup queue
// absorbs the click, the same straggler behavior the unlocked input has.
function renderPinnedFollowupChips(instance) {
  const popup = instance.popup;
  const followup = popup && popup.querySelector('#ai-popup-followup-container');
  if (!followup) return;
  const slot = (instance.compareSlots || [])[instance.compareIndex || 0] || null;
  const labels = followupChipLabels(instance, slot);
  let row = popup.querySelector('.ai-compare-chips');

  if (labels.length === 0) {
    if (row) row.remove();
    return;
  }
  if (!row) row = buildFollowupChipRow();
  // Just above the input — re-seated every time, since the toolbar mounts
  // itself before the input too and may land after the row.
  if (row.nextElementSibling !== followup) popup.insertBefore(row, followup);

  const key = JSON.stringify(labels);
  if (row.dataset.labels === key) return;
  row.dataset.labels = key;
  const strip = row.querySelector('.ai-compare-chips-strip');
  const dots = row.querySelector('.ai-compare-chip-dots');
  strip.replaceChildren();
  dots.replaceChildren();
  labels.forEach((label, i) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ai-popup-followup-chip';
    chip.textContent = label; // model-authored text, assigned as text only
    chip.title = label;
    chip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      instance.isInteracting = true; // clicking a chip must not dismiss the popup
    });
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      dispatchFollowupText(instance, label);
    });
    strip.appendChild(chip);

    // Mouse-only shortcut (keyboard users Tab through the chips, which
    // scrolls each into view), so it stays out of the Tab order and never
    // takes focus from the input.
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'ai-compare-chip-dot';
    dot.tabIndex = -1;
    dot.title = `Show “${label}”`;
    dot.setAttribute('aria-label', dot.title);
    dot.addEventListener('mousedown', (e) => e.preventDefault());
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      scrollFollowupChipIntoView(strip, i);
    });
    dots.appendChild(dot);
  });
  strip.scrollLeft = 0;
  syncFollowupChipDots(row);
}

// The row is a scrolling strip of chips over a dot pager. The dots follow
// the strip's scroll and size (the popup is resizable), so they appear only
// while some chip is out of view.
function buildFollowupChipRow() {
  const row = document.createElement('div');
  row.className = 'ai-compare-chips';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Suggested follow-up questions');

  const strip = document.createElement('div');
  strip.className = 'ai-compare-chips-strip';
  // A plain mouse wheel scrolls the single-line strip sideways.
  strip.addEventListener('wheel', (e) => {
    if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY;
  }, { passive: false });

  const dots = document.createElement('div');
  dots.className = 'ai-compare-chip-dots';
  dots.hidden = true;

  let frame = 0;
  const sync = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      syncFollowupChipDots(row);
    });
  };
  strip.addEventListener('scroll', sync, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(strip);

  row.appendChild(strip);
  row.appendChild(dots);
  return row;
}

// Shows the dots only while the chips overflow, and fills the dot of every
// chip that is mostly in view.
function syncFollowupChipDots(row) {
  const strip = row.querySelector('.ai-compare-chips-strip');
  const dots = row.querySelector('.ai-compare-chip-dots');
  if (!strip || !dots) return;
  const overflowing = strip.scrollWidth - strip.clientWidth > 1;
  dots.hidden = !overflowing;
  if (!overflowing) return;
  const left = strip.scrollLeft;
  const right = left + strip.clientWidth;
  const chips = strip.children;
  [...dots.children].forEach((dot, i) => {
    const chip = chips[i];
    if (!chip) return;
    const start = chip.offsetLeft;
    const end = start + chip.offsetWidth;
    const shown = Math.min(end, right) - Math.max(start, left);
    dot.classList.toggle('in-view', shown >= chip.offsetWidth * 0.6);
  });
}

// Centers chip `index` in the strip (clamped at both ends, so the first dot
// shows the first chip flush left). Scrolls only the strip — scrollIntoView
// would also scroll the host page.
function scrollFollowupChipIntoView(strip, index) {
  const chip = strip.children[index];
  if (!chip) return;
  const target = chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2;
  const max = strip.scrollWidth - strip.clientWidth;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  strip.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: reduceMotion ? 'auto' : 'smooth' });
}

// Sends `text` as a follow-up exactly as if the user had typed it into the
// box — chips and the input share this path, so the custom follow-up
// message from settings, the lock bookkeeping, and the fan-out behave
// identically for both.
function dispatchFollowupText(instance, text) {
  const clean = String(text || '').trim();
  if (!clean || !instance || !instance.popup) return;
  clearSavedFollowupDraft(instance);
  const input = instance.popup.querySelector('#ai-popup-followup-input');
  const send = instance.popup.querySelector('.ai-popup-followup-send');
  if (input) {
    input.value = '';
    input.disabled = true;
  }
  if (send) send.disabled = true;
  // Hold the lock across the async settings read: a background slot
  // settling in that window must not re-open the box before the fan-out
  // (or its setup-error path) re-evaluates it.
  instance.followupSubmitPending = true;

  chrome.storage.sync.get({ followupCustomMessage: '' }, (settings) => {
    let promptToSend = clean;
    if (settings.followupCustomMessage && settings.followupCustomMessage.trim() !== '') {
      promptToSend += '\n\n' + settings.followupCustomMessage;
    }

    // The question goes to every model's own conversation, rendered as
    // fresh answer cards (or a setup error when no model is configured).
    runCompareFollowup(instance, promptToSend, clean);
    instance.followupSubmitPending = false;
    updateCompareFollowupState(instance, false);
  });
}

// Cancels ONE slot's in-flight request and settles it as stopped, keeping the
// card honest ("stopped" + Regenerate). Used by the Stop button only. A
// queued follow-up would auto-fire the moment this generation settles, so
// stopping also abandons the queue — Stop means "spend no more tokens on this
// card", and the queued questions were already asked and answered on the
// cards that were free.
function interruptCompareSlot(instance, slot) {
  slot.stopped = true;
  slot.pendingFollowups = [];
  const requestState = slot.activeRequest;
  if (requestState) {
    requestState.cancelled = true;
    if (requestState.requestId) {
      activeStreamHandlers.delete(requestState.requestId);
      chrome.runtime.sendMessage(
        { type: 'cancelAiRequest', requestId: requestState.requestId },
        () => { void chrome.runtime.lastError; }
      );
    }
  }
  settleCompareSlot(instance, slot, { error: 'Generation stopped.' });
}

// User-initiated abort (Issue #24): kill every in-flight generation of this
// popup at once — the background request via cancelAiRequest, plus the local
// watchdog/stream registrations so nothing fires afterwards. Each slot settles
// through the normal machinery, which unlocks the follow-up box and leaves the
// conversation intact for the card's Regenerate action.
function stopCompareGeneration(instance) {
  const slots = instance.compareSlots || [];
  let stoppedAny = false;
  slots.forEach(slot => {
    if (!slot.started || slot.settled) return;
    stoppedAny = true;
    interruptCompareSlot(instance, slot);
  });
  if (stoppedAny) renderCompareView(instance);
}

// Re-asks only this model's last question after a failure.
function retryCompareSlot(instance, slot) {
  const info = slot.lastRequest;
  if (!info) return;
  issueCompareRequest(instance, instance.compareGen, slot, info.word, info.customPrompt, info.isFollowup);
}

function latestCompareAnswer(slot) {
  for (let i = slot.messages.length - 1; i >= 0; i--) {
    const m = slot.messages[i];
    if (m.role === 'assistant' && !m.isThinking && !m.isStreaming && !m.isError) return m;
  }
  return null;
}

// The compare view: a horizontal card slider. One model's answer fills the
// popup; the row is dragged (mouse/touch), scrolled (two-finger/trackpad
// horizontal), or driven with arrows and dots, snapping to the nearest card.
// Only each model's LATEST answer shows — earlier turns stay in the
// conversation the model sees, keeping every card a clean current answer.
function renderCompareView(instance) {
  const popup = instance.popup;
  if (!popup) return;
  const contentWrapper = popup.querySelector('#ai-popup-content');
  if (!contentWrapper || !instance.compareSlots) return;
  if (instance.compareDragActive) return; // the slider owns the pixels mid-drag
  instance.savedHistoryRenderers = [];
  if (!instance.savedHistoryData && !instance.savedHistoryLoading) refreshSavedHistory(instance);

  if (!contentWrapper.classList.contains('ai-compare-mode')) {
    contentWrapper.classList.add('ai-compare-mode');
  }
  // Stream renders rebuild the card bodies every ~80ms; carry each card's
  // scroll offset across the rebuild so a reader scrolled up is never yanked.
  const oldBodies = contentWrapper.querySelectorAll('.ai-compare-card .ai-compare-body');
  if (oldBodies.length && instance.compareSlots) {
    instance.compareSlots.forEach((s, i) => {
      if (oldBodies[i] && !s.pendingFollowupScroll) s.bodyScrollTop = oldBodies[i].scrollTop;
    });
  }
  contentWrapper.innerHTML = '';

  // The shared action toolbar is created once and lives outside the wiped
  // content area; the guard makes repeated calls free.
  ensureCompareToolbar(instance);

  try {
    const viewport = document.createElement('div');
    viewport.className = 'ai-compare-viewport';

    const track = document.createElement('div');
    track.className = 'ai-compare-track';

    instance.compareSlots.forEach(slot => {
      const card = document.createElement('div');
      card.className = 'ai-compare-card';
      buildCompareCard(instance, card, slot);
      track.appendChild(card);
    });

    viewport.appendChild(track);
    contentWrapper.appendChild(viewport);
    // Mount or update the compare navigation bar (< • • • 1/N >) outside the
    // scrollable content wrapper so height constraints never push it off-screen or clip it.
    let nav = popup.querySelector('.ai-compare-nav');
    const needed = instance.compareSlots && instance.compareSlots.length >= 2;
    if (!needed) {
      if (nav) nav.remove();
    } else {
      const currentDotCount = nav ? nav.querySelectorAll('.ai-compare-dotnav').length : 0;
      if (!nav || currentDotCount !== instance.compareSlots.length) {
        if (nav) nav.remove();
        nav = buildCompareNav(instance);
        if (nav) {
          const actions = popup.querySelector('.ai-popup-actions.ai-compare-actions-row');
          const followup = popup.querySelector('#ai-popup-followup-container');
          const anchor = actions || followup || null;
          if (anchor) {
            popup.insertBefore(nav, anchor);
          } else {
            contentWrapper.insertAdjacentElement('afterend', nav);
          }
        }
      } else {
        updateCompareNav(instance);
      }
    }

    makeCompareSlider(instance, contentWrapper);
    applyCompareScroll(instance, false);

    // Shift to new follow-up question and followed AI output upon submission
    const cardBodies = contentWrapper.querySelectorAll('.ai-compare-card .ai-compare-body');
    instance.compareSlots.forEach((slot, i) => {
      const cb = cardBodies[i];
      if (!cb) return;

      if (slot.pendingFollowupScroll) {
        const anchorEl = cb.querySelector('[data-followup-anchor="true"]');
        if (anchorEl) {
          const updateScroll = () => {
            if (!cb || !anchorEl.isConnected) return;
            const targetOffset = getAnchorScrollTop(cb, anchorEl);
            cb.scrollTop = targetOffset;
            slot.bodyScrollTop = cb.scrollTop;
            if (cb.scrollTop >= targetOffset - 2 || slot.settled) {
              slot.pendingFollowupScroll = false;
            }
          };
          updateScroll();
          requestAnimationFrame(updateScroll);
          return;
        }
      }

      if (typeof slot.bodyScrollTop === 'number') {
        cb.scrollTop = slot.bodyScrollTop;
        requestAnimationFrame(() => {
          if (cb && cb.isConnected && typeof slot.bodyScrollTop === 'number') {
            cb.scrollTop = slot.bodyScrollTop;
          }
        });
      }
    });
  } catch (err) {
    console.error('Compare render crashed:', err);
    contentWrapper.insertAdjacentHTML('beforeend', '<div class="ai-popup-error-text">Error rendering answers.</div>');
  }
}

// Fills one model's card: status header, answer body (live while streaming,
// preserves reading position without pinning to bottom), and Save/Copy or Retry.
// Cards of never-visited models render a quiet "not asked yet" placeholder —
// sliding onto the card asks the model and replaces it.
function buildCompareCard(instance, card, slot) {
  // --- Card header: status dot, model name, state ---
  // The name only says something new when models are being compared, or
  // when a fallback model answered instead of the one in the picker; a
  // finished answer needs no "done". With nothing to say the header is
  // left out and the answer starts at the top of the card.
  const comparing = (instance.compareSlots || []).length > 1;
  const answeredBy = slot.answerModelName || slot.modelName;
  const fellBack = !!slot.answerModelId && slot.answerModelId !== slot.modelId;
  const showName = comparing || fellBack;

  const status = document.createElement('span');
  status.className = 'ai-compare-status';
  if (slot.status === 'error') {
    status.classList.add('is-error');
    status.innerHTML = iconSvg('xCircle', 12) + '<span>' + (slot.stopped ? 'stopped' : 'failed') + '</span>';
  } else if (slot.status === 'streaming' || slot.status === 'waiting') {
    status.classList.add('is-busy');
    // Questions queued behind this generation (asked while this model was
    // still finishing an older turn) are counted, so waiting is visible
    // instead of the question feeling swallowed.
    const queued = Array.isArray(slot.pendingFollowups) ? slot.pendingFollowups.length : 0;
    status.textContent = queued > 0 ? `answering… (+${queued} queued)` : 'answering…';
  } else if (!slot.started) {
    status.textContent = 'not asked yet';
  }
  const hasStatus = status.childNodes.length > 0;

  if (showName || hasStatus) {
    const header = document.createElement('div');
    header.className = 'ai-compare-header' + (showName ? '' : ' no-name');

    const dot = document.createElement('span');
    dot.className = 'ai-compare-dot ' + (slot.status === 'done' ? 'done' : slot.status === 'error' ? 'error' : slot.status === 'streaming' || slot.status === 'waiting' ? 'streaming' : '');
    header.appendChild(dot);

    if (showName) {
      const name = document.createElement('span');
      name.className = 'ai-compare-model';
      name.textContent = answeredBy;
      name.title = comparing ? answeredBy : `Answered by ${answeredBy}`;
      header.appendChild(name);
    }
    if (hasStatus) header.appendChild(status);
    card.appendChild(header);
  }

  if (!slot.started) {
    const idle = document.createElement('div');
    idle.className = 'ai-compare-idle';
    idle.textContent = 'This model answers as soon as you slide to this card — it is skipped until then to save tokens.';
    card.appendChild(idle);
    return;
  }

  // --- Card body: the model's whole conversation, oldest first ---
  // Follow-up answers stack BELOW earlier ones; they never replace them.
  // The answer in progress (loading or streaming) renders at the end, and
  // a failure keeps the prior turns visible above its Retry row.
  const body = document.createElement('div');
  body.className = 'ai-compare-body';
  const inFlight = slot.status === 'streaming' || slot.status === 'waiting';
  const hasSettledAnswer = slot.messages.some(m => m && m.role === 'assistant' &&
    !m.isThinking && !m.isStatus && !m.isStreaming && !m.isError);
  if (inFlight && !hasSettledAnswer) body.classList.add('ai-compare-body-reserved');
  if (inFlight) body.setAttribute('aria-busy', 'true');
  body.addEventListener('scroll', () => {
    // Preserve manual reading position across stream re-renders
    slot.bodyScrollTop = body.scrollTop;
  });
  body.addEventListener('wheel', () => {
    slot.pendingFollowupScroll = false;
  }, { passive: true });
  body.addEventListener('touchmove', () => {
    slot.pendingFollowupScroll = false;
  }, { passive: true });
  body.addEventListener('pointerdown', () => {
    slot.pendingFollowupScroll = false;
  }, { passive: true });

  appendCompareConversation(instance, body, slot);

  if (slot.status === 'error') {
    const err = document.createElement('div');
    err.className = 'ai-compare-error';
    err.textContent = slot.errorText || 'Something went wrong.';
    body.appendChild(err);
  }
  if (typeof slot.bodyScrollTop === 'number') {
    body.scrollTop = slot.bodyScrollTop;
  }
  card.appendChild(body);

  if (slot.status === 'error') {
    const retryRow = document.createElement('div');
    retryRow.className = 'ai-compare-actions';
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.innerHTML = iconSvg('refresh', 12) + '<span>' + (slot.stopped ? 'Regenerate' : 'Retry') + '</span>';
    retryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      retryBtn.disabled = true;
      retryCompareSlot(instance, slot);
    });
    retryRow.appendChild(retryBtn);
    card.appendChild(retryRow);
    return;
  }
}

function savedWordForTurn(instance, slot, msg) {
  // Determine the word / query title for this specific turn:
  const msgIndex = slot.messages.indexOf(msg);
  let precedingUserMsg = null;
  for (let i = msgIndex - 1; i >= 0; i--) {
    if (slot.messages[i] && slot.messages[i].role === 'user') {
      precedingUserMsg = slot.messages[i];
      break;
    }
  }

  const isFirstAssistantTurn = !slot.messages.slice(0, msgIndex).some(m => m && m.role === 'assistant' && !m.isThinking && !m.isError);
  let baseWord = instance.compareWord;
  if (!baseWord || baseWord === 'Custom Question') {
    const firstUser = slot.messages.find(m => m && m.role === 'user');
    baseWord = (firstUser && (firstUser.displayContent || firstUser.content)) || baseWord || 'Conversation';
  }

  let wordToSave = baseWord;
  const currentQuery = (precedingUserMsg && (precedingUserMsg.displayContent || precedingUserMsg.content)) || '';

  if (isFirstAssistantTurn) {
    wordToSave = baseWord;
  } else {
    wordToSave = baseWord ? `${baseWord}: ${currentQuery || 'Follow-up'}` : (currentQuery || 'Follow-up');
  }
  return wordToSave;
}

function normalizeSavedWord(word) {
  return typeof word === 'string' ? word.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

function savedRelativeTime(timestamp, now = Date.now()) {
  const saved = Date.parse(timestamp);
  if (!Number.isFinite(saved)) return 'date unknown';
  const seconds = Math.max(0, Math.floor((now - saved) / 1000));
  if (seconds < 60) return 'just now';
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    const count = Math.floor(seconds / size);
    if (count) return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  }
}

function refreshSavedHistory(instance) {
  if (!activePopups.includes(instance)) return;
  const generation = (instance.savedHistoryGeneration || 0) + 1;
  instance.savedHistoryGeneration = generation;
  instance.savedHistoryLoading = true;
  chrome.storage.local.get({ history: [], wordLists: [] }, data => {
    if (!activePopups.includes(instance) || generation !== instance.savedHistoryGeneration) return;
    instance.savedHistoryLoading = false;
    if (chrome.runtime.lastError) return;
    instance.savedHistoryData = data;
    (instance.savedHistoryRenderers || []).forEach(render => render());
  });
}

function savedMatchesForTurn(instance, slot, msg) {
  const data = instance.savedHistoryData || {};
  const word = normalizeSavedWord(savedWordForTurn(instance, slot, msg));
  return (Array.isArray(data.history) ? data.history : []).filter(item => item && word && normalizeSavedWord(item.word) === word);
}

function appendSavedHistory(instance, turn, slot, msg) {
  const host = document.createElement('div');
  host.className = 'ai-saved-history';
  turn.appendChild(host);
  const render = () => {
    host.replaceChildren();
    const matches = savedMatchesForTurn(instance, slot, msg);
    if (!matches.length) return;
    const lists = instance.savedHistoryData.wordLists || [];
    const label = item => `Saved in ${(lists.find(list => list.id === item.listId) || {}).name || 'Unlisted'} · ${savedRelativeTime(item.timestamp)}`;
    const details = document.createElement('details');
    details.open = !!msg.savedHistoryOpen;
    details.addEventListener('toggle', () => { msg.savedHistoryOpen = details.open; });
    const summary = document.createElement('summary');
    summary.textContent = label(matches[0]) + (matches.length > 1 ? ` · ${matches.length} meanings` : '');
    details.appendChild(summary);
    matches.forEach(item => {
      const entry = document.createElement('div');
      entry.className = 'ai-saved-entry';
      const caption = document.createElement('div');
      caption.textContent = label(item);
      entry.appendChild(caption);
      const actions = document.createElement('div');
      actions.className = 'ai-saved-actions';
      const preview = document.createElement('div');
      preview.className = 'ai-saved-preview';
      const key = item.id || JSON.stringify([item.timestamp, item.word, item.listId, item.definition]);
      preview.hidden = msg.savedPreviewKey !== key;
      // Stored text is untrusted. Never interpret definitions or notes as HTML.
      preview.textContent = `${item.definition || '(No saved definition)'}\n\nNotes: ${item.notes || item.note || 'None'}\n\nSentence: ${(item.context && item.context.sentence) || 'Not captured'}`;
      const button = (text, handler) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = text;
        btn.addEventListener('click', event => { event.stopPropagation(); handler(btn); });
        actions.appendChild(btn);
        return btn;
      };
      const view = button('View previous', () => {
        preview.hidden = !preview.hidden;
        msg.savedPreviewKey = preview.hidden ? null : key;
        view.setAttribute('aria-expanded', String(!preview.hidden));
      });
      view.setAttribute('aria-expanded', String(!preview.hidden));
      const update = button('Update', () => saveTurnToHistory(instance, slot, msg, update, { previousItem: item }));
      update.disabled = !!msg.isSaved || !!msg.historyWritePending;
      const another = button('Save another meaning', () => saveTurnToHistory(instance, slot, msg, another, { allowDuplicate: true }));
      another.disabled = !!msg.isSaved || !!msg.historyWritePending;
      another.title = 'Save a separate entry in the list chosen with the arrow next to Save';
      entry.append(actions, preview);
      details.appendChild(entry);
    });
    const hint = document.createElement('div');
    hint.textContent = 'Update keeps the original list. For another meaning, choose its list with the arrow next to Save.';
    details.appendChild(hint);
    host.appendChild(details);
  };
  (instance.savedHistoryRenderers ||= []).push(render);
  render();
}

// Saves a specific conversation turn, disclosing existing meanings before
// allowing a duplicate. The worker repeats that check inside its write queue.
function saveTurnToHistory(instance, slot, msg, saveBtn, options = {}) {
  if (!activePopups.includes(instance) || msg.historyWritePending) return;
  if (msg.isSaved) {
    showPopupToast(instance, 'Already saved to list');
    return;
  }
  if (!options.previousItem && !options.allowDuplicate && savedMatchesForTurn(instance, slot, msg).length) {
    msg.savedHistoryOpen = true;
    (instance.savedHistoryRenderers || []).forEach(render => render());
    showPopupToast(instance, 'Already saved — view, update, or save another meaning');
    return;
  }
  const listSelector = instance.listSelector;
  const listId = options.previousItem ? options.previousItem.listId : (listSelector && listSelector.value);
  if (!options.previousItem && (!listId || listId === '__create_new__')) {
    showPopupToast(instance, 'Please select or create a list first', 'error');
    return;
  }
  const wordToSave = savedWordForTurn(instance, slot, msg);

  const { sourceUrl, sourceTitle } = collectSourceMetadata();
  const modelName = slot.answerModelName || slot.modelName || 'AI';
  const promptName = slot.promptName || 'System Default';
  const citations = msg.citations || [];

  if (saveBtn) saveBtn.disabled = true;
  msg.historyWritePending = true;

  chrome.runtime.sendMessage({
    type: options.previousItem ? 'updateSavedMeaning' : 'saveToHistory',
    previousItem: options.previousItem,
    recognizeExisting: true,
    allowDuplicate: !!options.allowDuplicate,
    context: instance.implicitContext || null,
    word: wordToSave,
    definition: msg.content,
    listId: listId,
    modelName: modelName,
    promptName: promptName,
    sourceUrl: sourceUrl,
    sourceTitle: sourceTitle,
    citations: citations
  }, (saveResponse) => {
    msg.historyWritePending = false;
    if (!activePopups.includes(instance)) return;
    if (chrome.runtime.lastError || !saveResponse || saveResponse.status === 'error') {
      if (saveBtn) saveBtn.disabled = false;
      showPopupToast(instance, (saveResponse && saveResponse.error) || 'Failed to save', 'error');
      refreshSavedHistory(instance);
    } else if (saveResponse.status === 'duplicate') {
      if (saveBtn) saveBtn.disabled = false;
      msg.savedHistoryOpen = true;
      refreshSavedHistory(instance);
      showPopupToast(instance, 'Already saved — view, update, or save another meaning');
    } else {
      msg.isSaved = true;
      if (saveBtn && saveBtn.classList.contains('ai-turn-save-btn')) {
        saveBtn.disabled = false;
        saveBtn.classList.add('is-saved');
        saveBtn.title = 'Saved to list';
        saveBtn.setAttribute('aria-label', saveBtn.title);
        saveBtn.innerHTML = iconSvg('bookmarkCheck', 15);
      }
      const valEl = listSelector && listSelector.querySelector('.custom-select-value');
      const listName = valEl ? valEl.textContent : 'list';
      showPopupToast(instance, options.previousItem ? 'Saved meaning updated' : `Saved to ${listName}`);
      renderCompareView(instance);
      refreshSavedHistory(instance);
    }
  });
}

// Renders one model's conversation inside its card body: completed answers as
// separated turns, the live answer streaming at the end, the user's own
// questions only when the "Show your own questions" setting is on (echoing
// the same question on every card would be noise), and per-turn citations.
function appendCompareConversation(instance, body, slot) {
  let drewAny = false;
  let markedFollowupAnchor = false;
  slot.messages.forEach(msg => {
    if (!msg || msg.isError) return;

    const isFollowupStart = slot.latestFollowupId && msg.followupId === slot.latestFollowupId && !markedFollowupAnchor;

    if (msg.role === 'user') {
      if (!instance.showUserQuestions) return;
      const row = document.createElement('div');
      row.className = 'ai-chat-row ai-chat-row-user';
      if (isFollowupStart) {
        row.setAttribute('data-followup-anchor', 'true');
        markedFollowupAnchor = true;
      }
      const bubble = document.createElement('div');
      bubble.className = 'ai-chat-bubble';
      bubble.innerHTML = escapeHtmlText(String(msg.displayContent || msg.content || '')).replace(/\n/g, '<br>');
      row.appendChild(bubble);
      body.appendChild(row);
      drewAny = true;
      return;
    }
    if (msg.role !== 'assistant') return;

    const turn = document.createElement('div');
    turn.className = 'ai-compare-turn' + (msg.isStreaming ? ' ai-compare-turn-live' : '');
    if (isFollowupStart) {
      turn.setAttribute('data-followup-anchor', 'true');
      markedFollowupAnchor = true;
    }
    if (msg.isThinking || msg.isStatus) {
      turn.innerHTML = buildLoadingHtml(msg.content, !!msg.isThinking);
    } else {
      turn.innerHTML = renderMarkdownHtml(String(msg.content || ''));
      if (!msg.isStreaming && Array.isArray(msg.citations) && msg.citations.length > 0) {
        appendCitations(turn, msg.citations);
      }
      if (msg.searchGrounded) {
        appendSearchGroundedBadge(turn);
      }
      if (msg.verification) {
        appendVerificationBadge(turn, msg.verification);
      }
      // Every finished answer has its own bookmark, so any turn (the first
      // answer or any follow-up) can be saved on its own. It saves to the
      // list chosen with the arrow on the toolbar's Save button.
      if (!msg.isStreaming && msg.content) {
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'ai-turn-save-btn' + (msg.isSaved ? ' is-saved' : '');
        saveBtn.title = msg.isSaved ? 'Saved to list' : 'Save this answer to the chosen list';
        saveBtn.setAttribute('aria-label', saveBtn.title);
        saveBtn.disabled = !!msg.historyWritePending;
        saveBtn.innerHTML = iconSvg(msg.isSaved ? 'bookmarkCheck' : 'bookmarkPlus', 15);
        saveBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          saveTurnToHistory(instance, slot, msg, saveBtn);
        });
        turn.prepend(saveBtn);
        appendSavedHistory(instance, turn, slot, msg);
      }
    }
    body.appendChild(turn);
    drewAny = true;
  });
  // Empty conversation: show the thinking placeholder only while an answer is
  // actually expected — a card that failed its FIRST question has nothing in
  // flight, and animated dots above the error would read as a contradiction.
  if (!drewAny && slot.status !== 'error') {
    body.insertAdjacentHTML('beforeend', buildLoadingHtml('Thinking...', true));
  }
  // Follow-up chips are not part of the card: they sit pinned above the
  // input (renderPinnedFollowupChips, run from applyCompareScroll).
}

// Arrows + one dot per model; the dot doubles as that model's status light.
// Everything is a real button: clickable beats draggable for anyone
// uncomfortable with swipe gestures. With a single model configured there is
// nothing to slide — null suppresses the row.
function buildCompareNav(instance) {
  if (!instance.compareSlots || instance.compareSlots.length < 2) return null;

  const nav = document.createElement('div');
  nav.className = 'ai-compare-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'Compare models');

  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'ai-compare-nav-btn ai-compare-nav-prev';
  prev.innerHTML = iconSvg('chevronLeft', 14);
  prev.title = 'Previous model';
  prev.setAttribute('aria-label', prev.title);
  prev.addEventListener('click', (e) => {
    e.stopPropagation();
    slideCompareTo(instance, (instance.compareIndex || 0) - 1, true);
  });

  const dots = document.createElement('span');
  dots.className = 'ai-compare-dots';
  instance.compareSlots.forEach((slot, i) => {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'ai-compare-dotnav';
    d.title = compareDotLabel(slot);
    d.setAttribute('aria-label', d.title);
    d.addEventListener('click', (e) => {
      e.stopPropagation();
      slideCompareTo(instance, i, true);
    });
    dots.appendChild(d);
  });

  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'ai-compare-nav-btn ai-compare-nav-next';
  next.innerHTML = iconSvg('chevronRight', 14);
  next.title = 'Next model';
  next.setAttribute('aria-label', next.title);
  next.addEventListener('click', (e) => {
    e.stopPropagation();
    slideCompareTo(instance, (instance.compareIndex || 0) + 1, true);
  });

  const counter = document.createElement('span');
  counter.className = 'ai-compare-counter';
  counter.setAttribute('aria-hidden', 'true');
  counter.textContent = `${(instance.compareIndex || 0) + 1} / ${instance.compareSlots.length}`;

  nav.appendChild(prev);
  nav.appendChild(dots);
  nav.appendChild(counter);
  nav.appendChild(next);
  if (instance.compareHint) nav.appendChild(buildCompareHint(instance.compareHint));
  return nav;
}

// --- One-time "how to compare" hint beside the pager ---
// Shown on the first multi-model popup only (a flag in local storage), and
// dismissed as soon as the user moves to another card — at that point they
// know how the slider works.
const COMPARE_HINT_SHOWN_KEY = 'compareHintShown';

function buildCompareHint(text) {
  const hint = document.createElement('span');
  hint.className = 'ai-compare-hint';
  hint.textContent = text;
  return hint;
}

function showCompareHintOnce(instance, text) {
  chrome.storage.local.get({ [COMPARE_HINT_SHOWN_KEY]: false }, (data) => {
    if (chrome.runtime.lastError || !data || data[COMPARE_HINT_SHOWN_KEY]) return;
    if (!activePopups.includes(instance) || !instance.compareSlots || instance.compareSlots.length < 2) return;
    chrome.storage.local.set({ [COMPARE_HINT_SHOWN_KEY]: true }, () => { void chrome.runtime.lastError; });
    instance.compareHint = text;
    const nav = instance.popup && instance.popup.querySelector('.ai-compare-nav');
    if (nav && !nav.querySelector('.ai-compare-hint')) nav.appendChild(buildCompareHint(text));
  });
}

function dismissCompareHint(instance) {
  if (!instance.compareHint) return;
  instance.compareHint = null;
  const hint = instance.popup && instance.popup.querySelector('.ai-compare-hint');
  if (hint) hint.remove();
}

function slideCompareTo(instance, index, animate) {
  if (!instance.compareSlots || instance.compareSlots.length === 0) return;
  const n = instance.compareSlots.length;
  const target = Math.max(0, Math.min(index, n - 1));
  if (target !== (instance.compareIndex || 0)) dismissCompareHint(instance);
  instance.compareIndex = target;
  applyCompareScroll(instance, animate);
}

// Positions the track on the current card and refreshes arrows/dots/counter.
// Landing on a card is the lazy-load trigger: that model is asked now if it
// has not been asked yet — and ONLY that model. No lookahead beyond the
// opening pair: sliding must never bill a model the user has not moved to.
function applyCompareScroll(instance, animate) {
  const popup = instance.popup;
  if (!popup) return;
  const viewport = popup.querySelector('.ai-compare-viewport');
  const track = popup.querySelector('.ai-compare-track');
  if (!viewport || !track || !instance.compareSlots) return;
  const n = instance.compareSlots.length;
  instance.compareIndex = Math.max(0, Math.min(instance.compareIndex || 0, n - 1));
  track.classList.toggle('animating', !!animate);
  viewport.classList.toggle('animating', !!animate);
  layoutCompareTrack(instance);
  observeCompareLayout(instance);

  updateCompareNav(instance);
  updateCompareSaveButton(instance);
  renderPinnedFollowupChips(instance);
  ensureCompareSlotLoaded(instance, instance.compareIndex);
  // The lock follows the card in front, so every landing (slide, arrow, dot,
  // wheel — this also runs on each render) must re-evaluate it: arriving on a
  // still-answering card locks the box, returning to a finished one reopens it.
  updateCompareFollowupState(instance, false);
}

// Positions the track on the current card and sizes the viewport to it:
// the slider moves by the viewport's pixel width, and the viewport hugs the
// visible card's height. A user-sized popup also caps the answer body at the
// room its content area has (--ai-answer-max). Pure layout — safe to re-run
// whenever a size changes (observeCompareLayout).
// One slide's distance: a card's width plus the track's gap between cards.
function compareSlideStep(viewport, track) {
  return (viewport.clientWidth || 1) + (parseFloat(getComputedStyle(track).columnGap) || 0);
}

function layoutCompareTrack(instance) {
  const popup = instance.popup;
  const viewport = popup && popup.querySelector('.ai-compare-viewport');
  const track = popup && popup.querySelector('.ai-compare-track');
  if (!viewport || !track || !instance.compareSlots) return;
  track.style.transform = `translateX(${-(instance.compareIndex || 0) * compareSlideStep(viewport, track)}px)`;

  const activeCard = track.querySelectorAll('.ai-compare-card')[instance.compareIndex || 0];
  if (!activeCard) return;
  if (popup.classList.contains('is-resized')) {
    const contentEl = popup.querySelector('#ai-popup-content');
    const activeBody = activeCard.querySelector('.ai-compare-body');
    if (contentEl && activeBody) {
      const cardChrome = activeCard.offsetHeight - activeBody.offsetHeight;
      popup.style.setProperty('--ai-answer-max', `${Math.max(80, contentEl.clientHeight - cardChrome - 4)}px`);
    }
  }
  const cardHeight = activeCard.offsetHeight;
  if (cardHeight > 0 && viewport.style.height !== `${cardHeight}px`) {
    viewport.style.height = `${cardHeight}px`;
  }
}

// The viewport's height is a measured pixel value, so it must follow every
// later size change, not only renders: the footer and toolbar mount after
// the first card is drawn (shrinking a user-sized popup's content area),
// the window or the popup gets resized, fonts settle. One observer per popup
// watches the popup, its content area and the visible card, and re-runs the
// layout at most once per frame. Without it the first answer's skeleton was
// measured too early and clipped out of view.
function observeCompareLayout(instance) {
  const popup = instance.popup;
  if (!popup || typeof ResizeObserver !== 'function') return;
  if (!instance.compareLayoutObserver) {
    let framePending = false;
    instance.compareLayoutObserver = new ResizeObserver(() => {
      if (framePending) return;
      framePending = true;
      requestAnimationFrame(() => {
        framePending = false;
        if (activePopups.includes(instance) && instance.compareSlots && !instance.compareDragActive) {
          layoutCompareTrack(instance);
        }
      });
    });
  }
  const observer = instance.compareLayoutObserver;
  const content = popup.querySelector('#ai-popup-content');
  const activeCard = popup.querySelectorAll('.ai-compare-track .ai-compare-card')[instance.compareIndex || 0];
  if (instance.compareObservedCard === activeCard && instance.compareObservedContent === content) return;
  observer.disconnect();
  observer.observe(popup);
  if (content) observer.observe(content);
  if (activeCard) observer.observe(activeCard);
  instance.compareObservedCard = activeCard;
  instance.compareObservedContent = content;
}

function updateCompareNav(instance) {
  const popup = instance.popup;
  if (!popup || !instance.compareSlots) return;
  const prev = popup.querySelector('.ai-compare-nav-prev');
  const next = popup.querySelector('.ai-compare-nav-next');
  const dots = popup.querySelectorAll('.ai-compare-dotnav');
  const counter = popup.querySelector('.ai-compare-counter');
  const idx = instance.compareIndex || 0;
  const n = instance.compareSlots.length;
  if (prev) prev.disabled = idx <= 0;
  if (next) next.disabled = idx >= n - 1;
  if (counter) counter.textContent = `${idx + 1} / ${n}`;
  dots.forEach((d, i) => {
    d.classList.toggle('active', i === idx);
    const slot = instance.compareSlots[i];
    d.classList.toggle('done', !!slot && slot.status === 'done');
    d.classList.toggle('error', !!slot && slot.status === 'error');
    // The dots are built once per model count, so their status text is
    // refreshed here or it would stay at "answering…" forever.
    if (slot) {
      d.title = compareDotLabel(slot);
      d.setAttribute('aria-label', d.title);
    }
    if (i === idx) d.setAttribute('aria-current', 'true');
    else d.removeAttribute('aria-current');
  });
}

function compareDotLabel(slot) {
  const state = slot.status === 'done' ? 'answered'
    : slot.status === 'error' ? 'failed'
    : slot.started ? 'answering…' : 'not asked yet';
  return `${slot.modelName} — ${state}`;
}

// Wires the slider gestures ONCE per popup (listeners live on the persistent
// #ai-popup-content wrapper, so compare re-renders never orphan them):
// pointer drag with rubber-banded edges and snap-to-card release, and
// horizontal wheel/two-finger scroll (vertical scrolling stays native).
function makeCompareSlider(instance, wrapper) {
  if (instance.compareSliderBound) return;
  instance.compareSliderBound = true;

  let drag = null; // { startX, base, cardWidth, track, moved, lastDx }

  wrapper.addEventListener('pointerdown', (e) => {
    if (!instance.compareSlots) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Drags start on the card itself, never on its buttons and links.
    if (e.target.closest('button, a, input, textarea, .ai-compare-actions')) return;
    // Mouse drags begin on the card CHROME (header, nav, idle/error areas)
    // only: the answer body must keep native text selection, because
    // selecting a word inside an answer to look it up again is a core flow.
    // Touch and pen swipes — where selection is long-press based — may start
    // anywhere on the card.
    if (e.pointerType === 'mouse' &&
        !e.target.closest('.ai-compare-header, .ai-compare-nav, .ai-compare-idle, .ai-compare-error')) {
      return;
    }
    const viewport = wrapper.querySelector('.ai-compare-viewport');
    const track = wrapper.querySelector('.ai-compare-track');
    if (!viewport || !track) return;
    const cardWidth = viewport.clientWidth || 1;
    const step = compareSlideStep(viewport, track);
    track.classList.remove('animating');
    viewport.classList.remove('animating');
    drag = {
      startX: e.clientX,
      base: -(instance.compareIndex || 0) * step,
      step: step,
      cardWidth: cardWidth,
      track: track,
      moved: false,
      lastDx: 0
    };
  });

  const onMove = (e) => {
    if (!drag) return;
    if (!activePopups.includes(instance)) { drag = null; instance.compareDragActive = false; return; }
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 6) return; // still a click/scroll, not a drag
    drag.moved = true;
    drag.lastDx = dx;
    instance.compareDragActive = true;

    const n = instance.compareSlots.length;
    let t = drag.base + dx;
    // Rubber-band past either end so edges feel solid, not empty.
    if (t > 0) t *= 0.35;
    const min = -(n - 1) * drag.step;
    if (t < min) t = min + (t - min) * 0.35;
    drag.track.style.transform = `translateX(${t}px)`;
    if (e.cancelable) e.preventDefault();
  };
  window.addEventListener('pointermove', onMove, { passive: false });

  const endDrag = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    instance.compareDragActive = false;
    if (!d.moved) return;

    // Releasing a drag just above a link/button must not click through, but
    // only for a heartbeat — a lingering swallow would eat the user's NEXT
    // deliberate click (e.g. Save) seconds later.
    instance.compareSuppressClickUntil = Date.now() + 120;

    const threshold = Math.min(80, d.cardWidth * 0.25);
    let idx = instance.compareIndex || 0;
    if (d.lastDx < -threshold) idx += 1;
    else if (d.lastDx > threshold) idx -= 1;
    slideCompareTo(instance, idx, true);
    renderCompareView(instance); // catch up on any renders skipped mid-drag
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // The window-level listeners outlive the popup's DOM; drop them when the
  // popup is destroyed so closed popups cannot accumulate in memory.
  instance.compareSliderCleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    drag = null;
  };

  wrapper.addEventListener('click', (e) => {
    if (Date.now() < (instance.compareSuppressClickUntil || 0)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  wrapper.addEventListener('wheel', (e) => {
    if (!instance.compareSlots) return;
    // Two-finger/trackpad sideways scroll drives the slider; vertical
    // scrolling inside the answer stays with the page/card.
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    if (Math.abs(e.deltaX) < 4) return;
    e.preventDefault();
    const now = Date.now();
    if (instance.compareWheelLockUntil && now < instance.compareWheelLockUntil) return;
    slideCompareTo(instance, (instance.compareIndex || 0) + (e.deltaX > 0 ? 1 : -1), true);
    // One gesture = one card: trackpads emit long event streams.
    instance.compareWheelLockUntil = now + 250;
  }, { passive: false });
}

// The compare view's shared action row (Read aloud, Save-as-PDF, and a
// split Save button whose arrow picks the list the answers' bookmarks also
// save into), seated between the slider and the follow-up box. Every button
// resolves the card CURRENTLY on screen at click time, so one row serves
// all models.
function ensureCompareToolbar(instance) {
  const popup = instance.popup;
  if (!popup) return;
  if (popup.querySelector('.ai-popup-actions.ai-compare-actions-row')) return;
  if (instance.compareToolbarPending) return; // a build is already in flight
  instance.compareToolbarPending = true;

  chrome.runtime.sendMessage({ type: 'getWordLists' }, (response) => {
    instance.compareToolbarPending = false;
    if (!activePopups.includes(instance)) return;
    if (popup.querySelector('.ai-popup-actions.ai-compare-actions-row')) return;

    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'ai-popup-actions ai-compare-actions-row';

    const mount = () => {
      // Seat the toolbar between the answer slider and the follow-up input.
      const followup = popup.querySelector('#ai-popup-followup-container');
      if (followup) popup.insertBefore(actionsContainer, followup);
      else popup.appendChild(actionsContainer);
    };

    if (!response || !response.lists || response.lists.length === 0) {
      // No lists yet: keep every other control alive, only saving is gated.
      const hint = document.createElement('span');
      hint.textContent = 'Create a list in Settings to enable Save.';
      hint.style.opacity = '0.8';
      hint.style.fontSize = '13px';
      actionsContainer.appendChild(hint);
      mount();
      return;
    }

    const lists = response.lists;
    const validListId = lists.some(l => l.id === response.lastUsedListId)
      ? response.lastUsedListId
      : lists[0].id;

    // Target resolution happens at CLICK time: the toolbar follows whatever
    // card the user slid to, without rebuilding on every render.
    const visibleSlot = () => (instance.compareSlots || [])[instance.compareIndex || 0] || null;
    const visibleAnswer = () => {
      const slot = visibleSlot();
      return slot ? latestCompareAnswer(slot) : null;
    };
    // --- Read aloud (same button id so toggleSpeech can swap its icon) ---
    // Headphones, not a speaker: the speaker beside the word only
    // pronounces the word; this reads the whole answer.
    const speakButton = document.createElement('button');
    speakButton.type = 'button';
    speakButton.id = 'ai-popup-speak-btn';
    speakButton.innerHTML = iconSvg('headphones', 16);
    speakButton.title = 'Read this answer aloud';
    speakButton.setAttribute('aria-label', speakButton.title);
    speakButton.onclick = (e) => {
      e.stopPropagation();
      const answer = visibleAnswer();
      if (!answer) { showPopupToast(instance, 'Nothing to read yet'); return; }
      toggleSpeech(instance, answer.content);
    };

    // --- Save as PDF: exports the visible model's own conversation ---
    const pdfButton = document.createElement('button');
    pdfButton.type = 'button';
    pdfButton.id = 'ai-popup-pdf-btn';
    pdfButton.innerHTML = iconSvg('fileText', 16);
    pdfButton.title = 'Save this conversation as PDF';
    pdfButton.setAttribute('aria-label', pdfButton.title);
    pdfButton.onclick = (e) => {
      e.stopPropagation();
      const slot = visibleSlot();
      const answer = slot && latestCompareAnswer(slot);
      if (!slot || !answer) { showPopupToast(instance, 'Nothing to save yet — wait for the answer'); return; }
      saveConversationAsPdf(instance, slot.messages, slot.answerModelName || slot.modelName);
    };

    // --- Save: one split button. The main part saves the answer on screen
    // to the chosen list; the arrow beside it opens the list picker (same
    // component + "create new" flow as before, its label hidden because the
    // Save button already names the list). Each answer's own bookmark saves
    // that particular answer into the same list.
    const saveGroup = document.createElement('div');
    saveGroup.className = 'ai-save-split';
    const saveButton = document.createElement('button');
    saveButton.type = 'button';
    saveButton.id = 'ai-popup-save-btn';
    saveButton.className = 'ai-save-main';
    saveButton.onclick = (e) => {
      e.stopPropagation();
      const slot = visibleSlot();
      const answer = slot && latestCompareAnswer(slot);
      if (!slot || !answer) { showPopupToast(instance, 'Nothing to save yet — wait for the answer'); return; }
      saveTurnToHistory(instance, slot, answer, saveButton);
    };
    saveGroup.appendChild(saveButton);

    let listSelector;
    function recreateDropdown(listsToUse, currentVal) {
      const previousSelector = listSelector;
      listSelector = createCustomDropdown(listsToUse, currentVal, (val) => {
        if (val === "__create_new__") {
          instance.isInteracting = true;
          const newListName = prompt("Enter a name for the new list:");
          instance.isInteracting = false;
          if (newListName && newListName.trim()) {
            chrome.runtime.sendMessage({ type: "createList", listName: newListName.trim() }, (resp) => {
              if (resp && resp.success) {
                listsToUse.push(resp.newList);
                recreateDropdown(listsToUse, resp.newList.id);
              } else {
                showPopupToast(instance, "Failed to create list", 'error');
                listSelector.value = validListId;
                updateCompareSaveButton(instance);
              }
            });
          } else {
            listSelector.value = validListId;
          }
        }
        updateCompareSaveButton(instance);
      }, { showCreateNew: true });

      setDropdownAriaPrefix(listSelector, 'List to save to');
      // Only the arrow shows (the Save button names the list), so its
      // tooltip says what it does rather than repeating the list name.
      const listTrigger = listSelector.querySelector('.custom-select');
      if (listTrigger) {
        listTrigger.dataset.fixedTitle = 'Choose the list to save to';
        listTrigger.title = listTrigger.dataset.fixedTitle;
      }
      instance.listSelector = listSelector;

      // On re-creation (e.g. after "Create New List"), swap the new dropdown
      // in where the old one sat.
      if (previousSelector && previousSelector.parentNode) {
        previousSelector.parentNode.replaceChild(listSelector, previousSelector);
      } else {
        saveGroup.appendChild(listSelector);
      }
      updateCompareSaveButton(instance);
    }
    recreateDropdown(lists, validListId);

    actionsContainer.appendChild(speakButton);
    actionsContainer.appendChild(pdfButton);
    actionsContainer.appendChild(saveGroup);
    mount();
    updateCompareSaveButton(instance);
  });
}

// Syncs the split Save button with the answer on screen: disabled until
// there is a finished answer (or while its save is in flight), "Saved" once
// that answer is in a list, otherwise "Save to <chosen list>".
function updateCompareSaveButton(instance) {
  const popup = instance.popup;
  const button = popup && popup.querySelector('#ai-popup-save-btn');
  if (!button) return;
  const slot = (instance.compareSlots || [])[instance.compareIndex || 0] || null;
  const answer = slot ? latestCompareAnswer(slot) : null;
  const valueEl = instance.listSelector && instance.listSelector.querySelector('.custom-select-value');
  const listName = valueEl && instance.listSelector.value !== '__create_new__' ? valueEl.textContent : 'list';
  const saved = !!(answer && answer.isSaved);

  button.disabled = !answer || !!answer.historyWritePending;
  button.classList.toggle('is-saved', saved);
  button.innerHTML = iconSvg(saved ? 'bookmarkCheck' : 'bookmarkPlus', 15);
  const label = document.createElement('span');
  label.className = 'ai-save-label';
  label.textContent = saved ? 'Saved' : `Save to ${listName}`;
  button.appendChild(label);
  button.title = saved ? 'The latest answer is saved'
    : answer ? `Save the latest answer to ${listName}` : 'Save becomes available when the answer is ready';
}

// --- Function to create the model and prompt selectors ---
function createSelectors(instance, models, prompts, currentModelId, currentPromptContent, selectedText, defaultPromptId) {
  const popup = instance.popup;
  if (!popup) return;

  // Remove existing container if present
  const existingContainer = popup.querySelector('#ai-popup-selectors-container');
  if (existingContainer) {
    existingContainer.remove();
  }
  const existingContext = popup.querySelector('#ai-popup-context');
  if (existingContext) {
    existingContext.remove();
  }

  const activeModel = models.find(model => model.id === currentModelId) || models[0];
  const dialogSubject = selectedText === 'Custom Question' ? '' : String(selectedText || '').trim();
  popup.setAttribute('aria-label', dialogSubject
    ? `AI explanation: ${dialogSubject.length > 80 ? dialogSubject.slice(0, 79) + '…' : dialogSubject}`
    : 'Ask AI');
  const context = document.createElement('div');
  context.id = 'ai-popup-context';

  const contextCopy = document.createElement('div');
  contextCopy.className = 'ai-popup-context-copy';
  const contextQuery = document.createElement('div');
  contextQuery.className = 'ai-popup-context-query';
  contextQuery.textContent = selectedText === 'Custom Question' ? 'Ask anything' : selectedText;
  contextQuery.title = contextQuery.textContent;
  contextCopy.append(contextQuery);

  // Direct pronunciation (Issue #37): an inline speaker next to the word
  // header that reads ONLY the word (the toolbar's speak button reads the
  // whole definition), plus an IPA badge that fills in asynchronously from
  // a cached model side-ask. The cluster is a DICTIONARY affordance, so it
  // renders only for single-term lookups — the same gate the badge fetch
  // and the worker's getWordPronunciation apply (≤3 words, ≤50 chars,
  // after trimming adjacent punctuation so "ephemeral." and "ephemeral"
  // share one term). Longer passage selections keep a clean header:
  // the toolbar's speak button already reads the full definition.
  // "Custom Question" is the empty hotkey popup's sentinel, not a real
  // term — no controls there.
  const headerWord = selectedText === 'Custom Question' ? '' : normalizePronunciationTerm(selectedText);
  const headerWordCount = headerWord ? headerWord.split(/\s+/).length : 0;
  if (headerWord && headerWordCount <= 3 && headerWord.length <= 50) {
    const pronounceButton = document.createElement('button');
    pronounceButton.type = 'button';
    pronounceButton.id = 'ai-popup-pronounce-btn';
    pronounceButton.className = 'ai-popup-pronounce-btn';
    pronounceButton.innerHTML = iconSvg('volume', 14);
    pronounceButton.title = `Pronounce "${headerWord}"`;
    pronounceButton.setAttribute('aria-label', pronounceButton.title);
    pronounceButton.onclick = (e) => {
      e.stopPropagation();
      toggleWordSpeech(instance, headerWord);
    };
    contextCopy.append(pronounceButton);

    const ipaBadge = document.createElement('span');
    ipaBadge.id = 'ai-popup-ipa-badge';
    ipaBadge.className = 'ai-popup-ipa-badge';
    ipaBadge.hidden = true;
    contextCopy.append(ipaBadge);

    requestHeaderPronunciation(instance, headerWord, currentModelId, ipaBadge);
  }

  // Top-right window Pin button (stays pinned on screen)
  // Kept in the title header row (#ai-popup-context) so it reads as part of
  // the header, not a floating control. No DOM move — alignment only.
  // The tooltip says what pinning does: a pinned popup ignores outside
  // clicks and Esc (removeAllPopups / removeLastPopup skip it).
  const pinTitle = () => instance.isPinned
    ? 'Pinned: stays open when you click the page or press Esc. Click to unpin.'
    : 'Pin: keep this popup open when you click the page or press Esc';
  const pinButton = document.createElement('button');
  pinButton.type = 'button';
  pinButton.id = 'ai-popup-pin-btn';
  pinButton.innerHTML = iconSvg('pin', 15);
  pinButton.title = pinTitle();
  pinButton.setAttribute('aria-label', pinButton.title);
  pinButton.setAttribute('aria-pressed', instance.isPinned ? 'true' : 'false');
  pinButton.classList.toggle('pinned', !!instance.isPinned);
  pinButton.onclick = (e) => {
    e.stopPropagation();
    instance.isPinned = !instance.isPinned;
    pinButton.classList.toggle('pinned', instance.isPinned);
    pinButton.title = pinTitle();
    pinButton.setAttribute('aria-label', pinButton.title);
    pinButton.setAttribute('aria-pressed', instance.isPinned ? 'true' : 'false');
  };

  context.append(contextCopy, pinButton);

  const container = document.createElement('div');
  container.id = 'ai-popup-selectors-container';

  // Compare mode needs the model list at toggle time; every path that builds
  // selectors passes through here, so this is the one place to cache it.
  instance.models = models;

  // --- Model Selector ---
  // Uses the themed custom dropdown (same component as the save-list picker)
  // so the open list matches the popup's design; a native <select> panel is
  // OS-drawn and cannot be styled. Value semantics are unchanged: the id of
  // the chosen model, falling back to the first model when none matches.
  let lastModelId = activeModel ? activeModel.id : undefined;
  const modelSelector = createCustomDropdown(
    models.map(model => ({ id: model.id, name: model.name })),
    lastModelId,
    (val) => {
      // Native selects fire change only for a DIFFERENT choice; re-picking the
      // current model must not redefine (which flags follow-ups for retry).
      if (val === lastModelId) return;
      lastModelId = val;
      triggerRedefine();
    },
    { direction: 'down' }
  );

  // --- Prompt Selector ---
  // Item ids are prompt CONTENT strings ('' = System Default), matching what
  // startCompareLookup expects as customPrompt — identical to the old
  // <select>, which also used content as the option value.
  let promptSelector;
  let lastPromptValue;
  const selectorPrompts = Array.isArray(prompts) ? prompts : [];
  const hasExplicitCustomPrompt = typeof currentPromptContent === 'string' && currentPromptContent.length > 0;
  if (selectorPrompts.length > 0 || hasExplicitCustomPrompt) {
    const promptItems = [{
      id: '',
      name: defaultPromptId === 'system' ? 'System Default (Default)' : 'System Default'
    }];
    selectorPrompts.forEach(prompt => {
      promptItems.push({
        id: prompt.content,
        name: prompt.id === defaultPromptId ? `${prompt.name} (Default)` : prompt.name
      });
    });
    // A task captured by a selection button or a restored conversation still
    // applies when its saved prompt has since been edited or deleted.
    if (hasExplicitCustomPrompt && !selectorPrompts.some(p => p.content === currentPromptContent)) {
      promptItems.push({ id: currentPromptContent, name: 'Custom Prompt' });
    }

    // Explicit prompt content (including '' for System Default) wins;
    // otherwise use the configured default, then System Default.
    let initialPromptValue;
    if (hasExplicitCustomPrompt) {
      initialPromptValue = currentPromptContent;
    } else if (currentPromptContent === '') {
      initialPromptValue = '';
    } else {
      const def = defaultPromptId === 'system' ? null : selectorPrompts.find(p => p.id === defaultPromptId);
      initialPromptValue = def ? def.content : '';
    }
    lastPromptValue = initialPromptValue;

    promptSelector = createCustomDropdown(promptItems, initialPromptValue, (val) => {
      if (val === lastPromptValue) return; // change-only-on-different-choice, like native
      lastPromptValue = val;
      syncPromptCompact();
      triggerRedefine();
    }, { direction: 'down' });
  } else {
    lastPromptValue = '';
    promptSelector = createCustomDropdown(
      [{ id: '', name: 'No Custom Prompts' }],
      '',
      null,
      { direction: 'down', disabled: true }
    );
  }

  // Keep the historical ids: follow-up sends read the live model via
  // popup.querySelector('#ai-popup-model-selector').value, and the component
  // exposes the same .value contract on its container element.
  // Wrapping in .selector-field preserves the ids and .value — the wrapper
  // is layout-only and never queried for a value.
  modelSelector.id = 'ai-popup-model-selector';
  promptSelector.id = 'ai-popup-prompt-selector';

  // P0 hierarchy: Model = primary (accent fill + zap icon), Prompt = ghost.
  // Labels disambiguate the two pills without changing value semantics.
  modelSelector.classList.add('is-model');
  promptSelector.classList.add('is-prompt');

  const addLeadingIcon = (dropdownEl, iconName, ariaLabel) => {
    const btn = dropdownEl.querySelector('.custom-select');
    if (!btn || btn.querySelector('.custom-select-leading-icon')) return;
    const icon = document.createElement('span');
    icon.className = 'custom-select-leading-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg(iconName, 13);
    btn.prepend(icon);
    if (ariaLabel) setDropdownAriaPrefix(dropdownEl, ariaLabel);
  };
  addLeadingIcon(modelSelector, 'zap', 'AI model');
  addLeadingIcon(promptSelector, 'messageCircle', 'Prompt style');

  const wrapWithLabel = (dropdownEl, labelText) => {
    const field = document.createElement('div');
    field.className = 'selector-field';
    const label = document.createElement('div');
    label.className = 'selector-label';
    label.textContent = labelText;
    label.setAttribute('aria-hidden', 'true');
    field.append(label, dropdownEl);
    return field;
  };

  container.appendChild(wrapWithLabel(modelSelector, 'Model'));
  const promptField = wrapWithLabel(promptSelector, 'Prompt');
  promptField.classList.add('is-prompt-field');
  container.appendChild(promptField);

  // Compact prompt: with no custom prompt in effect (System Default, or none
  // configured) the picker shrinks to a small "Prompt ▾" chip beside a wider
  // Model pill; choosing a custom prompt brings back the labeled field that
  // shows its name. CSS keys off .prompt-compact on the container.
  const promptTrigger = promptSelector.querySelector('.custom-select');
  const promptValueEl = promptTrigger && promptTrigger.querySelector('.custom-select-value');
  if (promptTrigger && promptValueEl) {
    const chipText = document.createElement('span');
    chipText.className = 'ai-prompt-chip-text';
    chipText.textContent = 'Prompt';
    chipText.setAttribute('aria-hidden', 'true');
    promptTrigger.insertBefore(chipText, promptValueEl);
  }
  const noPromptsConfigured = !(selectorPrompts.length > 0 || hasExplicitCustomPrompt);
  function syncPromptCompact() {
    const compact = !promptSelector.value;
    container.classList.toggle('prompt-compact', compact);
    if (!promptTrigger) return;
    promptTrigger.dataset.fixedTitle = !compact ? ''
      : noPromptsConfigured ? 'No custom prompts yet — add them in Settings → Prompts'
      : 'Prompt: System Default — choose a custom prompt';
    promptTrigger.title = promptTrigger.dataset.fixedTitle || (promptValueEl ? promptValueEl.textContent : '');
  }
  syncPromptCompact();

  // Keep the selected text and active model visible above the controls.
  popup.prepend(container);
  popup.prepend(context);

  // Helper to trigger redefine
  function triggerRedefine() {
    const newModelId = modelSelector.value;
    const newPromptContent = promptSelector.value;

    // The empty hotkey popup has no real word; "Custom Question" is a sentinel.
    // Redefining would query that literal string and wipe the conversation, so
    // only record the choice — follow-ups read the selectors live. Confirm
    // visibly, though: next to the re-querying text popups a silent switch
    // reads as a dead control.
    // In the compare view the model dropdown chooses the FIRST card: the
    // picked model answers first and the rest keep their order behind it.
    const reorderModelsFirst = (modelId) => {
      const chosen = models.find(m => m.id === modelId);
      if (chosen) instance.models = [chosen, ...models.filter(m => m.id !== modelId)];
    };

    if (selectedText === "Custom Question") {
      // The empty hotkey popup has no question yet; record the choice so the
      // next typed question fans out with this model leading.
      instance.lastModelId = newModelId;
      instance.lastModelName = models.find(m => m.id === newModelId)?.name;
      reorderModelsFirst(newModelId);
      const promptName = newPromptContent
        ? ((prompts || []).find(p => p.content === newPromptContent)?.name || 'Custom prompt')
        : 'System Default';
      showPopupToast(instance, `Next answers start with ${instance.lastModelName || 'selected model'} · ${promptName}`);
      return;
    }

    reorderModelsFirst(newModelId);
    startCompareLookup(instance, selectedText, newPromptContent);
  }
}

// --- UPDATED to accept instance ---
function createActionButtons(instance, word, definition, modelName, promptName, citations = []) {
  if (!activePopups.includes(instance)) return;
  const popup = instance.popup;

  const actionsContainer = document.createElement('div');
  actionsContainer.className = 'ai-popup-actions';

  // Remove existing actions container to prevent duplicates
  const existingActions = popup.querySelector('.ai-popup-actions');
  if (existingActions) {
    existingActions.remove();
  }

  // --- REVISED: Immediately show list dropdown and save button ---
  // 1. Get the lists from the background
  chrome.runtime.sendMessage({ type: "getWordLists" }, (response) => {
    if (!activePopups.includes(instance)) return;

    if (!response || !response.lists || response.lists.length === 0) {
      // --- Handle case where NO lists exist ---
      // Show only a hint where the save controls would be. The popup must
      // stay open: the answer, follow-ups, and speech all still work —
      // saving is the only thing unavailable until a list exists. It
      // closes like any other popup (outside click / Escape).
      actionsContainer.innerHTML = ''; // Clear any previous content
      const errorText = document.createElement('span');
      errorText.textContent = 'Please create a list in the options page first.';
      errorText.style.opacity = '0.8';
      errorText.style.fontSize = '13px';
      actionsContainer.appendChild(errorText);
      return; // Stop execution
    }

    const lists = response.lists;
    const lastUsedListId = response.lastUsedListId; // --- NEW ---
    // A lastUsedListId whose list no longer exists (deleted in options
    // after the last save) must not reach the dropdown: no option would
    // match, the label would read "Select a list..." while the value
    // getter still returns the dead id — and Save would file the word
    // under a list no history view can show. Resolve against the real
    // lists and fall back to the first one; the next save persists the
    // corrected id (background writes lastUsedListId on every save).
    const validListId = lists.some(l => l.id === lastUsedListId)
      ? lastUsedListId
      : (lists.length ? lists[0].id : null);

    // --- NEW: SPEECH BUTTON ---
    // Real buttons (not spans) so keyboard users can reach them; the icon
    // rule already resets padding/border/background for identical looks.
    const speakButton = document.createElement('button');
    speakButton.type = 'button';
    speakButton.id = 'ai-popup-speak-btn';
    speakButton.innerHTML = iconSvg('headphones', 16);
    speakButton.title = 'Read the explanation aloud';
    speakButton.setAttribute('aria-label', speakButton.title);
    speakButton.onclick = (e) => {
      e.stopPropagation();
      toggleSpeech(instance, definition);
    };

    // --- NEW: PDF BUTTON ---
    const pdfButton = document.createElement('button');
    pdfButton.type = 'button';
    pdfButton.id = 'ai-popup-pdf-btn';
    pdfButton.innerHTML = iconSvg('fileText', 16);
    pdfButton.title = 'Save conversation as PDF';
    pdfButton.setAttribute('aria-label', pdfButton.title);
    pdfButton.onclick = (e) => {
      e.stopPropagation();
      saveConversationAsPdf(instance);
    };

    // 2. Create list selector using Custom Dropdown Component
    let listSelector;
    function recreateDropdown(listsToUse, currentVal) {
      const previousSelector = listSelector;
      listSelector = createCustomDropdown(listsToUse, currentVal, (val) => {
        if (val === "__create_new__") {
          instance.isInteracting = true;
          const newListName = prompt("Enter a name for the new list:");
          instance.isInteracting = false;
          if (newListName && newListName.trim()) {
            chrome.runtime.sendMessage({ type: "createList", listName: newListName.trim() }, (response) => {
              if (response && response.success) {
                listsToUse.push(response.newList);
                recreateDropdown(listsToUse, response.newList.id);
              } else {
                showPopupToast(instance, "Failed to create list", 'error');
                listSelector.value = validListId;
              }
            });
          } else {
            listSelector.value = validListId;
          }
        }
      }, { showCreateNew: true });

      // On re-creation (e.g. after "Create New List"), swap the new dropdown
      // in where the old one sat. The initial append happens below, alongside
      // the other action controls, after this function has returned.
      if (previousSelector && previousSelector.parentNode) {
        listSelector.style.marginLeft = 'auto';
        previousSelector.parentNode.replaceChild(listSelector, previousSelector);
      }

      // Clicking outside a dropdown now closes it via the component's own
      // root-node listener (registered per instance), so no popup-level
      // outside-click bookkeeping is needed here.
    }

    recreateDropdown(lists, validListId);

    // 4. Create the final "Save" button
    const finalSaveButton = document.createElement('button');
    finalSaveButton.textContent = 'Save';
    finalSaveButton.className = 'ai-popup-button ai-popup-button-save';

    finalSaveButton.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const selectedListId = listSelector.value;

      let wordToSave = word;
      let definitionToSave = definition;
      let citationsToSave = citations;

      // If this was started from an empty hotkey popup, use the actual conversation instead of dummy text
      if (word === "Custom Question") {
        let foundUserMsg = false;
        for (let i = 0; i < instance.messages.length; i++) {
          if (instance.messages[i].role === 'user') {
            wordToSave = instance.messages[i].displayContent || instance.messages[i].content;
            foundUserMsg = true;
          } else if (foundUserMsg && instance.messages[i].role === 'assistant' && !instance.messages[i].isThinking && !instance.messages[i].isError) {
            definitionToSave = instance.messages[i].content;
            citationsToSave = instance.messages[i].citations || [];
          }
        }
      }

      // Source attribution for the history entry.
      const { sourceUrl, sourceTitle } = collectSourceMetadata();

      // Send message to background to save with listId
      chrome.runtime.sendMessage({
        type: "saveToHistory",
        word: wordToSave,
        definition: definitionToSave,
        listId: selectedListId,
        modelName: modelName,
        promptName: promptName,
        sourceUrl: sourceUrl,
        sourceTitle: sourceTitle,
        citations: citationsToSave
      }, (saveResponse) => {
        if (chrome.runtime.lastError || (saveResponse && saveResponse.status === 'error')) {
          console.error('Failed to save definition:', chrome.runtime.lastError || saveResponse?.error);
          // Keep the controls so the user can retry; the toast explains what happened.
          showPopupToast(instance, 'Failed to save', 'error');
        } else {
          console.log('Definition saved to list.');
          // Feedback via toast; disable Save so one popup cannot file duplicates.
          finalSaveButton.disabled = true;
          finalSaveButton.textContent = 'Saved';
          finalSaveButton.style.opacity = '0.75';
          finalSaveButton.style.cursor = 'default';
          showPopupToast(instance, 'Saved to list');
        }
      });
    });

    // 4. Add controls directly to the container: TTS & PDF on left, list & Save on right
    actionsContainer.appendChild(speakButton); // Add speaker first
    actionsContainer.appendChild(pdfButton); // Add PDF button next
    listSelector.style.marginLeft = 'auto';
    actionsContainer.appendChild(listSelector);
    actionsContainer.appendChild(finalSaveButton);
  });

  // Add the container to the popup
  popup.appendChild(actionsContainer);
  
  // --- NEW: Add Follow-up Input ---
  createFollowupInput(instance, word);
}

// STT credentials (sttApiKey, sttCustomHeaders) are secret-bearing keys that
// live in chrome.storage.local while local-only API-key mode is on (Issue #32).
// Fetch them from whichever area currently owns them, merged with the
// non-secret STT fields that always stay in sync.
function getSttSettingsWithSecrets(callback) {
  chrome.storage.sync.get({
    sttApiUrl: 'https://api.openai.com/v1/audio/transcriptions',
    sttModel: 'whisper-1',
    sttCustomFormData: '',
    secretsLocalOnly: false
  }, (base) => {
    const secretsArea = base.secretsLocalOnly ? chrome.storage.local : chrome.storage.sync;
    secretsArea.get({ sttApiKey: '', sttCustomHeaders: '' }, (secrets) => {
      callback({
        sttApiUrl: base.sttApiUrl,
        sttModel: base.sttModel,
        sttCustomFormData: base.sttCustomFormData,
        sttApiKey: secrets.sttApiKey,
        sttCustomHeaders: secrets.sttCustomHeaders
      });
    });
  });
}

// --- NEW Function to construct the follow-up input container ---
function createFollowupInput(instance, word) {
  const popup = instance.popup;
  if (!popup) return;

  // Cleanup if already exists
  const existingContainer = popup.querySelector('#ai-popup-followup-container');
  if (existingContainer) existingContainer.remove();

  const container = document.createElement('div');
  container.id = 'ai-popup-followup-container';

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'ai-popup-followup-input';
  input.placeholder = 'Ask a follow-up question...';
  input.setAttribute('aria-label', 'Ask a follow-up question');
  input.addEventListener('input', () => {
    instance.followupDraftEdited = true;
    if (!input.value.trim()) clearSavedFollowupDraft(instance);
  });

  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'ai-popup-followup-send';
  sendBtn.innerHTML = iconSvg('send', 13);
  sendBtn.title = 'Send question';
  sendBtn.setAttribute('aria-label', sendBtn.title);

  const micBtn = document.createElement('button');
  micBtn.type = 'button';
  micBtn.className = 'ai-popup-followup-mic';
  micBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  micBtn.title = 'Type by speaking';
  micBtn.setAttribute('aria-label', micBtn.title);

  // Abort in-flight generations (Issue #24). Hidden while idle; visibility is
  // driven by updateCompareFollowupState, which swaps it with the mic.
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'ai-popup-followup-stop';
  stopBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  stopBtn.title = 'Stop generating';
  stopBtn.setAttribute('aria-label', stopBtn.title);
  stopBtn.style.display = 'none';
  stopBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    stopBtn.disabled = true;
    stopCompareGeneration(instance);
  });

  const inputWrapper = document.createElement('div');
  inputWrapper.style.position = 'relative';
  inputWrapper.style.flexGrow = '1';
  inputWrapper.style.display = 'flex';
  inputWrapper.style.alignItems = 'center';
  inputWrapper.appendChild(input);
  inputWrapper.appendChild(micBtn);
  inputWrapper.appendChild(sendBtn);
  inputWrapper.appendChild(stopBtn);

  container.appendChild(inputWrapper);
  popup.appendChild(container);

  // Interaction handlers to avoid popup closing while typing
  input.addEventListener('focus', () => { instance.isInteracting = true; });
  input.addEventListener('blur', () => { setTimeout(() => { instance.isInteracting = false; }, 200); });
  // Avoid triggering page hotkeys. The shadow root hides this input from the
  // page, which sees the keys as coming from a plain div and would treat
  // them as shortcuts (typing "k" here used to pause YouTube videos).
  input.addEventListener('keypress', (e) => e.stopPropagation());
  input.addEventListener('keyup', (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      input.blur();
      instance.isInteracting = false;
    }
    if (e.key === 'Enter') {
      submitFollowup();
    }
  });

  // --- Speech Recognition Logic ---
  let isRecording = false;
  let activeMediaRecorder = null;
  let audioChunks = [];
  let nativeRecognition = null;

  instance.stopMic = () => {
    instance.isDestroyed = true;
    if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') activeMediaRecorder.stop();
    if (nativeRecognition) nativeRecognition.stop();
    isRecording = false;
  };
  
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    nativeRecognition = new SpeechRecognition();
    nativeRecognition.continuous = true;
    nativeRecognition.interimResults = true;
    
    nativeRecognition.onstart = () => {
      isRecording = true;
      micBtn.classList.add('recording');
      instance.isInteracting = true;
    };
    
    nativeRecognition.onend = () => {
      isRecording = false;
      micBtn.classList.remove('recording');
      setTimeout(() => { instance.isInteracting = false; }, 200);
      input.focus();
    };
    
    nativeRecognition.onerror = (e) => {
      console.error('Speech recognition error:', e.error);
      isRecording = false;
      micBtn.classList.remove('recording');
      // Reset like onend does — the end event is not guaranteed to follow
      // an error, and a stuck flag would block closing the popup.
      setTimeout(() => { instance.isInteracting = false; }, 200);
    };
    
    nativeRecognition.onresult = (e) => {
      let finalTranscript = '';
      for (let i = e.resultIndex; i < e.results.length; ++i) {
        if (e.results[i].isFinal) {
          finalTranscript += e.results[i][0].transcript;
        }
      }
      if (finalTranscript) {
        const currentValue = input.value;
        input.value = currentValue ? currentValue + ' ' + finalTranscript : finalTranscript;
      }
    };
  }

  async function startApiRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (instance.isDestroyed) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      activeMediaRecorder = new MediaRecorder(stream);
      audioChunks = [];
      
      activeMediaRecorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunks.push(e.data);
      };
      
      activeMediaRecorder.onstart = () => {
        isRecording = true;
        micBtn.classList.add('recording');
        instance.isInteracting = true;
      };
      
      activeMediaRecorder.onstop = async () => {
        isRecording = false;
        micBtn.classList.remove('recording');
        micBtn.style.opacity = '0.5'; // Visual feedback for processing
        
        // Label the upload with the recorder's actual container type — strict
        // transcription APIs reject or mis-decode a mislabeled extension
        // (e.g. webm bytes appended as 'audio.wav'). Strip any ";codecs=..."
        // suffix so both the blob type and filename stay plain container IDs.
        const recordedType = ((activeMediaRecorder && activeMediaRecorder.mimeType) || 'audio/webm').split(';')[0].trim();
        const recordedExt = recordedType.split('/')[1] || 'webm';
        const audioBlob = new Blob(audioChunks, { type: recordedType });
        
        // Stop all tracks to release mic
        stream.getTracks().forEach(track => track.stop());
        
        // Fetch settings and process (secrets may live in local storage — Issue #32)
        getSttSettingsWithSecrets(async (settings) => {
          // If custom headers are provided, we don't strictly require sttApiKey 
          // because the API key might be inside the custom JSON.
          if (!settings.sttApiKey && !settings.sttCustomHeaders) {
            showPopupToast(instance, "Speech-to-Text API Key is not configured", 'error');
            micBtn.style.opacity = '1';
            return;
          }
          
          const formData = new FormData();
          formData.append('file', audioBlob, `audio.${recordedExt}`);
          formData.append('model', settings.sttModel);
          
          if (settings.sttCustomFormData) {
            try {
              const customData = JSON.parse(settings.sttCustomFormData);
              for (const [key, value] of Object.entries(customData)) {
                formData.append(key, value);
              }
            } catch(e) {
              console.error("Invalid custom form data JSON", e);
            }
          }
          
          try {
            let headers = { 'Authorization': `Bearer ${settings.sttApiKey}` };
            if (settings.sttCustomHeaders) {
              try {
                headers = JSON.parse(settings.sttCustomHeaders);
              } catch(e) {
                console.error("Invalid custom headers JSON", e);
              }
            }

            const response = await fetch(settings.sttApiUrl, {
              method: 'POST',
              headers: headers,
              body: formData
            });
            
            if (!response.ok) {
              const err = await response.text();
              throw new Error(`API Error: ${response.status} ${err}`);
            }
            
            const data = await response.json();
            // Sarvam might return text differently or in a different field. Usually it's data.transcript or data.text
            // Let's handle both
            const transcribedText = data.text || data.transcript || data.transcription || '';
            if (transcribedText) {
              const currentValue = input.value;
              input.value = currentValue ? currentValue + ' ' + transcribedText : transcribedText;
            }
          } catch (error) {
            console.error("STT API Error:", error);
            showPopupToast(instance, "Failed to transcribe audio", 'error');
          } finally {
            micBtn.style.opacity = '1';
            input.focus();
            setTimeout(() => { instance.isInteracting = false; }, 200);
          }
        });
      };
      
      activeMediaRecorder.start();
    } catch (err) {
      console.error("Microphone access denied:", err);
      showPopupToast(instance, "Microphone access denied or unavailable", 'error');
    }
  }

  micBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    
    if (isRecording) {
      if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') {
        activeMediaRecorder.stop();
      } else if (nativeRecognition) {
        nativeRecognition.stop();
      }
      return;
    }
    
    chrome.storage.sync.get({ sttEngine: 'native' }, (items) => {
      if (instance.isDestroyed) return;
      if (items.sttEngine === 'api') {
        startApiRecording();
      } else {
        if (nativeRecognition) {
          nativeRecognition.start();
        } else {
          showPopupToast(instance, "Native speech recognition is not supported in this browser", 'error');
        }
      }
    });
  });

  sendBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isRecording) {
      if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') activeMediaRecorder.stop();
      if (nativeRecognition) nativeRecognition.stop();
    }
    submitFollowup();
  });

  function submitFollowup() {
    const text = input.value.trim();
    if (!text) return;
    // Locks, settings, and fan-out live in the shared dispatch path so a
    // chip click and a typed question are indistinguishable downstream.
    dispatchFollowupText(instance, text);
  }

}


// --- Updated remove functions ---
// Helper: safely stop any in-flight speech without throwing on pages where the
// SpeechSynthesis API is unavailable.
function stopSpeechSafely() {
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
      window.speechSynthesis.cancel();
    }
  } catch (e) {
    console.warn("speechSynthesis.cancel failed:", e);
  }
}

// --- Conversation stash & reopen (Issue #26) ---
// Closing a popup (outside click, Escape, page navigation) used to discard
// the thread unless it had been saved to history first. Every close path now
// auto-stashes the compare threads to chrome.storage.session via the
// background worker, and the "Open Last Conversation" command (plus a button
// on the empty hotkey popup) rebuilds the popup from it. Session storage dies
// with the browser, so this is a resume convenience, not persistence.
const CONVO_STASH_MAX_MESSAGES_PER_SLOT = 40;

function clearSavedFollowupDraft(instance) {
  // Invalidate a slow hotkey recovery response after typing/submission.
  instance.followupDraftEdited = true;
  try {
    chrome.runtime.sendMessage({ type: 'clearConversationDraft' }, () => { void chrome.runtime.lastError; });
  } catch (_) { /* Extension may have been reloaded while the popup was open. */ }
}

function restoreFollowupDraft(instance, draft) {
  const input = instance.popup.querySelector('#ai-popup-followup-input');
  if (!input) return;
  input.value = typeof draft === 'string' ? draft : '';
  if (input.value) {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

// Snapshot of a closing popup's threads, or null when there is nothing worth
// resuming (no answers or unfinished draft). Volatile state (thinking/streaming
// placeholders) is dropped; each model keeps its last N turns only.
function buildConversationStash(instance) {
  const slots = instance.compareSlots || [];
  const stashed = [];
  slots.forEach(slot => {
    if (!slot || !slot.started) return;
    const msgs = slot.messages
      .filter(m => m && !m.isThinking && !m.isStreaming && !m.isStatus && !m.isError &&
        ((m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content))
      .slice(-CONVO_STASH_MAX_MESSAGES_PER_SLOT)
      .map(m => {
        const clean = { role: m.role, content: m.content };
        if (typeof m.displayContent === 'string') clean.displayContent = m.displayContent;
        if (Array.isArray(m.citations) && m.citations.length > 0) clean.citations = m.citations;
        // Issue #35 chips survive the reopen when their suggestions do.
        if (Array.isArray(m.suggestions) && m.suggestions.length > 0) clean.suggestions = m.suggestions;
        return clean;
      });
    if (!msgs.some(m => m.role === 'assistant')) return; // this model never answered
    stashed.push({
      modelId: slot.modelId,
      answerModelName: slot.answerModelName || slot.modelName,
      answerModelId: slot.answerModelId || slot.modelId,
      promptName: slot.promptName || null,
      messages: msgs
    });
  });
  const followupInput = instance.popup && instance.popup.querySelector('#ai-popup-followup-input');
  if (stashed.length === 0 && !(followupInput && followupInput.value.trim())) return null;
  return {
    savedAt: Date.now(),
    word: instance.compareWord || null,
    // Preserve the chosen task for models first visited after reopening.
    // Empty string explicitly selects the system prompt; null uses the default.
    comparePrompt: typeof instance.comparePrompt === 'string' ? instance.comparePrompt : null,
    firstMessages: Array.isArray(instance.compareFirstMessages) ? instance.compareFirstMessages : null,
    index: instance.compareIndex || 0,
    // Read the live input at dismissal, including whitespace and dictated
    // text. Submitted questions already clear it in dispatchFollowupText.
    followupDraft: followupInput ? followupInput.value : '',
    slots: stashed
  };
}

// Fire-and-forget: stashing must never slow or break closing a popup.
function stashConversationFromPopup(instance) {
  let payload;
  try {
    payload = buildConversationStash(instance);
  } catch (e) {
    return;
  }
  if (!payload) return;
  try {
    chrome.runtime.sendMessage({ type: 'stashConversation', payload: payload }, () => { void chrome.runtime.lastError; });
  } catch (e) {
    // Extension context invalidated (page unloading) — nothing to do.
  }
}

// Rebuilds completed threads for models that still exist, or just the draft
// when no answered thread remains. Draft-only recovery also works before a
// model is configured. Restored threads behave like any compare conversation.
function restoreConversationFromStash(instance, stash, models) {
  if (!stash || !Array.isArray(stash.slots) || !Array.isArray(models)) return false;
  instance.comparePrompt = typeof stash.comparePrompt === 'string' ? stash.comparePrompt : null;
  const byId = new Map(models.map(m => [m.id, m]));
  const slots = [];
  const restoredModelIds = new Set();
  stash.slots.forEach(s => {
    const model = byId.get(s.modelId);
    if (!model) return; // model deleted since the stash — skip its card
    const msgs = (Array.isArray(s.messages) ? s.messages : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content);
    if (!msgs.some(m => m.role === 'assistant')) return;
    restoredModelIds.add(model.id);
    slots.push({
      modelId: model.id,
      modelName: model.name,
      messages: msgs,
      started: true,
      status: 'done',
      settled: true,
      errorText: null,
      answerModelName: s.answerModelName || model.name,
      answerModelId: typeof s.answerModelId === 'string' ? s.answerModelId : model.id,
      promptName: s.promptName || null,
      lastRequest: null,
      bodyPinned: false
    });
  });
  if (slots.length === 0) {
    if (typeof stash.followupDraft !== 'string' || !stash.followupDraft.trim()) return false;
    instance.models = models;
    instance.isLoading = false;
    if (!instance.popup.querySelector('#ai-popup-followup-container')) createFollowupInput(instance, 'Custom Question');
    const content = instance.popup.querySelector('#ai-popup-content');
    if (content) content.textContent = 'Continue your unfinished question below.';
    updateCompareFollowupState(instance, false);
    restoreFollowupDraft(instance, stash.followupDraft);
    return true;
  }

  // Add back remaining configured models (up to COMPARE_MODEL_CAP) as idle slots
  // so the compare navigation slider (< • • • 1/N >) and multi-model cards are preserved.
  models.slice(0, COMPARE_MODEL_CAP).forEach(m => {
    if (!restoredModelIds.has(m.id)) {
      slots.push({
        modelId: m.id,
        modelName: m.name,
        messages: [],
        started: false,
        status: 'idle',
        settled: false,
        errorText: null,
        answerModelName: null,
        answerModelId: null,
        promptName: null,
        lastRequest: null,
        bodyPinned: false
      });
    }
  });

  instance.compareWord = stash.word || null;
  instance.compareFirstMessages = Array.isArray(stash.firstMessages) ? stash.firstMessages : null;
  instance.compareSlots = slots;
  instance.compareGen = (instance.compareGen || 0) + 1; // invalidate any stale callbacks
  instance.compareIndex = Math.max(0, Math.min(stash.index || 0, slots.length - 1));
  instance.isLoading = false;

  if (!instance.popup.querySelector('#ai-popup-followup-container')) {
    createFollowupInput(instance, instance.compareWord && instance.compareWord !== 'Custom Question' ? instance.compareWord : 'Custom Question');
  }
  renderCompareView(instance);
  updateCompareFollowupState(instance, false);
  restoreFollowupDraft(instance, stash.followupDraft);
  return true;
}

// Opens the stashed conversation: dedicated keyboard command, or the restore
// button on the empty hotkey popup. Falls back to the normal empty popup when
// nothing is restorable so the shortcut is never a dead key.
function reopenLastConversationPopup() {
  const popupInstance = showPopup(0, 0, 'Restoring your last conversation…');
  popupInstance.isLoading = true;

  chrome.runtime.sendMessage({ type: 'getLastConversation' }, (resp) => {
    if (chrome.runtime.lastError) resp = null;
    const stash = resp && resp.payload;

    readConfiguredModels(({ models, defaultModelId, customPrompts, defaultPromptId }) => {
      const begin = (curModels) => {
        if (!activePopups.includes(popupInstance)) return; // closed while loading
        const restoredPrompt = stash && typeof stash.comparePrompt === 'string' ? stash.comparePrompt : null;
        createSelectors(popupInstance, curModels, customPrompts, defaultModelId, restoredPrompt, (stash && stash.word) || 'Conversation', defaultPromptId);
        const restored = restoreConversationFromStash(popupInstance, stash, curModels);
        if (restored) {
          adjustPopupPosition(popupInstance, null);
          showPopupToast(popupInstance, 'Conversation restored — keep asking below');
        } else {
          // The restoring popup holds no content, so closing it stashes
          // nothing; the familiar empty popup takes over.
          removePopupInstance(popupInstance);
          initiateEmptyPopupSequence();
        }
      };
      begin(models);
    });
  });
}

// Does the given popup hold a conversation worth protecting from replacement?
function popupHasConversation(instance) {
  if (!instance) return false;
  if (instance.compareSlots && instance.compareSlots.some(s => s.messages && s.messages.length > 0)) return true;
  return !!(instance.messages && instance.messages.some(m => m.role === 'assistant' && !m.isError && !m.isThinking));
}

function removeAllPopups() {
  // Stash exactly ONE conversation — the newest that has content. Sending a
  // stash per popup would race (async sends can land out of order) and could
  // crown an older thread as "last".
  let newestWithContent = null;
  activePopups = activePopups.filter(instance => {
    if (!instance.isPinned) {
      if (buildConversationStash(instance)) newestWithContent = instance;
      stopLoadingQuoteRotation(instance);
      if (instance.compareSliderCleanup) instance.compareSliderCleanup();
      if (instance.stopMic) instance.stopMic();
      if (instance.container) instance.container.remove();
      return false; // Remove from array
    }
    return true; // Keep in array
  });
  if (newestWithContent) stashConversationFromPopup(newestWithContent);
  if (activePopups.length === 0) {
    stopSpeechSafely();
  }
}

function removeLastPopup() {
  if (activePopups.length === 0) return;
  // Find the last non-pinned popup from the end
  for (let i = activePopups.length - 1; i >= 0; i--) {
    if (!activePopups[i].isPinned) {
      const instance = activePopups.splice(i, 1)[0];
      stashConversationFromPopup(instance);
      stopLoadingQuoteRotation(instance);
      if (instance.compareSliderCleanup) instance.compareSliderCleanup();
      if (instance.stopMic) instance.stopMic();
      if (instance.container) instance.container.remove();
      break;
    }
  }
  if (activePopups.length === 0) {
    stopSpeechSafely();
  }
}

function removePopupInstance(instance) {
  const index = activePopups.indexOf(instance);
  if (index > -1) {
    activePopups.splice(index, 1);
    stashConversationFromPopup(instance);
    stopLoadingQuoteRotation(instance);
    cleanupStreamHandlersFor(instance);
    if (instance.compareSliderCleanup) instance.compareSliderCleanup();
    if (instance.stopMic) instance.stopMic();
    if (instance.container) instance.container.remove();
  }
  if (activePopups.length === 0) {
    stopSpeechSafely();
  }
}

// --- Text-to-Speech Logic (per-instance speaking state) ---

function toggleSpeech(instance, text) {
  const popup = instance.popup;
  const btn = popup.querySelector('#ai-popup-speak-btn'); // Only controls THIS popup's button

  if (instance.isSpeaking) {
    window.speechSynthesis.cancel();
    instance.isSpeaking = false;
    if (btn) btn.innerHTML = iconSvg('headphones', 16);
    // Reset all buttons just in case? Or just the active one?
    // Let's reset all check to simple state
  } else {
    // Start speaking
    chrome.storage.sync.get(['ttsSettings'], (data) => {
      const settings = data.ttsSettings || { rate: 1.0, voiceURI: null };

      // Cancel any previous speech
      window.speechSynthesis.cancel();

      // Definition speech and word pronunciation share one speechSynthesis
      // queue (Issue #37); starting this stops that, so restore its header
      // button here — cancel-fired onend is unreliable in some engines.
      if (instance.isSpeakingWord) {
        instance.isSpeakingWord = false;
        const pronounceBtn = popup.querySelector('#ai-popup-pronounce-btn');
        if (pronounceBtn) pronounceBtn.innerHTML = iconSvg('volume', 14);
      }

      // Prepare text: Remove markdown for cleaner reading
      const cleanText = text.replace(/\*\*/g, '').replace(/<br>/g, ' ').replace(/\n/g, ' ');

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = settings.rate;

      if (settings.voiceURI) {
        const voices = window.speechSynthesis.getVoices();
        const selectedVoice = voices.find(v => v.voiceURI === settings.voiceURI);
        if (selectedVoice) {
          utterance.voice = selectedVoice;
        }
      }

      utterance.onend = () => {
        instance.isSpeaking = false;
        if (btn) btn.innerHTML = iconSvg('headphones', 16);
      };

      utterance.onerror = (e) => {
        console.error("Speech error", e);
        instance.isSpeaking = false;
        if (btn) btn.innerHTML = iconSvg('headphones', 16);
      };

      window.speechSynthesis.speak(utterance);
      instance.isSpeaking = true;
      if (btn) btn.innerHTML = iconSvg('stop', 16); // Stop icon
    });
  }
}

// --- Direct word pronunciation & IPA badge (Issue #37) ---

// Trims a selection down to the term itself: adjacent punctuation
// ("ephemeral.", "(word)") must not reach the speaker, the IPA ask, or the
// worker's cache key ("ephemeral." and "ephemeral" would bill as two
// words). Edge punctuation and symbols go; letters, digits, and internal
// marks stay — "42nd" and "e.g." survive intact. Must match
// normalizePronunciationWord in background.js.
function normalizePronunciationTerm(text) {
  return String(text || '').trim().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '').trim();
}

// Fetches the IPA transcription for the header word. The badge is pure
// decoration: a closed popup, a rebuilt header, or any error just leaves it
// hidden — nothing here can disturb the lookup flow around it.
function requestHeaderPronunciation(instance, word, modelId, badge) {
  // Dictionary affordance for words and short terms (≤3 words, ≤50 chars).
  const wordCount = word ? word.split(/\s+/).length : 0;
  if (!word || wordCount > 3 || word.length > 50) return;
  chrome.runtime.sendMessage({ type: 'getWordPronunciation', word: word, modelId: modelId || undefined }, (response) => {
    if (chrome.runtime.lastError) return; // worker unavailable — badge stays hidden
    if (!activePopups.includes(instance)) return; // popup closed meanwhile
    if (!badge.isConnected) return; // header rebuilt; the new badge owns itself now
    const ipa = response && typeof response.ipa === 'string' ? response.ipa : null;
    if (!ipa) return;
    badge.textContent = ipa;
    badge.title = `IPA: ${ipa}`;
    badge.setAttribute('aria-label', `IPA pronunciation: ${ipa}`);
    badge.hidden = false;
  });
}

// Speaks ONLY the looked-up word, using the same voice/rate settings as the
// definition reader. Shares the page's single speechSynthesis queue with
// toggleSpeech, so each starter resets the other's button state — see the
// matching block inside toggleSpeech.
function toggleWordSpeech(instance, word) {
  const popup = instance.popup;
  const btn = popup ? popup.querySelector('#ai-popup-pronounce-btn') : null;

  if (instance.isSpeakingWord) {
    window.speechSynthesis.cancel();
    instance.isSpeakingWord = false;
    if (btn) btn.innerHTML = iconSvg('volume', 14);
    return;
  }

  chrome.storage.sync.get(['ttsSettings'], (data) => {
    if (!activePopups.includes(instance)) return;
    const settings = data.ttsSettings || { rate: 1.0, voiceURI: null };

    // One queue: stop definition speech and restore its button.
    if (instance.isSpeaking) {
      instance.isSpeaking = false;
      const speakBtn = popup.querySelector('#ai-popup-speak-btn');
      if (speakBtn) speakBtn.innerHTML = iconSvg('headphones', 16);
    }
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(word);
    utterance.rate = settings.rate;
    if (settings.voiceURI) {
      const voices = window.speechSynthesis.getVoices();
      const selectedVoice = voices.find(v => v.voiceURI === settings.voiceURI);
      if (selectedVoice) {
        utterance.voice = selectedVoice;
      }
    }

    const resetButton = () => {
      instance.isSpeakingWord = false;
      if (btn) btn.innerHTML = iconSvg('volume', 14);
    };
    utterance.onend = resetButton;
    utterance.onerror = resetButton;

    window.speechSynthesis.speak(utterance);
    instance.isSpeakingWord = true;
    if (btn) btn.innerHTML = iconSvg('stop', 14);
  });
}

// --- UPDATED adjustPopupPosition ---
function adjustPopupPosition(instance, selectionRect) {
  const popup = instance.popup;
  if (!popup) return;

  // A user-dragged popup stays where they put it.
  if (instance.isDragged) return;

  if (instance.isInteracting) return;

  // Render the popup box at a fixed top right corner
  popup.style.top = '20px';
  popup.style.right = '20px';
  popup.style.left = 'auto'; // Clear out the previously set left property
}

// --- NEW: Save Conversation as PDF ---
// messagesOverride/subtitle serve the compare view: the toolbar exports the
// currently visible model's own conversation instead of instance.messages.
function saveConversationAsPdf(instance, messagesOverride, subtitle) {
  // The print pipeline is asynchronous (worker → staged payload → new tab →
  // print dialog); acknowledge the click immediately so it never feels dead.
  showPopupToast(instance, 'Opening print view…');
  const titleLine = subtitle
    ? `AI Conversation Transcript — ${escapeHtmlText(subtitle)}`
    : 'AI Conversation Transcript';
  let html = `<!DOCTYPE html><html><head><title>Conversation Backup</title>
  <style>
    body { font-family: 'Google Sans', 'Google Sans Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 32px 24px; max-width: 820px; margin: auto; line-height: 1.68; color: #1e293b; background: #ffffff; }
    .transcript-header { margin-bottom: 28px; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0; }
    .transcript-brand { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
    .transcript-logo { font-size: 13px; font-weight: 700; color: #0d9488; letter-spacing: 0.02em; }
    .transcript-badge { font-size: 11px; font-weight: 600; background: rgba(45, 212, 191, 0.15); color: #0f766e; padding: 2px 8px; border-radius: 999px; }
    .transcript-title { margin: 0; font-size: 22px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; }
    .message { margin-bottom: 18px; padding: 18px 20px; border-radius: 16px; box-sizing: border-box; }
    .user { background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #94a3b8; }
    .ai { background-color: #ffffff; border: 1px solid #e2e8f0; border-left: 4px solid #2dd4bf; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03); }
    .role { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 3px 10px; border-radius: 999px; margin-bottom: 10px; }
    .user .role { background: #e2e8f0; color: #475569; }
    .ai .role { background: rgba(45, 212, 191, 0.15); color: #0d9488; }
    .message p { margin: 8px 0; font-size: 14px; }
    .message div > p:first-child { margin-top: 0; }
    .message div > p:last-child { margin-bottom: 0; }
    .message code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; background-color: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 4px; padding: 1px 5px; color: #0f172a; }
    .message pre { background-color: #0f172a; color: #f8fafc; border-radius: 10px; padding: 14px 16px; overflow-x: auto; margin: 12px 0; }
    .message pre code { background-color: transparent; border: none; padding: 0; color: inherit; }
    .message ul, .message ol { margin: 8px 0; padding-left: 22px; }
    .message h1, .message h2, .message h3, .message h4 { margin: 14px 0 6px; line-height: 1.3; color: #0f172a; }
    .message h1 { font-size: 1.25em; } .message h2 { font-size: 1.15em; } .message h3 { font-size: 1.05em; }
    .message blockquote { margin: 10px 0; padding: 8px 14px; border-left: 3px solid #2dd4bf; background: #f8fafc; border-radius: 0 8px 8px 0; color: #475569; }
    .message table { border-collapse: separate; border-spacing: 0; margin: 12px 0; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; width: 100%; }
    .message th, .message td { padding: 8px 12px; text-align: left; vertical-align: top; border-bottom: 1px solid #e2e8f0; }
    .message th { background-color: #f1f5f9; font-weight: 600; color: #334155; }
    .message tr:last-child td { border-bottom: none; }
    .message hr { border: none; border-top: 1px solid #e2e8f0; margin: 14px 0; }
    @media print {
      body { max-width: 100%; padding: 0; }
      .message { page-break-inside: avoid; box-shadow: none; }
      .message pre, .message table { page-break-inside: avoid; }
    }
  </style>
  </head><body>
  <div class="transcript-header">
    <div class="transcript-brand">
      <span class="transcript-logo">AI Popup Infopedia</span>
      <span class="transcript-badge">Transcript</span>
    </div>
    <h1 class="transcript-title">${escapeHtmlText(titleLine)}</h1>
  </div>`;

  const transcript = messagesOverride || instance.messages;
  transcript.forEach(msg => {
    if (msg.isThinking || msg.isError || msg.needsRetry) return;
    const roleName = msg.role === 'user' ? 'You' : 'AI';
    const className = msg.role === 'user' ? 'user' : 'ai';
    const content = msg.displayContent || msg.content || "";

    // Markdown is rendered by our own escape-first renderer, so untrusted
    // content cannot inject markup into the printable page.
    let formattedContent = msg.role !== 'user'
      ? renderMarkdownHtml(content)
      : escapeHtmlText(content).replace(/\n/g, '<br>');

    html += `<div class="message ${className}"><div class="role">${escapeHtmlText(roleName)}</div><div>${formattedContent}</div></div>`;
  });

  // Auto-print lives INSIDE the payload because the two transports need
  // different triggers: the legacy data:-URL fallback parses this as a
  // real document, so this script is what makes it print; the modern
  // session-storage path keeps the tag inert (print.js calls
  // window.print() itself) — do not remove either side.
  html += `<script>window.onload = function() { setTimeout(function() { window.print(); }, 500); }</script></body></html>`;

  chrome.runtime.sendMessage({ type: "openPdfTab", htmlContent: html });
}

function appendSearchGroundedBadge(container) {
  const indicator = document.createElement('div');
  indicator.className = 'ai-popup-citations';
  indicator.innerHTML = `<span style="color:var(--popup-context-label);">${iconSvg('globe', 13)}</span> <strong style="color:var(--popup-context-label);">Search Grounded</strong> <span style="opacity:0.8">· Response is based on live web results. Hallucination Guard bypassed.</span>`;
  container.appendChild(indicator);
}

function triggerCompareVerification(instance, slot, msg, originalPrompt, aiResponse) {
  if (!instance || !instance.popup) return;
  if (!slot || !slot.messages.includes(msg)) return;

  msg.verification = { state: 'pending' };
  renderCompareView(instance);

  chrome.runtime.sendMessage({
    type: "verifyAiResponse",
    originalPrompt: originalPrompt,
    aiResponse: aiResponse,
    context: instance.implicitContext || undefined
  }, (response) => {
    if (!activePopups.includes(instance)) return;
    if (!slot.messages.includes(msg)) return;

    if (chrome.runtime.lastError || !response || response.error) {
      msg.verification = { state: 'failed' };
    } else {
      msg.verification = {
        state: response.result && response.result.is_hallucinating ? 'hallucination' : 'verified',
        reasoning: (response.result && response.result.reasoning) || '',
        corrections: Array.isArray(response.result && response.result.corrections) ? response.result.corrections.map(String) : [],
        checkedBy: typeof response.checkedBy === 'string' ? response.checkedBy : ''
      };
    }
    renderCompareView(instance);
  });
}

// Hallucination Guard result for one answer. Checking, a clean result and an
// unavailable check are a small badge at the end of the answer; a clean
// result's reasoning opens from its badge. Possible errors get a full box,
// corrections first. Fold states live on the verification object, so the
// re-renders that happen while other models stream do not close them.
// Verifier text is model-authored: it is only ever assigned as text.
function appendVerificationBadge(container, verification) {
  const ind = document.createElement('div');
  const checker = verification.checkedBy
    ? `Checked by ${verification.checkedBy}`
    : 'Checked by your verification model';

  const badge = (tag, icon, label) => {
    const el = document.createElement(tag);
    el.className = 'ai-verify-badge';
    el.innerHTML = iconSvg(icon, 12);
    const text = document.createElement('span');
    text.textContent = label;
    el.appendChild(text);
    return el;
  };
  const foldable = (summary, body, key) => {
    const details = document.createElement('details');
    details.append(summary, body);
    details.open = !!verification[key];
    details.addEventListener('toggle', () => { verification[key] = details.open; });
    return details;
  };

  if (verification.state === 'pending') {
    ind.className = 'ai-popup-verification pending';
    ind.appendChild(badge('span', 'shield', 'Checking…'));
  } else if (verification.state === 'failed') {
    ind.className = 'ai-popup-verification failed';
    const el = badge('span', 'shield', 'Couldn’t check');
    el.title = 'The verification model could not be reached or returned an unreadable result.';
    ind.appendChild(el);
  } else if (verification.state === 'hallucination') {
    ind.className = 'ai-popup-verification hallucination';
    const title = document.createElement('div');
    title.className = 'ai-verify-title';
    title.innerHTML = iconSvg('alertTriangle', 13);
    title.append('Possible errors found');
    const by = document.createElement('div');
    by.className = 'ai-verify-by';
    by.textContent = `${checker}.`;
    ind.append(title, by);
    const corrections = Array.isArray(verification.corrections) ? verification.corrections : [];
    if (corrections.length > 0) {
      const list = document.createElement('ul');
      corrections.forEach((correction) => {
        const item = document.createElement('li');
        item.textContent = correction;
        list.appendChild(item);
      });
      ind.appendChild(list);
    }
    if (verification.reasoning) {
      const summary = document.createElement('summary');
      summary.textContent = 'Why';
      const reason = document.createElement('div');
      reason.className = 'ai-verify-detail';
      reason.textContent = verification.reasoning;
      ind.appendChild(foldable(summary, reason, 'reasonOpen'));
    }
  } else {
    ind.className = 'ai-popup-verification verified';
    const verdict = `${checker}: no problems found.`;
    if (verification.reasoning) {
      const summary = badge('summary', 'shieldCheck', 'Verified');
      const caret = document.createElement('span');
      caret.className = 'ai-verify-caret';
      caret.innerHTML = iconSvg('chevronRight', 11);
      summary.appendChild(caret);
      summary.title = `${verdict} Click for the reasoning.`;
      const detail = document.createElement('div');
      detail.className = 'ai-verify-detail';
      const lead = document.createElement('div');
      lead.textContent = verdict;
      const reason = document.createElement('div');
      reason.style.marginTop = '4px';
      reason.textContent = verification.reasoning;
      detail.append(lead, reason);
      ind.appendChild(foldable(summary, detail, 'reasonOpen'));
    } else {
      const el = badge('span', 'shieldCheck', 'Verified');
      el.title = verdict;
      ind.appendChild(el);
    }
  }

  container.appendChild(ind);
}


// NOTE: pdf.js annotation-EDITOR fixes (.highlightEditor/.editToolbar CSS
// plus a deselect-on-outside-click handler) were removed as dead code —
// this extension's bundled viewer renders pages manually and never
// enables pdf.js's AnnotationEditorLayer UI, so those selectors could
// never match anything.

// --- Milestone-Based Feedback Prompt Helper Functions ---
function checkAndShowFeedbackPrompt(instance) {
  if (!instance || !instance.popup) return;

  chrome.storage.local.get([
    'successfulLookupsCount',
    'feedbackPromptDismissed',
    'feedbackPromptDismissedAt'
  ], (data) => {
    if (chrome.runtime.lastError) return;

    // Guard: popup may have been closed while storage was reading
    if (!activePopups.includes(instance) || !instance.popup) return;

    const currentCount = (data.successfulLookupsCount || 0) + 1;

    // Save incremented count
    chrome.storage.local.set({ successfulLookupsCount: currentCount });

    // Dismissal check: if dismissed within 30 days, do not show
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const isDismissedRecently = data.feedbackPromptDismissed && (Date.now() - (data.feedbackPromptDismissedAt || 0) < thirtyDaysMs);
    if (isDismissedRecently) {
      return;
    }

    // Trigger condition: at 5th lookup, then every 25 lookups thereafter
    const isEligible = (currentCount === 5) || (currentCount > 5 && currentCount % 25 === 0);
    if (!isEligible) {
      return;
    }

    // Prevent duplicate banners in the same popup
    if (instance.popup.querySelector('.ai-feedback-banner')) {
      return;
    }

    renderFeedbackBanner(instance);
  });
}

function dismissFeedbackPrompt(bannerElement) {
  chrome.storage.local.set({
    feedbackPromptDismissed: true,
    feedbackPromptDismissedAt: Date.now()
  });
  if (bannerElement) {
    bannerElement.style.opacity = '0';
    bannerElement.style.transform = 'translateY(4px)';
    bannerElement.style.transition = 'all 0.2s ease';
    setTimeout(() => bannerElement.remove(), 200);
  }
}

function renderFeedbackBanner(instance) {
  const popup = instance.popup;
  if (!popup) return;

  const banner = document.createElement('div');
  banner.className = 'ai-feedback-banner';

  const showInitialView = () => {
    banner.innerHTML = `
      <div class="ai-feedback-header">
        <span>How's Infopedia working for you?</span>
        <button class="ai-feedback-close" title="Dismiss">${iconSvg('x', 13)}</button>
      </div>
      <div class="ai-feedback-actions">
        <button class="ai-feedback-btn" data-action="good">${iconSvg('thumbsUp', 13)} Working well</button>
        <button class="ai-feedback-btn" data-action="trouble">${iconSvg('thumbsDown', 13)} Something isn't working</button>
        <button class="ai-feedback-btn" data-action="feedback">${iconSvg('messageCircle', 13)} Send feedback</button>
      </div>
    `;

    banner.querySelector('.ai-feedback-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
    });

    banner.querySelector('[data-action="good"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showGoodView();
    });

    banner.querySelector('[data-action="trouble"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showTroubleView();
    });

    banner.querySelector('[data-action="feedback"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
      window.open('https://github.com/13pathak/AI-Popup-Infopedia/issues/new', '_blank');
    });
  };

  const showGoodView = () => {
    banner.innerHTML = `
      <div class="ai-feedback-header">
        <span>Glad to hear it! Thanks for using Infopedia.</span>
        <button class="ai-feedback-close" title="Dismiss">${iconSvg('x', 13)}</button>
      </div>
      <div class="ai-feedback-actions">
        <button class="ai-feedback-btn primary" data-action="review">${iconSvg('star', 13)} Optional: Leave a review on Chrome Web Store</button>
        <button class="ai-feedback-btn" data-action="dismiss">Dismiss</button>
      </div>
    `;

    banner.querySelector('.ai-feedback-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
    });

    banner.querySelector('[data-action="dismiss"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
    });

    banner.querySelector('[data-action="review"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
      window.open('https://chromewebstore.google.com/detail/ai-popup-infopedia/jejfdgeiihgomipkhjkbplikgkcjcpab/reviews', '_blank');
    });
  };

  const showTroubleView = () => {
    banner.innerHTML = `
      <div class="ai-feedback-header">
        <span>Sorry to hear that! Let us help you get it running.</span>
        <button class="ai-feedback-close" title="Dismiss">${iconSvg('x', 13)}</button>
      </div>
      <div class="ai-feedback-actions">
        <button class="ai-feedback-btn primary" data-action="troubleshoot">${iconSvg('zap', 13)} Open Troubleshooting & Support</button>
        <button class="ai-feedback-btn" data-action="dismiss">Dismiss</button>
      </div>
    `;

    banner.querySelector('.ai-feedback-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
    });

    banner.querySelector('[data-action="dismiss"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
    });

    banner.querySelector('[data-action="troubleshoot"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissFeedbackPrompt(banner);
      chrome.runtime.sendMessage({ type: "openOptionsTab", tab: "support-content" });
    });
  };

  showInitialView();
  popup.appendChild(banner);
}

