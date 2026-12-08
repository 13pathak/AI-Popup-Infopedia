// --- Inline SVG icon set (currentColor; matches the .oi CSS in options.html) ---
const OPT_ICON_PATHS = {
  starFilled: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor" stroke="none"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  xCircle: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  alertTriangle: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  spinner: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'
};

function optIcon(name, size = 1, extraClass = '') {
  const paths = OPT_ICON_PATHS[name];
  if (!paths) return '';
  const sizeStyle = size === 1 ? '' : ` style="width: ${size}em; height: ${size}em;"`;
  return `<svg class="oi${extraClass ? ' ' + extraClass : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${sizeStyle} aria-hidden="true">${paths}</svg>`;
}

// --- TAB SWITCHING LOGIC ---
document.addEventListener('DOMContentLoaded', () => {
  const tabs = document.querySelectorAll('.tab-button');
  const tabContents = document.querySelectorAll('.tab-content');
  const tabIndicator = document.querySelector('.tab-indicator');

  // Moves the shared vertical bar to the active tab. animate=false jumps instantly
  // (initial placement, resize, font swap) instead of gliding.
  function positionTabIndicator(animate = true) {
    const activeTab = document.querySelector('.tab-button.active');
    if (!tabIndicator || !activeTab) return;
    if (!animate) tabIndicator.classList.add('no-transition');
    tabIndicator.style.height = `${activeTab.offsetHeight}px`;
    tabIndicator.style.transform = `translateY(${activeTab.offsetTop}px)`;
    if (!animate) {
      void tabIndicator.offsetWidth; // force reflow before re-enabling transitions
      tabIndicator.classList.remove('no-transition');
    }
    tabIndicator.classList.add('positioned');
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      // Deactivate all
      tabs.forEach(t => t.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));

      // Activate clicked
      tab.classList.add('active');
      document.getElementById(tab.dataset.tab).classList.add('active');

      // Keep ARIA state in sync with the visual selection (roving tabindex)
      tabs.forEach(t => {
        const selected = t.classList.contains('active');
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.tabIndex = selected ? 0 : -1;
      });

      positionTabIndicator();

      // Keep the onboarding checklist fresh when returning to Settings or Get Started
      if (tab.dataset.tab === "settings-content" || tab.dataset.tab === "get-started-content") refreshOnboarding();

      // Reload saved words every time you open the Saved Words tab
      if (tab.dataset.tab === "history-content") {
        loadLists(); // This will in turn load history for the selected list
      }

      // --- NEW: Load Anki data when tab is clicked ---
      if (tab.dataset.tab === "anki-content") {
        loadAnkiDecksAndModels();
      }

      // --- NEW: Load Flashcard lists when tab is clicked ---
      if (tab.dataset.tab === "flashcards-content") {
        loadFlashcardLists();
        loadStats(); // Load stats dashboard
        loadMemoryModelSettings();
      }

      // --- NEW: Load Reminder settings when tab is clicked ---
      if (tab.dataset.tab === "reminder-content") {
        loadReminderSettings();
      }

      // --- NEW: Load Prompts when tab is clicked ---
      if (tab.dataset.tab === "prompts-content") {
        loadPrompts();
        loadSelectionToolbarSettings();
      }

      // --- NEW: Load TTS Settings when tab is clicked ---
      if (tab.dataset.tab === "tts-content") {
        loadTTSSettings();
      }
      
      // --- NEW: Load STT Settings when tab is clicked ---
      if (tab.dataset.tab === "stt-content") {
        loadSTTSettings();
      }

      // --- NEW: Load Support & Diagnostic info when tab is clicked ---
      if (tab.dataset.tab === "support-content") {
        loadSupportDiagnosticInfo();
      }
    });
  });

  // Arrow keys / Home / End move between tabs; selection follows focus
  const tabNavEl = document.querySelector('.tab-nav');
  if (tabNavEl) {
    tabNavEl.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const idx = Array.from(tabs).findIndex(t => t.classList.contains('active'));
      let next;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else next = (idx - 1 + tabs.length) % tabs.length;
      const target = tabs[next];
      if (target) { target.click(); target.focus(); }
    });
  }

  // Narrow windows turn the rail into a horizontal strip that scrolls (see
  // the max-width: 1024px rules). Fade whichever edge has more tabs behind
  // it so the scroll is discoverable, let a plain mouse wheel scroll it
  // sideways, and keep the active tab in view.
  if (tabNavEl) {
    const isStrip = () => getComputedStyle(tabNavEl).flexDirection === 'row';
    const updateStripFade = () => {
      const scrollable = isStrip() && tabNavEl.scrollWidth > tabNavEl.clientWidth + 1;
      tabNavEl.classList.toggle('fade-left', scrollable && tabNavEl.scrollLeft > 2);
      tabNavEl.classList.toggle('fade-right', scrollable && tabNavEl.scrollLeft + tabNavEl.clientWidth < tabNavEl.scrollWidth - 2);
    };
    tabNavEl.addEventListener('scroll', updateStripFade, { passive: true });
    // Switching from the sidebar to the strip (window narrowed) starts the
    // strip at its left end; bring the open tab into view once at that point.
    let wasStrip = isStrip();
    window.addEventListener('resize', () => {
      const strip = isStrip();
      if (strip && !wasStrip) {
        const active = tabNavEl.querySelector('.tab-button.active');
        if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      wasStrip = strip;
      updateStripFade();
    }, { passive: true });
    tabNavEl.addEventListener('wheel', (e) => {
      if (!isStrip() || tabNavEl.scrollWidth <= tabNavEl.clientWidth) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // already sideways
      e.preventDefault();
      tabNavEl.scrollLeft += e.deltaY;
    }, { passive: false });
    tabs.forEach(tab => tab.addEventListener('click', () => {
      if (isStrip()) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      updateStripFade();
    }));
    updateStripFade();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateStripFade);
  }

  // The HTML ships with the settings panel visible; activate its tab button so
  // the indicator and ARIA state are correct on first paint.
  if (!document.querySelector('.tab-button.active')) {
    const initialTab = document.querySelector('.tab-button[data-tab="settings-content"]');
    if (initialTab) initialTab.click();
  }

  // Place the indicator under the default tab without animating on load
  positionTabIndicator(false);

  // Keep the indicator aligned when the tab bar re-wraps or the web font loads
  window.addEventListener('resize', () => positionTabIndicator(false), { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => positionTabIndicator(false));
  }

  loadModels();
  initShortcutCard(); // Show the user's actual popup shortcut (may be remapped)
  initBrandVersion(); // Show the extension version (+ Web Store update nudge)
  loadLists(); // Load lists on initial page load

  loadThemeSetting(); // Load visual theme setting
  loadDefaultPromptSelect(); // Load default prompt selector
  loadAnkiSettings(); // Load saved Anki settings on page load
  loadReminderSettings(); // Load saved Reminder settings on page load
  loadFollowupSettings(); // Load follow-up custom message
  loadImplicitContextSetting(); // Load implicit context toggle
  loadWordCursorSetting();
  loadMarkSavedWordsSetting();
  loadHallucinationGuardSettings(); // Load Hallucination Guard settings
  loadSearchApiSettings(); // Load Search API settings
  loadUsageDashboard(); // Load usage & token tracking dashboard (Issue #28)
  loadLocalSecretsSetting(); // Load Local-only API-key mode setting
  loadPdfAuthorName(); // Load Custom Author Name
  loadPdfViewerToggle(); // Load PDF interception toggle

  // Check if a specific tab was requested (e.g. from popup troubleshooting action)
  function activateRequestedTab(tabName) {
    const targetBtn = document.querySelector(`.tab-button[data-tab="${tabName}"]`);
    if (targetBtn) {
      targetBtn.click();
      targetBtn.scrollIntoView({ behavior: 'smooth' });
    }
    chrome.storage.local.remove('activeOptionsTab');
  }

  chrome.storage.local.get(['activeOptionsTab', 'onboardingDismissed'], (data) => {
    if (data.activeOptionsTab) {
      activateRequestedTab(data.activeOptionsTab);
    } else if (!data.onboardingDismissed) {
      // First-time users land on Get Started until onboarding is done or dismissed
      const gsBtn = document.querySelector('.tab-button[data-tab="get-started-content"]');
      if (gsBtn) gsBtn.click();
    }
  });

  // Also listen for changes so deep-linking, theme syncing, and memory model updates work when options page is already open
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.uiTheme) {
      loadThemeSetting();
    }
    if (area === 'sync' && (changes.customFsrsWeights || changes.customFsrsWeightsMeta)) {
      loadMemoryModelSettings();
    }
    if (area === 'local' && changes.activeOptionsTab && changes.activeOptionsTab.newValue) {
      activateRequestedTab(changes.activeOptionsTab.newValue);
    }
    if (area === 'local' && changes.aiUsageStats) {
      loadUsageDashboard(); // live-refresh while lookups happen elsewhere
    }
  });

  // Helper helper to safely add listeners
  function safeAddListener(id, event, handler) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener(event, handler);
    } else {
      console.warn(`Element with ID '${id}' not found for event '${event}'`);
    }
  }

  // --- REVISED: Safe Event Listener Attachments ---
  safeAddListener('ui-theme-select', 'change', saveThemeSetting);
  safeAddListener('add-model-btn', 'click', () => showModelForm(false));
  safeAddListener('edit-model-btn', 'click', editSelectedModel);
  safeAddListener('delete-model-btn', 'click', deleteSelectedModel);
  safeAddListener('model-select', 'change', (e) => setDefaultModel(e.target.value));
  safeAddListener('reorder-models-btn', 'click', openReorderModelsModal);
  safeAddListener('reorder-models-cancel-btn', 'click', () => {
    const modal = document.getElementById('reorder-models-modal');
    if (modal) modal.style.display = 'none';
  });
  safeAddListener('reorder-models-modal', 'click', (e) => {
    if (e.target.id === 'reorder-models-modal') {
      e.target.style.display = 'none';
    }
  });
  safeAddListener('reorder-models-save-btn', 'click', saveReorderedModels);
  safeAddListener('enable-model-fallback', 'change', (e) => {
    chrome.storage.sync.set({ enableModelFallback: e.target.checked }, () => showSaved(e.target));
  });
  safeAddListener('enable-implicit-context', 'change', (e) => {
    chrome.storage.sync.set({ enableImplicitContext: e.target.checked }, () => showSaved(e.target));
  });
  safeAddListener('word-cursor-fullscreen', 'change', (e) => {
    chrome.storage.sync.set({ wordCursorInFullscreen: e.target.checked }, () => showSaved(e.target));
  });
  safeAddListener('mark-saved-words', 'change', (e) => {
    chrome.storage.sync.set({ markSavedWordsOnPages: e.target.checked }, () => showSaved(e.target));
  });
  safeAddListener('clear-usage-btn', 'click', clearUsageData);
  safeAddListener('show-user-questions-checkbox', 'change', (e) => {
    chrome.storage.sync.set({ showUserQuestions: e.target.checked }, () => showSaved(e.target));
  });
  safeAddListener('enable-local-secrets', 'change', handleLocalSecretsToggle);
  safeAddListener('save-model-btn', 'click', saveModel);
  safeAddListener('provider-preset-select', 'change', applyProviderPreset);
  safeAddListener('endpoint', 'input', updateApiKeyGuidance);
  safeAddListener('apiKey', 'input', handleApiKeyInput);
  safeAddListener('apiKey-provider-link', 'click', (e) => {
    e.preventDefault();
    const href = e.currentTarget.getAttribute('href');
    if (href && href !== '#') openInNewTab(href);
  });
  safeAddListener('fetch-models-btn', 'click', () => fetchProviderModels(true, false));
  safeAddListener('model-select-dropdown', 'change', handleModelDropdownChange);
  safeAddListener('detect-ollama-btn', 'click', () => fetchProviderModels(true, false));
  safeAddListener('onboarding-dismiss-btn', 'click', () => {
    chrome.storage.local.set({ onboardingDismissed: true });
    const card = document.getElementById('onboarding-card');
    if (card) card.style.display = 'none';
  });
  safeAddListener('open-shortcuts-btn', 'click', openShortcutsPage);
  safeAddListener('onboarding-set-shortcut-btn', 'click', openShortcutsPage);
  safeAddListener('open-practice-page-btn', 'click', () => {
    // A fresh page with plenty of selectable text — the natural place to try the popup
    openInNewTab('https://en.wikipedia.org/wiki/Special:Random');
  });
  safeAddListener('default-prompt-select', 'change', (e) => saveDefaultPromptId(e.target.value));
  safeAddListener('cancel-model-btn', 'click', hideModelForm);
  autosaveOn(['pdf-author-name'], savePdfAuthorName);
  safeAddListener('pdf-viewer-enabled-checkbox', 'change', savePdfViewerToggle);
  autosaveOn(['followup-custom-message', 'static-followup-chips', 'ai-followup-suggestions-checkbox'], saveFollowupSettings);
  safeAddListener('enable-hallucination-guard', 'change', saveHallucinationGuardSettings);
  safeAddListener('verification-model-select', 'change', saveHallucinationGuardSettings);
  autosaveOn(['tavily-api-key'], saveSearchApiSettings);
  safeAddListener('run-test-setup-btn', 'click', () => runDiagnosticTest());
  safeAddListener('test-form-model-btn', 'click', () => runFormDiagnosticTest());
  safeAddListener('copy-diag-btn', 'click', copyDiagnosticInfo);
  safeAddListener('support-run-test-btn', 'click', () => {
    const settingsTab = document.querySelector('.tab-button[data-tab="settings-content"]');
    if (settingsTab) settingsTab.click();
    runDiagnosticTest();
    document.getElementById('test-setup-container')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Init FAQ Accordion handlers
  document.querySelectorAll('.faq-question').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      if (item) {
        item.classList.toggle('active');
      }
    });
  });

  safeAddListener('export-history', 'click', exportHistory);
  safeAddListener('import-history', 'click', () => document.getElementById('import-file-input').click());
  safeAddListener('import-file-input', 'change', importHistory);
  safeAddListener('list-select', 'change', (e) => {
    if (e.target.value === "__create_new__") {
      addList();
    } else {
      applyFilters();
    }
  });
  safeAddListener('add-list-btn', 'click', addList);
  safeAddListener('add-sub-list-btn', 'click', addSubList);
  safeAddListener('rename-list-btn', 'click', renameList);
  safeAddListener('delete-list-btn', 'click', deleteList);
  safeAddListener('reorder-lists-btn', 'click', openReorderModal);

  safeAddListener('export-all-history', 'click', exportAllHistory);
  safeAddListener('import-all-history', 'click', () => document.getElementById('import-file-input').click());

  safeAddListener('clear-history', 'click', clearAllHistory);
  safeAddListener('reset-all-settings-btn', 'click', resetAllSettings);

  safeAddListener('export-all-settings-btn', 'click', exportAllSettings);
  safeAddListener('import-all-settings-btn', 'click', () => document.getElementById('import-settings-file-input').click());
  safeAddListener('import-settings-file-input', 'change', importAllSettings);

  autosaveOn(['anki-deck-select', 'anki-word-field-select', 'anki-definition-field-select'], saveAnkiSettings);
  // A new note type reloads its fields first; the mapping saves once complete.
  safeAddListener('anki-model-select', 'change', async (e) => {
    await loadAnkiFields(e.target.value);
    saveAnkiSettings(e.target);
  });
  safeAddListener('anki-refresh-btn', 'click', loadAnkiDecksAndModels);

  autosaveOn(['reminder-frequency', 'backup-subfolder', ...Object.values(BACKUP_INCLUDE_KEYS)], saveReminderSettings);
  safeAddListener('manual-backup-btn', 'click', () => {
    const backupInclude = getBackupIncludeFromUI();
    const hasAnySelected = Object.values(backupInclude).some(Boolean);
    if (!hasAnySelected) {
      updateReminderStatus('Please select at least one item to back up.', 'error');
      return;
    }
    chrome.storage.sync.set({ backupInclude: backupInclude });
    chrome.runtime.sendMessage({ type: "manualBackup", backupInclude });
    updateReminderStatus('Manual backup initiated... check Downloads.', 'info');
  });
  safeAddListener('backup-select-all-btn', 'click', (e) => {
    for (const elementId of Object.values(BACKUP_INCLUDE_KEYS)) {
      const el = document.getElementById(elementId);
      if (el) el.checked = true;
    }
    saveReminderSettings(e.currentTarget);
  });
  safeAddListener('backup-deselect-all-btn', 'click', (e) => {
    for (const elementId of Object.values(BACKUP_INCLUDE_KEYS)) {
      const el = document.getElementById(elementId);
      if (el) el.checked = false;
    }
    saveReminderSettings(e.currentTarget); // refuses an empty selection and says so
  });

  safeAddListener('restore-backup-btn', 'click', () => document.getElementById('restore-backup-file').click());
  safeAddListener('restore-backup-file', 'change', restoreBackup);

  safeAddListener('save-custom-prompt-btn', 'click', savePrompt);
  safeAddListener('cancel-custom-prompt-btn', 'click', cancelPromptEdit);
  safeAddListener('ask-ai-button-style', 'change', (e) => {
    const customContainer = document.getElementById('ask-ai-custom-icon-container');
    if (customContainer) {
      customContainer.style.display = e.target.value === 'custom' ? 'block' : 'none';
    }
    saveAskAiButtonStyle();
  });
  safeAddListener('ask-ai-custom-icon', 'input', debounce(() => {
    saveAskAiButtonStyle();
  }, 400));

  const promptIconInput = document.getElementById('prompt-icon');
  const promptIconPreview = document.getElementById('prompt-icon-preview');
  if (promptIconInput) {
    promptIconInput.addEventListener('input', () => {
      if (promptIconPreview) {
        promptIconPreview.textContent = promptIconInput.value.trim();
      }
    });
  }
  document.querySelectorAll('.prompt-icon-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const icon = chip.dataset.icon;
      if (promptIconInput) {
        promptIconInput.value = icon;
        if (promptIconPreview) {
          promptIconPreview.textContent = icon;
        }
      }
    });
  });

  // --- TTS Event Listeners ---
  safeAddListener('tts-test-btn', 'click', testTTSVoice);
  autosaveOn(['tts-voice-select', 'tts-rate-range'], saveTTSSettings);
  safeAddListener('tts-rate-range', 'input', (e) => {
    const valSpan = document.getElementById('tts-rate-value');
    if (valSpan) valSpan.textContent = e.target.value;
  });

  // --- STT Event Listeners ---
  autosaveOn(['stt-engine-select', 'stt-api-key', 'stt-api-url', 'stt-model', 'stt-custom-headers', 'stt-custom-formdata'], saveSTTSettings);
  safeAddListener('stt-engine-select', 'change', (e) => {
    const apiSettings = document.getElementById('stt-api-settings');
    if (apiSettings) {
      apiSettings.style.display = e.target.value === 'api' ? 'block' : 'none';
    }
  });

  safeAddListener('history-search', 'input', debounce(applyFilters, 300));
  safeAddListener('date-filter', 'change', applyFilters);
  safeAddListener('favorites-only', 'change', applyFilters);

  safeAddListener('toggle-bulk-mode', 'click', toggleBulkMode);
  safeAddListener('select-all-checkbox', 'change', toggleSelectAll);
  safeAddListener('bulk-delete-btn', 'click', bulkDelete);
  safeAddListener('bulk-move-btn', 'click', bulkMove);
  safeAddListener('bulk-anki-btn', 'click', bulkExportToAnki);

  // --- NEW: Flashcard Event Listeners ---
  safeAddListener('start-review-btn', 'click', startFlashcardReview);
  safeAddListener('show-answer-btn', 'click', showFlashcardAnswer);
  safeAddListener('review-again-btn', 'click', startFlashcardReview);
  document.querySelectorAll('.rating-btn').forEach(btn => {
    btn.addEventListener('click', (e) => rateFlashcard(parseInt(e.target.dataset.rating)));
  });
  initMemoryModelSection();
  initFocusMode();
  initDueBadgeToggle();

  // --- NEW: PDF File Access Check ---
  // MV3 removed chrome.extension (and with it isAllowedFileSchemeAccess),
  // and the common workaround — chrome.permissions.contains({origins:
  // ['file:///*']}) — merely MIRRORS the chrome://extensions toggle via an
  // undocumented reflection that has shipped false results in both
  // directions. The verdict here therefore comes from a real file:// read,
  // the exact mechanism the PDF viewer uses for local documents: if the
  // probe succeeds, local PDFs will genuinely load; if it fails, they
  // won't, whatever any API claims. Toggling "Allow access to file URLs"
  // reloads the extension, so a fresh probe per page load stays accurate.
  function setFileAccessUi(isAllowed) {
    document.getElementById('file-access-success').style.display = isAllowed ? 'block' : 'none';
    document.getElementById('file-access-warning').style.display = isAllowed ? 'none' : 'block';
  }

  function probeLocalFileAccess() {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => { if (!settled) { settled = true; resolve(ok); } };
      try {
        const xhr = new XMLHttpRequest();
        // The filesystem root always exists, and its generated listing is
        // tiny — probing it exercises the permission gate without touching
        // any user file or depending on a specific path existing.
        xhr.open('GET', 'file:///', true);
        xhr.timeout = 4000;
        xhr.onload = () => finish(true);
        xhr.onerror = () => finish(false);
        xhr.ontimeout = () => finish(false);
        xhr.send(null);
        // Belt-and-braces: some engines may invoke no callback at all.
        setTimeout(() => finish(false), 5000);
      } catch (e) {
        finish(false);
      }
    });
  }

  probeLocalFileAccess().then(setFileAccessUi);

  safeAddListener('open-extensions-page-btn', 'click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
  });

  // --- NEW: Storage Listener for Real-time Backup Status ---
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
      if (changes.lastBackupTime || changes.lastBackupError || changes.lastBackupType) {
        // Reload status display only (avoid resetting active UI inputs)
        loadBackupStatus();
      }
    }
  });
});


// --- NEW: MODEL MANAGEMENT ---

// --- PROVIDER PRESETS (form helper only; never persisted with the model) ---
const PROVIDER_PRESETS = {
  groq: {
    name: 'Groq Llama',
    providerLabel: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'llama-3.3-70b-versatile',
    requiresKey: true,
    keyPlaceholder: 'Paste your Groq API key (e.g. gsk_...)',
    keyLink: 'https://console.groq.com/keys',
    keyLinkText: 'Get a free Groq API key →'
  },
  gemini: {
    name: 'Gemini Flash',
    providerLabel: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-2.5-flash',
    requiresKey: true,
    keyPlaceholder: 'Paste your Gemini API key (e.g. AIzaSy...)',
    keyLink: 'https://aistudio.google.com/app/apikey',
    keyLinkText: 'Get a free Google Gemini API key →'
  },
  openrouter: {
    name: 'OpenRouter Model',
    providerLabel: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    requiresKey: false,
    keyPlaceholder: 'Paste your OpenRouter API key (optional for free models)',
    keyLink: 'https://openrouter.ai/keys',
    keyLinkText: 'Get an OpenRouter API key →'
  },
  openai: {
    name: 'OpenAI Mini',
    providerLabel: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    requiresKey: true,
    keyPlaceholder: 'Paste your OpenAI API key (e.g. sk-...)',
    keyLink: 'https://platform.openai.com/api-keys',
    keyLinkText: 'Get an OpenAI API key →'
  },
  ollama: {
    name: 'Local Ollama',
    providerLabel: 'Ollama',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.2',
    requiresKey: false,
    keyPlaceholder: 'Not needed for local Ollama (leave blank)',
    keyLink: '',
    keyLinkText: ''
  }
};

function resetModelHelpers() {
  const select = document.getElementById('model-select-dropdown');
  const status = document.getElementById('model-fetch-status');
  if (select) {
    select.style.display = 'none';
    select.innerHTML = '';
  }
  if (status) {
    status.style.display = 'none';
    status.innerHTML = '';
    status.className = 'model-fetch-note info';
  }
}

// Backward compatibility alias
function resetOllamaHelpers() {
  resetModelHelpers();
}

function updateApiKeyGuidance() {
  const providerKey = document.getElementById('provider-preset-select')?.value || 'custom';
  const endpointVal = (document.getElementById('endpoint')?.value || '').trim();
  const apiKeyInput = document.getElementById('apiKey');
  const badge = document.getElementById('apiKey-status-badge');
  const hint = document.getElementById('apiKey-hint');
  const linkContainer = document.getElementById('apiKey-link-container');
  const providerLink = document.getElementById('apiKey-provider-link');

  if (!badge || !hint) return;

  const preset = PROVIDER_PRESETS[providerKey];
  const isLocalEndpoint = endpointVal.includes('localhost') ||
                          endpointVal.includes('127.0.0.1') ||
                          endpointVal.startsWith('http://192.168.') ||
                          endpointVal.startsWith('http://10.') ||
                          endpointVal.includes('0.0.0.0');

  if (providerKey === 'ollama' || (providerKey === 'custom' && isLocalEndpoint && endpointVal)) {
    badge.textContent = 'Not needed (Local Model)';
    badge.style.background = 'rgba(16, 185, 129, 0.15)';
    badge.style.color = 'var(--secondary-color)';
    hint.innerHTML = 'Local models run offline on your machine (like Ollama or LM Studio) and <strong>do not require</strong> an API key.';
    if (apiKeyInput) apiKeyInput.placeholder = 'Not required for local models (leave blank)';
    if (linkContainer) linkContainer.style.display = 'none';
  } else if (providerKey === 'openrouter') {
    badge.textContent = 'Optional for Free Models';
    badge.style.background = 'rgba(16, 185, 129, 0.15)';
    badge.style.color = 'var(--secondary-color)';
    hint.innerHTML = 'OpenRouter models are fetched publicly. Leave API key blank for <code>:free</code> models, or paste a key for paid models.';
    if (apiKeyInput && preset.keyPlaceholder) apiKeyInput.placeholder = preset.keyPlaceholder;
    if (linkContainer && providerLink && preset.keyLink) {
      providerLink.href = preset.keyLink;
      providerLink.textContent = preset.keyLinkText || 'Get an OpenRouter API key →';
      linkContainer.style.display = 'block';
    } else if (linkContainer) {
      linkContainer.style.display = 'none';
    }
  } else if (preset && preset.requiresKey) {
    const providerTitle = preset.providerLabel || preset.name;
    badge.textContent = `Required for ${providerTitle}`;
    badge.style.background = 'rgba(59, 130, 246, 0.15)';
    badge.style.color = 'var(--primary-color)';
    hint.innerHTML = `<strong>Required:</strong> ${providerTitle} requires an API key to authenticate requests. 💡 <em>Paste your key to automatically fetch and choose from all currently active models!</em>`;
    if (apiKeyInput && preset.keyPlaceholder) apiKeyInput.placeholder = preset.keyPlaceholder;
    if (linkContainer && providerLink && preset.keyLink) {
      providerLink.href = preset.keyLink;
      providerLink.textContent = preset.keyLinkText || `Get a free ${providerTitle} API key →`;
      linkContainer.style.display = 'block';
    } else if (linkContainer) {
      linkContainer.style.display = 'none';
    }
  } else {
    // Custom / Manual
    if (isLocalEndpoint && endpointVal) {
      badge.textContent = 'Not needed (Local Model)';
      badge.style.background = 'rgba(16, 185, 129, 0.15)';
      badge.style.color = 'var(--secondary-color)';
      hint.innerHTML = 'Local models run offline on your computer and <strong>do not require</strong> an API key.';
      if (apiKeyInput) apiKeyInput.placeholder = 'Not required for local models (leave blank)';
      if (linkContainer) linkContainer.style.display = 'none';
    } else if (endpointVal) {
      badge.textContent = 'Required for Cloud Providers';
      badge.style.background = 'rgba(59, 130, 246, 0.15)';
      badge.style.color = 'var(--primary-color)';
      hint.innerHTML = '<strong>Required:</strong> Online AI providers require an API key to authenticate requests. (Leave blank only for local offline models).';
      if (apiKeyInput) apiKeyInput.placeholder = 'Paste your API key (e.g., sk-..., gsk_..., AIza...)';
      if (linkContainer) linkContainer.style.display = 'none';
    } else {
      badge.textContent = 'Required for cloud · Optional for local';
      badge.style.background = 'rgba(148, 163, 184, 0.15)';
      badge.style.color = 'var(--text-muted)';
      hint.innerHTML = 'Required for online AI services (Groq, Gemini, OpenAI, etc.). Leave blank <strong>only</strong> if you run a local model on your computer (Ollama, LM Studio).';
      if (apiKeyInput) apiKeyInput.placeholder = 'Paste your API key (leave blank for local models)';
      if (linkContainer) linkContainer.style.display = 'none';
    }
  }
}

let apiKeyFetchDebounce = null;
function handleApiKeyInput() {
  updateApiKeyGuidance();
  const providerKey = document.getElementById('provider-preset-select')?.value || 'custom';
  const apiKey = (document.getElementById('apiKey')?.value || '').trim();
  if (apiKeyFetchDebounce) clearTimeout(apiKeyFetchDebounce);
  if (['groq', 'gemini', 'openai', 'openrouter'].includes(providerKey) && apiKey.length >= 8) {
    apiKeyFetchDebounce = setTimeout(() => {
      fetchProviderModels(false, true);
    }, 600);
  }
}

function handleModelDropdownChange(e) {
  const selectedModelId = e.target.value;
  if (!selectedModelId) return;
  const modelNameInput = document.getElementById('modelName');
  if (modelNameInput) modelNameInput.value = selectedModelId;

  const providerKey = document.getElementById('provider-preset-select')?.value || 'custom';
  const nameInput = document.getElementById('configName');
  const currentName = nameInput ? nameInput.value.trim() : '';
  const isPresetName = !currentName || Object.values(PROVIDER_PRESETS).some(p => p.name === currentName) ||
                       currentName.startsWith('Groq') || currentName.startsWith('Gemini') ||
                       currentName.startsWith('OpenRouter') || currentName.startsWith('OpenAI') ||
                       currentName.startsWith('Ollama') || currentName.startsWith('Local Ollama');
  if (isPresetName && nameInput) {
    const providerLabel = PROVIDER_PRESETS[providerKey]?.providerLabel || providerKey;
    nameInput.value = `${providerLabel} (${selectedModelId})`;
  }
}

async function fetchProviderModels(isManualTrigger = false, autoSelect = true) {
  const providerKey = document.getElementById('provider-preset-select')?.value || 'custom';
  const apiKey = (document.getElementById('apiKey')?.value || '').trim();
  const statusEl = document.getElementById('model-fetch-status');
  const dropdownEl = document.getElementById('model-select-dropdown');
  const modelNameInput = document.getElementById('modelName');
  const configNameInput = document.getElementById('configName');
  const fetchBtn = document.getElementById('fetch-models-btn');
  const preset = PROVIDER_PRESETS[providerKey];
  const providerTitle = preset?.providerLabel || providerKey;

  if (providerKey === 'custom') {
    if (statusEl && isManualTrigger) {
      statusEl.style.display = 'block';
      statusEl.className = 'model-fetch-note info';
      statusEl.textContent = 'For custom providers, please enter your Model Name and Endpoint URL directly.';
    }
    return;
  }

  if (preset && preset.requiresKey && !apiKey) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'model-fetch-note warning';
      statusEl.innerHTML = `⚠️ Please paste your <strong>${providerTitle} API key</strong> above to fetch available models.`;
    }
    return;
  }

  if (fetchBtn) fetchBtn.disabled = true;
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.className = 'model-fetch-note running';
    statusEl.innerHTML = `<svg class="oi oi-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg> Fetching active models from ${providerTitle}…`;
  }

  try {
    let models = [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    if (providerKey === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let errMsg = `HTTP ${res.status}`;
        try {
          const errObj = JSON.parse(errText);
          if (errObj.error?.message) errMsg = errObj.error.message;
        } catch (e) {}
        throw new Error(errMsg);
      }
      const data = await res.json();
      models = (data.data || [])
        .filter(m => m.active !== false && !m.id.toLowerCase().startsWith('whisper') && !m.id.toLowerCase().includes('guard'))
        .map(m => ({
          id: m.id,
          name: m.id,
          recommended: m.id.includes('llama-3.3-70b') || m.id.includes('llama-3.1-8b') || m.id.includes('deepseek-r1')
        }))
        .sort((a, b) => {
          if (a.recommended && !b.recommended) return -1;
          if (!a.recommended && b.recommended) return 1;
          return a.id.localeCompare(b.id);
        });
    } else if (providerKey === 'openrouter') {
      const headers = apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {};
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers,
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      models = (data.data || [])
        .map(m => {
          const isFree = m.id.endsWith(':free');
          return {
            id: m.id,
            name: `${m.name || m.id}${isFree ? ' ⭐ [Free]' : ''}`,
            isFree,
            recommended: isFree || m.id.includes('llama-3.3')
          };
        })
        .sort((a, b) => {
          if (a.isFree && !b.isFree) return -1;
          if (!a.isFree && b.isFree) return 1;
          return a.id.localeCompare(b.id);
        });
    } else if (providerKey === 'gemini') {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let errMsg = `HTTP ${res.status}`;
        try {
          const errObj = JSON.parse(errText);
          if (errObj.error?.message) errMsg = errObj.error.message;
        } catch (e) {}
        throw new Error(errMsg);
      }
      const data = await res.json();
      models = (data.models || [])
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => {
          const id = m.name.replace(/^models\//, '');
          return {
            id: id,
            name: `${m.displayName || id} (${id})`,
            recommended: id.includes('flash')
          };
        })
        .sort((a, b) => {
          if (a.recommended && !b.recommended) return -1;
          if (!a.recommended && b.recommended) return 1;
          return a.id.localeCompare(b.id);
        });
    } else if (providerKey === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let errMsg = `HTTP ${res.status}`;
        try {
          const errObj = JSON.parse(errText);
          if (errObj.error?.message) errMsg = errObj.error.message;
        } catch (e) {}
        throw new Error(errMsg);
      }
      const data = await res.json();
      models = (data.data || [])
        .filter(m => /^(gpt-|o1|o3|chatgpt-)/i.test(m.id) && !m.id.includes('instruct') && !m.id.includes('realtime') && !m.id.includes('audio') && !m.id.includes('embedding') && !m.id.includes('tts') && !m.id.includes('dall-e'))
        .map(m => ({
          id: m.id,
          name: m.id,
          recommended: m.id.includes('gpt-4o-mini') || m.id.includes('gpt-4o')
        }))
        .sort((a, b) => {
          if (a.recommended && !b.recommended) return -1;
          if (!a.recommended && b.recommended) return 1;
          return a.id.localeCompare(b.id);
        });
    } else if (providerKey === 'ollama') {
      const res = await fetch('http://localhost:11434/api/tags', {
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      models = (data.models || [])
        .map(m => ({
          id: m.name,
          name: m.name,
          recommended: true
        }));
      if (models.length === 0) {
        if (statusEl) {
          statusEl.className = 'model-fetch-note warning';
          statusEl.innerHTML = 'Ollama is running but has no models installed. Run <code>ollama pull llama3.2</code> in your terminal first.';
        }
        if (fetchBtn) fetchBtn.disabled = false;
        return;
      }
    }

    if (models.length === 0) {
      if (statusEl) {
        statusEl.className = 'model-fetch-note warning';
        statusEl.textContent = `No chat-compatible models were found from ${providerTitle}.`;
      }
      return;
    }

    // Populate the dropdown
    if (dropdownEl) {
      dropdownEl.innerHTML = '';
      const defaultOpt = document.createElement('option');
      defaultOpt.value = '';
      defaultOpt.textContent = `-- Select from ${models.length} active models --`;
      dropdownEl.appendChild(defaultOpt);

      models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.name;
        dropdownEl.appendChild(opt);
      });

      dropdownEl.style.display = 'block';

      const currentVal = modelNameInput ? modelNameInput.value.trim() : '';
      const matched = models.find(m => m.id === currentVal);
      if (matched) {
        dropdownEl.value = matched.id;
      } else if (autoSelect) {
        const recommended = models.find(m => m.recommended) || models[0];
        if (recommended && (!currentVal || currentVal === preset?.model)) {
          dropdownEl.value = recommended.id;
          if (modelNameInput) modelNameInput.value = recommended.id;
          if (configNameInput && (!configNameInput.value.trim() || Object.values(PROVIDER_PRESETS).some(p => p.name === configNameInput.value.trim()))) {
            configNameInput.value = `${providerTitle} (${recommended.id})`;
          }
        }
      }
    }

    if (statusEl) {
      statusEl.className = 'model-fetch-note success';
      statusEl.innerHTML = `✓ Successfully fetched <strong>${models.length} active models</strong> from ${providerTitle}. Select one from the dropdown above!`;
    }
  } catch (err) {
    if (statusEl) {
      statusEl.className = 'model-fetch-note error';
      statusEl.innerHTML = `⚠️ Failed to fetch models: ${escapeHTML(err.message || 'Connection error')}`;
    }
  } finally {
    if (fetchBtn) fetchBtn.disabled = false;
  }
}

// Backward compatibility alias
function detectOllamaModels() {
  return fetchProviderModels(true, false);
}

function applyProviderPreset() {
  const key = document.getElementById('provider-preset-select').value;
  const preset = PROVIDER_PRESETS[key];
  resetModelHelpers();
  if (!preset) {
    updateApiKeyGuidance();
    return;
  }
  document.getElementById('endpoint').value = preset.endpoint;
  document.getElementById('modelName').value = preset.model;
  const nameInput = document.getElementById('configName');
  const currentName = nameInput.value.trim();
  const isPresetName = !currentName || Object.values(PROVIDER_PRESETS).some(p => p.name === currentName);
  if (isPresetName) nameInput.value = preset.name;
  updateApiKeyGuidance();

  const apiKey = (document.getElementById('apiKey')?.value || '').trim();
  if (key === 'openrouter' || key === 'ollama') {
    fetchProviderModels(false, true);
  } else if (apiKey) {
    fetchProviderModels(false, true);
  } else {
    const status = document.getElementById('model-fetch-status');
    if (status) {
      status.style.display = 'block';
      status.className = 'model-fetch-note info';
      status.innerHTML = `💡 <strong>Auto-fetch models:</strong> Paste your <strong>${preset.providerLabel}</strong> API key above to automatically load and choose from all currently active models provided by ${preset.providerLabel}.`;
    }
  }
}

function showModelForm(isEdit = false, model = {}) {
  document.getElementById('form-title').textContent = isEdit ? 'Edit Model' : 'Add New Model';
  document.getElementById('model-id').value = model.id || '';
  document.getElementById('configName').value = model.name || '';
  document.getElementById('endpoint').value = model.endpointUrl || '';
  document.getElementById('modelName').value = model.modelName || '';
  document.getElementById('apiKey').value = model.apiKey || '';
  document.getElementById('enableSearchGrounding').checked = model.enableSearchGrounding || false;

  resetModelHelpers();

  const presetEntry = Object.entries(PROVIDER_PRESETS).find(([, p]) => p.endpoint === (model.endpointUrl || '').trim());
  document.getElementById('provider-preset-select').value = presetEntry ? presetEntry[0] : 'custom';
  updateApiKeyGuidance();

  if (isEdit && (model.apiKey || (presetEntry && (presetEntry[0] === 'openrouter' || presetEntry[0] === 'ollama')))) {
    fetchProviderModels(false, false);
  }

  const noModelsMsg = document.getElementById('no-models-message');
  if (noModelsMsg) noModelsMsg.style.display = 'none';

  const formContainer = document.getElementById('model-form-container');
  formContainer.style.display = 'block';
  document.getElementById('model-selection-container').style.display = 'none';
  formContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideModelForm() {
  document.getElementById('model-form-container').style.display = 'none';
  document.getElementById('model-selection-container').style.display = 'flex';
  const noModelsMsg = document.getElementById('no-models-message');
  const selectEl = document.getElementById('model-select');
  if (noModelsMsg && (!selectEl || selectEl.options.length === 0)) {
    noModelsMsg.style.display = 'block';
  }
  document.getElementById('model-id').value = '';
  document.getElementById('configName').value = '';
  document.getElementById('endpoint').value = '';
  document.getElementById('modelName').value = '';
  document.getElementById('apiKey').value = '';
  document.getElementById('enableSearchGrounding').checked = false;
  document.getElementById('provider-preset-select').value = 'custom';
  resetModelHelpers();
  updateApiKeyGuidance();
}

// --- UNIFIED SECRET STORAGE ACCESSORS (Issue #32) ---
// Secret-bearing keys: 'models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'
// When secretsLocalOnly is true, these reside in chrome.storage.local; otherwise in chrome.storage.sync.
const SECRET_STORAGE_KEYS = new Set(['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders']);

function isSecretsLocalOnly() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ secretsLocalOnly: false }, (data) => {
      resolve(Boolean(data.secretsLocalOnly));
    });
  });
}

function getSecretStorage(requestedKeys, defaults = {}) {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ secretsLocalOnly: false }, (syncFlag) => {
      const isLocalOnly = Boolean(syncFlag.secretsLocalOnly);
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

function setSecretStorage(items) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get({ secretsLocalOnly: false }, (syncFlag) => {
      const isLocalOnly = Boolean(syncFlag.secretsLocalOnly);
      const syncItems = {};
      const localItems = {};

      Object.entries(items).forEach(([k, v]) => {
        if (SECRET_STORAGE_KEYS.has(k)) {
          if (isLocalOnly) localItems[k] = v;
          else syncItems[k] = v;
        } else {
          syncItems[k] = v;
        }
      });

      const promises = [];
      if (Object.keys(syncItems).length > 0) {
        promises.push(new Promise((res, rej) => {
          chrome.storage.sync.set(syncItems, () => {
            if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message));
            else res();
          });
        }));
      }
      if (Object.keys(localItems).length > 0) {
        promises.push(new Promise((res, rej) => {
          chrome.storage.local.set(localItems, () => {
            if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message));
            else res();
          });
        }));
      }

      Promise.all(promises).then(() => {
        // Keep a single source of truth: the inactive area must never hold
        // secret copies, so sweep it after every save. Normally a no-op; it
        // heals strays left behind by failed migrations or older restores.
        const inactiveArea = isLocalOnly ? chrome.storage.sync : chrome.storage.local;
        inactiveArea.remove([...SECRET_STORAGE_KEYS], () => resolve());
      }).catch(reject);
    });
  });
}

function removeSecretStorage(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get({ secretsLocalOnly: false }, (syncFlag) => {
      const isLocalOnly = Boolean(syncFlag.secretsLocalOnly);
      const syncKeys = [];
      const localKeys = [];

      keys.forEach(k => {
        if (SECRET_STORAGE_KEYS.has(k)) {
          if (isLocalOnly) localKeys.push(k);
          else syncKeys.push(k);
        } else {
          syncKeys.push(k);
        }
      });

      const promises = [];
      if (syncKeys.length > 0) {
        promises.push(new Promise((res, rej) => {
          chrome.storage.sync.remove(syncKeys, () => {
            if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message));
            else res();
          });
        }));
      }
      if (localKeys.length > 0) {
        promises.push(new Promise((res, rej) => {
          chrome.storage.local.remove(localKeys, () => {
            if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message));
            else res();
          });
        }));
      }

      Promise.all(promises).then(() => resolve()).catch(reject);
    });
  });
}

function loadLocalSecretsSetting() {
  chrome.storage.sync.get({ secretsLocalOnly: false }, (data) => {
    const checkbox = document.getElementById('enable-local-secrets');
    if (checkbox) {
      checkbox.checked = Boolean(data.secretsLocalOnly);
    }
  });
}

async function handleLocalSecretsToggle(e) {
  const checkbox = e.target;
  const wantLocal = checkbox.checked;
  const statusEl = document.getElementById('local-secrets-status');

  const updateLocalStatus = (msg, isError = false) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.color = isError ? 'var(--danger-color, #d9534f)' : 'var(--secondary-color, #10B981)';
    setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4000);
  };

  if (wantLocal) {
    const confirmed = confirm(
      "Enable Local-Only API Key Mode?\n\n" +
      "Your AI model configurations (including API keys), search keys, and voice keys will be moved to this browser's local storage and removed from Google Chrome Sync.\n\n" +
      "They will no longer sync to other computers or devices signed in with your Google account."
    );
    if (!confirmed) {
      checkbox.checked = false;
      return;
    }

    try {
      const secretKeys = ['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'];
      const syncData = await new Promise(resolve => chrome.storage.sync.get(secretKeys, resolve));
      
      const toLocal = {};
      secretKeys.forEach(k => {
        if (syncData[k] !== undefined) toLocal[k] = syncData[k];
      });
      if (Object.keys(toLocal).length > 0) {
        await new Promise((resolve, reject) => {
          chrome.storage.local.set(toLocal, () => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve();
          });
        });
      }

      // Order matters: copy first, flip the flag second, strip sync last.
      // At every intermediate step the secrets are readable from exactly one
      // area, so a failure mid-way never leaves the user's keys unreachable.
      // (A failed strip merely leaves a stray sync copy that later saves sweep.)
      await new Promise((resolve, reject) => {
        chrome.storage.sync.set({ secretsLocalOnly: true }, () => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve();
        });
      });
      await new Promise((resolve, reject) => {
        chrome.storage.sync.remove(secretKeys, () => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve();
        });
      });

      updateLocalStatus('✓ Local-only mode enabled. Secrets are stored locally on this machine.');
      loadModels();
      loadHallucinationGuardSettings();
      loadSearchApiSettings();
      loadSTTSettings();
    } catch (err) {
      console.error("Failed to enable local secrets mode:", err);
      checkbox.checked = false;
      updateLocalStatus(`Error enabling local-only mode: ${err.message}`, true);
    }
  } else {
    const confirmed = confirm(
      "Disable Local-Only API Key Mode?\n\n" +
      "Your AI model configurations (including API keys), search keys, and voice keys will be uploaded to Google Chrome Sync.\n\n" +
      "They will roam to all devices signed in with your Google account."
    );
    if (!confirmed) {
      checkbox.checked = true;
      return;
    }

    try {
      const secretKeys = ['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'];
      const localData = await new Promise(resolve => chrome.storage.local.get(secretKeys, resolve));

      const toSync = { secretsLocalOnly: false };
      secretKeys.forEach(k => {
        if (localData[k] !== undefined) toSync[k] = localData[k];
      });
      await new Promise((resolve, reject) => {
        chrome.storage.sync.set(toSync, () => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve();
        });
      });

      await new Promise((resolve) => {
        chrome.storage.local.remove(secretKeys, resolve);
      });

      updateLocalStatus('✓ Local-only mode disabled. Secrets will now sync via Google Chrome Sync.');
      loadModels();
      loadHallucinationGuardSettings();
      loadSearchApiSettings();
      loadSTTSettings();
    } catch (err) {
      console.error("Failed to disable local secrets mode:", err);
      checkbox.checked = true;
      updateLocalStatus(`Error disabling local-only mode: ${err.message}`, true);
    }
  }
}

async function saveModel() {
  const modelId = document.getElementById('model-id').value;
  const newModelConfig = {
    id: modelId || `model_${new Date().getTime()}`,
    name: document.getElementById('configName').value.trim(),
    endpointUrl: document.getElementById('endpoint').value.trim(),
    modelName: document.getElementById('modelName').value.trim(),
    apiKey: document.getElementById('apiKey').value.trim(),
    enableSearchGrounding: document.getElementById('enableSearchGrounding').checked
  };

  if (!newModelConfig.name || !newModelConfig.endpointUrl || !newModelConfig.modelName) {
    updateStatus('Configuration Name, Endpoint URL, and Model Name are required.', 'error');
    return;
  }

  try {
    const data = await getSecretStorage(['models', 'defaultModelId']);
    let models = data.models || [];
    if (modelId) { // Editing existing
      models = models.map(m => m.id === modelId ? newModelConfig : m);
    } else { // Adding new
      models.push(newModelConfig);
    }

    // If this is the very first model, make it the default
    let defaultModelId = data.defaultModelId;
    if (!defaultModelId && models.length > 0) {
      defaultModelId = models[0].id;
    }

    await setSecretStorage({ models, defaultModelId });
    const isLocal = newModelConfig.endpointUrl.includes('localhost') || newModelConfig.endpointUrl.includes('127.0.0.1');
    if (!newModelConfig.apiKey && !isLocal) {
      updateStatus('Model saved! Note: Cloud providers usually require an API key to work.', 'success');
    } else {
      updateStatus('Model saved successfully!', 'success');
    }
    hideModelForm();
    loadModels();
  } catch (err) {
    console.error("Error saving model:", err);
    updateStatus(`Error saving model: ${err.message}`, 'error');
  }
}

async function loadModels() {
  try {
    const [data, syncData] = await Promise.all([
      getSecretStorage(['models', 'defaultModelId']),
      new Promise(resolve => chrome.storage.sync.get({ enableModelFallback: true }, resolve))
    ]);
    const models = data.models || [];
    const defaultModelId = data.defaultModelId;
    const selectEl = document.getElementById('model-select');
    const noModelsMsg = document.getElementById('no-models-message');
    const editModelBtn = document.getElementById('edit-model-btn');
    const deleteModelBtn = document.getElementById('delete-model-btn');
    const reorderBtn = document.getElementById('reorder-models-btn');
    const fallbackToggle = document.getElementById('enable-model-fallback');
    if (!selectEl) return;
    selectEl.innerHTML = '';

    // Absent flag means enabled: the fallback chain is the default behavior.
    if (fallbackToggle) fallbackToggle.checked = syncData.enableModelFallback !== false;

    if (models.length === 0) {
      if (noModelsMsg) noModelsMsg.style.display = 'block';
      selectEl.style.display = 'none'; // Hide the select dropdown
      if (editModelBtn) editModelBtn.style.display = 'none'; // Hide edit button
      if (deleteModelBtn) deleteModelBtn.style.display = 'none'; // Hide delete button
      if (reorderBtn) reorderBtn.style.display = 'none';
    } else {
      if (noModelsMsg) noModelsMsg.style.display = 'none';
      selectEl.style.display = 'block'; // Show the select dropdown
      if (editModelBtn) editModelBtn.style.display = ''; // Show edit button (CSS: inline-flex, icon + label)
      if (deleteModelBtn) deleteModelBtn.style.display = ''; // Show delete button
      if (reorderBtn) reorderBtn.style.display = models.length > 1 ? '' : 'none';

      models.forEach(model => {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.name;
        if (model.id === defaultModelId) {
          option.selected = true;
        }
        selectEl.appendChild(option);
      });
    }
    refreshOnboarding(); // any model add/delete/import re-runs the checklist
  } catch (err) {
    console.error("Error loading models:", err);
  }
}

async function loadHallucinationGuardSettings() {
  try {
    const [secretData, syncData] = await Promise.all([
      getSecretStorage(['models', 'verificationModelId']),
      new Promise(resolve => chrome.storage.sync.get({ enableHallucinationGuard: false }, resolve))
    ]);
    const enableGuard = syncData.enableHallucinationGuard || false;
    const verificationModelId = secretData.verificationModelId;
    const models = secretData.models || [];
    
    const guardCheckbox = document.getElementById('enable-hallucination-guard');
    if (guardCheckbox) guardCheckbox.checked = enableGuard;
    
    const verificationSelect = document.getElementById('verification-model-select');
    if (!verificationSelect) return;
    verificationSelect.innerHTML = '';
    
    verificationSelect.dataset.noModels = models.length === 0 ? 'true' : '';
    if (models.length === 0) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'No models available';
      verificationSelect.appendChild(option);
    } else {
      models.forEach(model => {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.name;
        if (model.id === verificationModelId) {
          option.selected = true;
        }
        verificationSelect.appendChild(option);
      });
      // If no valid verification model is selected, select the first one and save
      if (!verificationModelId && models.length > 0) {
        verificationSelect.value = models[0].id;
        saveHallucinationGuardSettings();
      }
    }
    syncHallucinationGuardState();
  } catch (err) {
    console.error("Error loading hallucination guard settings:", err);
  }
}

// The verification model only matters while the guard is on: with the guard
// off (or no models configured) its field is disabled and greyed out.
function syncHallucinationGuardState() {
  const guardOn = !!document.getElementById('enable-hallucination-guard')?.checked;
  const select = document.getElementById('verification-model-select');
  const field = document.getElementById('verification-model-field');
  const noModels = !!(select && select.dataset.noModels === 'true');
  if (select) select.disabled = !guardOn || noModels;
  if (field) {
    field.classList.toggle('setting-disabled', !guardOn || noModels);
    field.title = !guardOn ? 'Turn on Hallucination Guard to choose a verification model' : '';
  }
}

// Called by the guard checkbox and the model picker (with their change
// event: confirm with "Saved ✓"), and by the loader with no event to store a
// default verification model silently.
async function saveHallucinationGuardSettings(event) {
  const enableGuard = document.getElementById('enable-hallucination-guard')?.checked || false;
  const verificationModelId = document.getElementById('verification-model-select')?.value || '';
  syncHallucinationGuardState();

  try {
    await Promise.all([
      new Promise(resolve => chrome.storage.sync.set({ enableHallucinationGuard: enableGuard }, resolve)),
      setSecretStorage({ verificationModelId: verificationModelId })
    ]);
    if (event && event.target) showSaved(event.target);
  } catch (err) {
    console.error("Error saving hallucination guard settings:", err);
  }
}

// --- Usage & Token Tracking dashboard (Issue #28) ---
// Renders the aiUsageStats aggregates the background worker records for every
// OpenAI-compatible chat completion (lookups, verifications, test calls).
const USAGE_STATS_KEY = 'aiUsageStats';
const USAGE_CHART_DAYS = 14;

// Must stay byte-compatible with localDayKey() in background.js: day buckets
// are written there and only read here.
function usageDayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatUsageCount(n) {
  const v = Number(n) || 0;
  if (v >= 1000000) return (v / 1000000).toFixed(v >= 10000000 ? 0 : 1) + 'M';
  if (v >= 1000) return (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'K';
  return String(v);
}

function formatUsageDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (d.toDateString() === new Date().toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function usageBucketEntries(map) {
  return Object.entries(map || {}).filter(([, v]) => v && typeof v === 'object' && (v.requests > 0 || v.totalTokens > 0));
}

async function loadUsageDashboard() {
  try {
    const store = await chrome.storage.local.get(USAGE_STATS_KEY);
    renderUsageDashboard(store[USAGE_STATS_KEY]);
  } catch (err) {
    console.error('Error loading usage stats:', err);
  }
}

function renderUsageDashboard(stats) {
  const emptyEl = document.getElementById('usage-empty-state');
  const bodyEl = document.getElementById('usage-dashboard-body');
  if (!emptyEl || !bodyEl) return;

  const totals = (stats && stats.totals) || { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const hasData = totals.requests > 0 || totals.totalTokens > 0;

  emptyEl.style.display = hasData ? 'none' : 'block';
  bodyEl.style.display = hasData ? 'block' : 'none';
  if (!hasData) return;

  const setStat = (id, compact, full) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = compact;
      el.title = full;
    }
  };
  setStat('usage-total-requests', totals.requests.toLocaleString(), `${totals.requests.toLocaleString()} API calls`);
  setStat('usage-prompt-tokens', formatUsageCount(totals.promptTokens), `${totals.promptTokens.toLocaleString()} prompt (input) tokens`);
  setStat('usage-completion-tokens', formatUsageCount(totals.completionTokens), `${totals.completionTokens.toLocaleString()} completion (output) tokens`);
  setStat('usage-total-tokens', formatUsageCount(totals.totalTokens), `${totals.totalTokens.toLocaleString()} total tokens`);

  renderUsageChart(stats.byDay || {});
  renderUsageModelTable(stats);
  renderUsagePromptTable(stats);
  renderUsageMetaLine(stats);
}

function renderUsageChart(byDay) {
  const chartEl = document.getElementById('usage-chart');
  if (!chartEl) return;
  chartEl.innerHTML = '';

  const today = new Date();
  const dayKeys = [];
  for (let i = USAGE_CHART_DAYS - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    dayKeys.push(usageDayKey(d.getTime()));
  }

  let max = 0;
  for (const key of dayKeys) {
    max = Math.max(max, (byDay[key] && byDay[key].totalTokens) || 0);
  }

  for (const key of dayKeys) {
    const bucket = byDay[key] || {};
    const tokens = bucket.totalTokens || 0;
    const col = document.createElement('div');
    col.className = 'usage-chart-col' + (tokens ? '' : ' is-empty');
    const bar = document.createElement('div');
    bar.className = 'usage-chart-bar';
    // Tiny floors keep non-zero days visible next to a spike day and give
    // zero days a flat baseline stub.
    bar.style.height = (tokens > 0 && max > 0 ? Math.max(4, Math.round((tokens / max) * 100)) : 2) + '%';
    const label = new Date(key + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const calls = bucket.requests || 0;
    col.title = `${label}: ${tokens.toLocaleString()} tokens` + (calls ? ` · ${calls} call${calls === 1 ? '' : 's'}` : '');
    col.appendChild(bar);
    chartEl.appendChild(col);
  }
}

function makeUsageCell(content, title) {
  const td = document.createElement('td');
  if (content instanceof Node) {
    td.appendChild(content);
  } else {
    td.textContent = content;
  }
  if (title) td.title = title;
  return td;
}

function makeUsageShareCell(tokens, grandTotal) {
  const wrap = document.createDocumentFragment();
  const track = document.createElement('span');
  track.className = 'usage-share-track';
  const fill = document.createElement('span');
  fill.className = 'usage-share-fill';
  const pct = grandTotal > 0 ? Math.max(tokens > 0 ? 1 : 0, Math.round((tokens / grandTotal) * 100)) : 0;
  fill.style.width = pct + '%';
  track.appendChild(fill);
  wrap.appendChild(track);
  const label = document.createElement('small');
  label.style.color = 'var(--text-muted)';
  label.style.marginLeft = '6px';
  label.textContent = pct + '%';
  wrap.appendChild(label);
  return wrap;
}

function renderUsageModelTable(stats) {
  const tbody = document.getElementById('usage-model-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const grandTotal = stats.totals.totalTokens || 0;
  const rows = usageBucketEntries(stats.byModel).sort((a, b) => (b[1].totalTokens || 0) - (a[1].totalTokens || 0));

  for (const [, bucket] of rows) {
    const tr = document.createElement('tr');

    const nameDiv = document.createElement('div');
    nameDiv.style.marginBottom = '0';
    nameDiv.textContent = bucket.name || 'Unknown model';
    if (bucket.host) {
      const hostSpan = document.createElement('span');
      hostSpan.className = 'usage-model-host';
      hostSpan.textContent = bucket.host;
      nameDiv.appendChild(hostSpan);
    }
    tr.appendChild(makeUsageCell(nameDiv));

    tr.appendChild(makeUsageCell((bucket.requests || 0).toLocaleString()));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.promptTokens), `${(bucket.promptTokens || 0).toLocaleString()} prompt tokens`));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.completionTokens), `${(bucket.completionTokens || 0).toLocaleString()} completion tokens`));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.totalTokens), `${(bucket.totalTokens || 0).toLocaleString()} total tokens`));
    tr.appendChild(makeUsageCell(makeUsageShareCell(bucket.totalTokens || 0, grandTotal)));
    const lastUsed = formatUsageDate(bucket.lastUsed);
    tr.appendChild(makeUsageCell(lastUsed, bucket.lastUsed ? new Date(bucket.lastUsed).toLocaleString() : ''));

    tbody.appendChild(tr);
  }
}

function renderUsagePromptTable(stats) {
  const tbody = document.getElementById('usage-prompt-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const rows = usageBucketEntries(stats.byPrompt).sort((a, b) => (b[1].totalTokens || 0) - (a[1].totalTokens || 0));

  for (const [, bucket] of rows) {
    const tr = document.createElement('tr');

    const nameDiv = document.createElement('div');
    nameDiv.style.marginBottom = '0';
    nameDiv.textContent = bucket.name || 'Unknown prompt';
    tr.appendChild(makeUsageCell(nameDiv));

    tr.appendChild(makeUsageCell((bucket.requests || 0).toLocaleString()));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.promptTokens), `${(bucket.promptTokens || 0).toLocaleString()} prompt tokens`));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.completionTokens), `${(bucket.completionTokens || 0).toLocaleString()} completion tokens`));
    tr.appendChild(makeUsageCell(formatUsageCount(bucket.totalTokens), `${(bucket.totalTokens || 0).toLocaleString()} total tokens`));
    const lastUsed = formatUsageDate(bucket.lastUsed);
    tr.appendChild(makeUsageCell(lastUsed, bucket.lastUsed ? new Date(bucket.lastUsed).toLocaleString() : ''));

    tbody.appendChild(tr);
  }
}

function renderUsageMetaLine(stats) {
  const metaEl = document.getElementById('usage-meta-line');
  if (!metaEl) return;

  const parts = [];
  if (stats.updatedAt) {
    parts.push(`Last updated ${new Date(stats.updatedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`);
  }
  const kinds = stats.byKind || {};
  const verificationCalls = (kinds.verification && kinds.verification.requests) || 0;
  const testCalls = (kinds.test && kinds.test.requests) || 0;
  if (verificationCalls || testCalls) {
    parts.push(`includes ${verificationCalls} verification and ${testCalls} test calls`);
  }
  metaEl.textContent = parts.join(' · ') || 'Never updated';
}

function clearUsageData() {
  if (!confirm('Clear all recorded usage and token statistics? This cannot be undone.')) return;
  chrome.runtime.sendMessage({ type: 'clearAiUsageStats' }, () => {
    void chrome.runtime.lastError;
    loadUsageDashboard();
  });
}

async function editSelectedModel() {
  const selectedId = document.getElementById('model-select')?.value;
  if (!selectedId) {
    alert("No model selected to edit.");
    return;
  }
  try {
    const data = await getSecretStorage(['models']);
    const modelToEdit = (data.models || []).find(m => m.id === selectedId);
    if (modelToEdit) {
      showModelForm(true, modelToEdit);
    }
  } catch (err) {
    console.error("Error editing selected model:", err);
  }
}

async function deleteSelectedModel() {
  const modelIdToDelete = document.getElementById('model-select')?.value;
  if (!modelIdToDelete) {
    alert("No model selected to delete.");
    return;
  }

  if (!confirm('Are you sure you want to delete the selected model configuration?')) return;

  try {
    const data = await getSecretStorage(['models', 'defaultModelId', 'verificationModelId']);
    let models = data.models || [];
    let defaultModelId = data.defaultModelId;
    let verificationModelId = data.verificationModelId;

    models = models.filter(m => m.id !== modelIdToDelete);

    // If the deleted model was the default, pick a new default
    if (defaultModelId === modelIdToDelete) {
      defaultModelId = models.length > 0 ? models[0].id : null;
    }
    // Same for the Hallucination Guard's verifier: a dangling id makes
    // every guarded answer error ("Verification model not found") while
    // the guard settings still show a healthy-looking selection.
    if (verificationModelId === modelIdToDelete) {
      verificationModelId = models.length > 0 ? models[0].id : null;
    }

    await setSecretStorage({ models, defaultModelId, verificationModelId });
    updateStatus('Model deleted.', 'success');
    loadModels();
  } catch (err) {
    console.error("Error deleting model:", err);
    updateStatus(`Error deleting model: ${err.message}`, 'error');
  }
}

async function setDefaultModel(modelId) {
  try {
    await setSecretStorage({ defaultModelId: modelId });
    updateStatus('Default model updated.', 'success');
    loadModels();
  } catch (err) {
    console.error("Error setting default model:", err);
  }
}

// --- Drag and Drop Reordering Modal for Models ---
let reorderCurrentModels = [];
let dragModelSrcEl = null;

async function openReorderModelsModal() {
  const modal = document.getElementById('reorder-models-modal');
  if (!modal) return;
  try {
    const data = await getSecretStorage(['models']);
    reorderCurrentModels = [...(data.models || [])];
    if (reorderCurrentModels.length < 2) {
      updateStatus('You need at least 2 models to reorder fallback priority.');
      return;
    }
    renderReorderModels();
    modal.style.display = 'flex';
  } catch (err) {
    console.error("Error opening reorder modal:", err);
  }
}

function renderReorderModels() {
  const container = document.getElementById('reorder-models-container');
  if (!container) return;
  container.innerHTML = '';

  reorderCurrentModels.forEach((model, index) => {
    const item = document.createElement('div');
    item.className = 'reorder-item';
    item.draggable = true;
    item.dataset.id = model.id;
    item.style.display = 'flex';
    item.style.alignItems = 'center';
    item.style.justifyContent = 'space-between';

    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';

    const handle = document.createElement('div');
    handle.className = 'drag-handle';
    handle.innerHTML = '&#8942;&#8942;'; // :: icon

    const rankBadge = document.createElement('span');
    rankBadge.style.cssText = 'font-size: 11px; font-weight: bold; background: var(--border-color); color: var(--text-color); border-radius: 10px; padding: 2px 7px; margin-right: 8px;';
    rankBadge.textContent = `#${index + 1}`;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = model.name;

    left.appendChild(handle);
    left.appendChild(rankBadge);
    left.appendChild(nameSpan);

    item.appendChild(left);

    item.addEventListener('dragstart', handleModelDragStart);
    item.addEventListener('dragover', handleModelDragOver);
    item.addEventListener('dragenter', handleModelDragEnter);
    item.addEventListener('dragleave', handleModelDragLeave);
    item.addEventListener('drop', handleModelDrop);
    item.addEventListener('dragend', handleModelDragEnd);

    container.appendChild(item);
  });
}

function handleModelDragStart(e) {
  dragModelSrcEl = this;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', this.dataset.id);
  setTimeout(() => this.classList.add('dragging'), 0);
}

function handleModelDragOver(e) {
  if (e.preventDefault) e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  return false;
}

function handleModelDragEnter(e) {
  this.classList.add('over');
}

function handleModelDragLeave(e) {
  this.classList.remove('over');
}

function handleModelDrop(e) {
  if (e.stopPropagation) e.stopPropagation();

  if (dragModelSrcEl && dragModelSrcEl !== this) {
    const draggedId = dragModelSrcEl.dataset.id;
    const targetId = this.dataset.id;

    const draggedOrigIndex = reorderCurrentModels.findIndex(m => m.id === draggedId);
    const targetOrigIndex = reorderCurrentModels.findIndex(m => m.id === targetId);

    if (draggedOrigIndex !== -1 && targetOrigIndex !== -1) {
      const [removed] = reorderCurrentModels.splice(draggedOrigIndex, 1);
      const newTargetIndex = reorderCurrentModels.findIndex(m => m.id === targetId);
      if (draggedOrigIndex < targetOrigIndex) {
        reorderCurrentModels.splice(newTargetIndex + 1, 0, removed);
      } else {
        reorderCurrentModels.splice(newTargetIndex, 0, removed);
      }
      renderReorderModels();
    }
  }
  return false;
}

function handleModelDragEnd(e) {
  this.classList.remove('dragging');
  const items = document.querySelectorAll('#reorder-models-container .reorder-item');
  items.forEach(item => item.classList.remove('over'));
}

async function saveReorderedModels() {
  try {
    await setSecretStorage({ models: reorderCurrentModels });
    const modal = document.getElementById('reorder-models-modal');
    if (modal) modal.style.display = 'none';
    loadModels();
    updateStatus('Fallback order updated successfully.', 'success');
  } catch (err) {
    console.error("Error saving reordered models:", err);
  }
}

function loadPdfAuthorName() {
  chrome.storage.local.get(['pdf_author_name'], (result) => {
    if (result.pdf_author_name) {
      const input = document.getElementById('pdf-author-name');
      if (input) input.value = result.pdf_author_name;
    }
  });
}

function savePdfAuthorName(fromEl) {
  const input = document.getElementById('pdf-author-name');
  if (input) {
    const name = input.value.trim();
    chrome.storage.local.set({ pdf_author_name: name }, () => {
      showSaved(fromEl || input);
    });
  }
}

function applyThemeToDocument(theme) {
  try {
    localStorage.setItem('uiTheme', theme);
  } catch (e) {}
  if (theme === 'auto') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

// Theme bootstrap mirrors live in this origin's shared localStorage,
// which chrome.storage.clear() cannot reach. Leftovers make the next
// viewer open paint a stale theme before its async correction lands,
// and per-document mirrors would otherwise outlive the settings they
// cache (backups never include pdf_dark_mode_* keys). includeGlobal
// wipes the uiTheme mirror too — safe wherever callers immediately
// re-derive the theme from sync storage or reload.
function wipeThemeMirrors({ includeGlobal }) {
  try {
    const doomed = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('pdf_dark_mode_') || (includeGlobal && k === 'uiTheme')) doomed.push(k);
    }
    doomed.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}

function loadThemeSetting() {
  chrome.storage.sync.get({ uiTheme: 'dark' }, (data) => {
    const theme = data.uiTheme || 'dark';
    const select = document.getElementById('ui-theme-select');
    if (select) select.value = theme;
    applyThemeToDocument(theme);
  });
}

function saveThemeSetting() {
  const select = document.getElementById('ui-theme-select');
  if (!select) return;
  const theme = select.value;
  applyThemeToDocument(theme);
  chrome.storage.sync.set({ uiTheme: theme }, () => {
    updateStatus('Theme preference saved.', 'success');
  });
}

// Stored in sync (unlike the author name) so it roams with the account and
// is picked up automatically by the all-settings export, which copies every
// sync key. Undefined means "enabled": the interception predates this toggle.
function loadPdfViewerToggle() {
  chrome.storage.sync.get(['pdfViewerEnabled'], (data) => {
    const checkbox = document.getElementById('pdf-viewer-enabled-checkbox');
    if (checkbox) checkbox.checked = data.pdfViewerEnabled !== false;
  });
}

function savePdfViewerToggle() {
  const checkbox = document.getElementById('pdf-viewer-enabled-checkbox');
  if (!checkbox) return;
  chrome.storage.sync.set({ pdfViewerEnabled: checkbox.checked }, () => {
    showSaved(checkbox);
  });
}

function loadSelectionToolbarSettings() {
  chrome.storage.sync.get({ askAiButtonIcon: 'text' }, (data) => {
    const val = data.askAiButtonIcon || 'text';
    const select = document.getElementById('ask-ai-button-style');
    const customContainer = document.getElementById('ask-ai-custom-icon-container');
    const customInput = document.getElementById('ask-ai-custom-icon');
    if (!select) return;

    if (val === 'text' || val === 'sparkles') {
      select.value = val;
      if (customContainer) customContainer.style.display = 'none';
    } else if (val === '🤖') {
      select.value = 'emoji_robot';
      if (customContainer) customContainer.style.display = 'none';
    } else if (val === '✨') {
      select.value = 'emoji_sparkles';
      if (customContainer) customContainer.style.display = 'none';
    } else {
      select.value = 'custom';
      if (customContainer) {
        customContainer.style.display = 'block';
        if (customInput) customInput.value = val;
      }
    }
  });
}

function saveAskAiButtonStyle() {
  const select = document.getElementById('ask-ai-button-style');
  const customInput = document.getElementById('ask-ai-custom-icon');
  if (!select) return;
  let val = select.value;
  if (val === 'emoji_robot') val = '🤖';
  else if (val === 'emoji_sparkles') val = '✨';
  else if (val === 'custom') val = (customInput?.value || '').trim() || 'sparkles';
  chrome.storage.sync.set({ askAiButtonIcon: val }, () => {
    showSaved(select);
  });
}

function saveDefaultPromptId(promptId) {
  chrome.storage.sync.set({ defaultPromptId: promptId }, () => {
    showSaved('default-prompt-select');
  });
}

// One chip label per line in the textarea; blank lines drop out. Kept as a
// plain string array in sync storage — the popup reads it on every chip
// refresh (Issue #35).
function parseFollowupChipsTextarea(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0 && line.length <= 80);
}

function saveFollowupSettings(fromEl) {
  const customMessage = document.getElementById('followup-custom-message').value;
  const showUserQuestions = document.getElementById('show-user-questions-checkbox').checked;
  const followupChips = parseFollowupChipsTextarea(document.getElementById('static-followup-chips').value);
  const enableFollowupSuggestions = document.getElementById('ai-followup-suggestions-checkbox').checked;
  chrome.storage.sync.set({
    followupCustomMessage: customMessage,
    showUserQuestions: showUserQuestions,
    followupChips: followupChips,
    enableFollowupSuggestions: enableFollowupSuggestions
  }, () => {
    showSaved(fromEl || 'followup-custom-message');
  });
}

function loadFollowupSettings() {
  // Must stay in sync with DEFAULT_FOLLOWUP_CHIPS in content.js: options
  // pre-fills them so what the user sees is what a fresh install gets.
  chrome.storage.sync.get({
    followupCustomMessage: '',
    showUserQuestions: false,
    followupChips: ['💡 Simpler', '📝 2 Examples', '🏛️ Etymology'],
    enableFollowupSuggestions: true
  }, (data) => {
    if (data.followupCustomMessage !== undefined) {
      document.getElementById('followup-custom-message').value = data.followupCustomMessage;
    }
    if (data.showUserQuestions !== undefined) {
      document.getElementById('show-user-questions-checkbox').checked = data.showUserQuestions;
    }
    if (Array.isArray(data.followupChips)) {
      document.getElementById('static-followup-chips').value = data.followupChips.join('\n');
    }
    if (data.enableFollowupSuggestions !== undefined) {
      document.getElementById('ai-followup-suggestions-checkbox').checked = data.enableFollowupSuggestions;
    }
  });
}

// Absent flag means enabled: implicit context is the default behavior, so
// the checkbox only turns off when the user explicitly saved "false".
function loadImplicitContextSetting() {
  chrome.storage.sync.get({ 'enableImplicitContext': true }, (data) => {
    const toggle = document.getElementById('enable-implicit-context');
    if (toggle) toggle.checked = data.enableImplicitContext !== false;
  });
}

// Off unless the user turns it on: the word cursor takes the arrow keys and
// Enter from the page while the browser is in full screen.
function loadWordCursorSetting() {
  chrome.storage.sync.get({ wordCursorInFullscreen: false }, (data) => {
    const toggle = document.getElementById('word-cursor-fullscreen');
    if (toggle) toggle.checked = data.wordCursorInFullscreen === true;
  });
}

// Off unless the user turns it on: marks change how every page looks.
function loadMarkSavedWordsSetting() {
  chrome.storage.sync.get({ markSavedWordsOnPages: false }, (data) => {
    const toggle = document.getElementById('mark-saved-words');
    if (toggle) toggle.checked = data.markSavedWordsOnPages === true;
  });
}

async function loadSearchApiSettings() {
  try {
    const data = await getSecretStorage(['tavilyApiKey']);
    const input = document.getElementById('tavily-api-key');
    if (input && data.tavilyApiKey !== undefined) {
      input.value = data.tavilyApiKey;
    }
  } catch (err) {
    console.error("Error loading search API settings:", err);
  }
}

async function saveSearchApiSettings(fromEl) {
  const apiKey = (document.getElementById('tavily-api-key')?.value || '').trim();
  try {
    await setSecretStorage({ tavilyApiKey: apiKey });
    showSaved(fromEl || 'tavily-api-key');
  } catch (err) {
    console.error("Error saving search API settings:", err);
  }
}

function loadDefaultPromptSelect() {
  chrome.storage.sync.get(['customPrompts', 'defaultPromptId'], (data) => {
    const prompts = data.customPrompts || [];
    const defaultPromptId = data.defaultPromptId;
    const select = document.getElementById('default-prompt-select');

    select.innerHTML = '';

    if (prompts.length === 0) {
      const option = document.createElement('option');
      option.value = "";
      option.textContent = "-- No custom prompts created --";
      option.disabled = true;
      option.selected = true;
      select.appendChild(option);
      return;
    }

    let isAnySelected = false;

    // The built-in system default is always a valid choice; 'system' is
    // also what deletePrompt stores when the default prompt is removed.
    const systemOption = document.createElement('option');
    systemOption.value = 'system';
    systemOption.textContent = 'System Default';
    if (defaultPromptId === 'system') {
      systemOption.selected = true;
      isAnySelected = true;
    }
    select.appendChild(systemOption);

    prompts.forEach(prompt => {
      const option = document.createElement('option');
      option.value = prompt.id;
      option.textContent = prompt.name;
      if (prompt.id === defaultPromptId) {
        option.selected = true;
        isAnySelected = true;
      }
      select.appendChild(option);
    });

    if (!isAnySelected && prompts.length > 0) {
      select.value = prompts[0].id;
    }
  });
}


// --- Autosave ---
// Settings save as they change; there are no per-section Save buttons
// (forms that create or edit a model or prompt keep their explicit Save).
// A brief "Saved ✓" appears in the title of the section that changed, so
// the save is visible wherever it happened — the page-wide #status line sits
// at the bottom of one tab. Sections without their own title use the tab's.
const savedBadgeTimers = new WeakMap();
function showSaved(from) {
  const el = typeof from === 'string' ? document.getElementById(from) : from;
  if (!el || typeof el.closest !== 'function') return;
  const section = el.closest('.settings-section');
  const tab = el.closest('.tab-content');
  const heading = (section && section.querySelector('.section-title')) || (tab && tab.querySelector('h2'));
  if (!heading) return;
  let badge = heading.querySelector('.saved-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'saved-badge';
    badge.setAttribute('role', 'status');
    heading.appendChild(badge);
  }
  badge.textContent = 'Saved ✓';
  badge.classList.add('show');
  clearTimeout(savedBadgeTimers.get(badge));
  savedBadgeTimers.set(badge, setTimeout(() => badge.classList.remove('show'), 1800));
}

// Wires fields to a section's save function, called with the field that
// changed. Pickers, checkboxes and sliders save on change. Text fields save
// after a pause in typing, or right away when the field is left with an
// edit still pending, so a half-typed key is not written letter by letter.
function autosaveOn(ids, save, typingDelay = 700) {
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const typed = el.tagName === 'TEXTAREA' ||
      (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(el.type));
    if (!typed) {
      el.addEventListener('change', () => save(el));
      return;
    }
    let timer = null;
    const saveNow = () => {
      clearTimeout(timer);
      timer = null;
      save(el);
    };
    el.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(saveNow, typingDelay);
    });
    el.addEventListener('change', () => { if (timer) saveNow(); });
  });
}

function updateStatus(message, type = 'info') {
  const statusEl = document.getElementById('status');
  statusEl.textContent = message;
  statusEl.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');
  setTimeout(() => {
    statusEl.textContent = '';
  }, 3000);
}

// ---
// --- NEW: GLOBAL SETTINGS IMPORT/EXPORT
// ---

async function exportAllSettings() {
  try {
    // 1. Get all data from sync storage (models, prompts, settings)
    const syncData = await new Promise(resolve => chrome.storage.sync.get(null, resolve));

    // Exclude Anki settings from this export
    delete syncData.ankiSettings;

    // Pull secret keys from active secret storage area (sync or local)
    const secretKeys = ['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'];
    const secretData = await getSecretStorage(secretKeys);
    secretKeys.forEach(k => {
      if (secretData[k] !== undefined) {
        syncData[k] = secretData[k];
      }
    });
    if (secretData.secretsLocalOnly !== undefined) {
      syncData.secretsLocalOnly = secretData.secretsLocalOnly;
    }

    // syncData includes live secrets (each model's apiKey, tavilyApiKey,
    // sttApiKey/sttCustomHeaders) so the file is self-contained for restore.
    // Make the plaintext-secrets consequence explicit before writing the file.
    if (!confirm("The export file will contain your API keys in plain text (model keys, web-search key, and speech-to-text key).\n\nStore it securely and do not share it. Continue with the export?")) {
      updateGlobalIOStatus('Export cancelled.', 'info');
      return;
    }

    // 2. Create the settings object
    const allSettings = {
      syncData: syncData,
      exportFormatVersion: "1.0",
      exportedAt: new Date().toISOString()
    };

    // 3. Create and download the JSON file
    const jsonString = JSON.stringify(allSettings, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const date = new Date().toISOString().slice(0, 10);
    link.download = `ai_infopedia_models_prompts_${date}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    updateGlobalIOStatus('All settings exported successfully!', 'success');
  } catch (error) {
    console.error("Error exporting models & prompts:", error);
    updateGlobalIOStatus(`Error exporting settings: ${error.message}`, 'error');
  }
}

function importAllSettings(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const settings = JSON.parse(e.target.result);

      // Basic validation
      if (!settings.syncData) {
        throw new Error("Invalid settings file. Missing required 'syncData'.");
      }

      // Confirmation from the user
      if (!confirm("Are you sure you want to import settings? This will overwrite all current models and prompts.")) {
        updateGlobalIOStatus('Import cancelled.', 'info');
        return;
      }

      // Get Anki settings to preserve them
      const ankiSettings = await new Promise(resolve => chrome.storage.sync.get('ankiSettings', resolve));

      // storage.set callbacks fire even on failure (quota etc.) unless
      // runtime.lastError is inspected — wrap so failures actually reject.
      const storageSet = (area, items) => new Promise((resolve, reject) => {
        chrome.storage[area].set(items, () => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve();
        });
      });

      // Snapshot everything before the destructive clear so a failed import
      // (e.g. sync's per-item quota rejecting the new data) can be rolled back.
      const syncSnapshot = await new Promise(resolve => chrome.storage.sync.get(null, resolve));
      const localSnapshot = await new Promise(resolve => chrome.storage.local.get(['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'], resolve));

      try {
        // Clear existing sync storage before importing
        await new Promise((resolve, reject) => {
          chrome.storage.sync.clear(() => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve();
          });
        });

        const incomingSync = { ...settings.syncData };
        const secretKeys = ['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'];
        // This device's own storage mode wins. An export created in the other
        // mode must not silently flip where this device keeps its keys — mode
        // changes belong to the guarded toggle only (Issue #32).
        const isLocalOnly = Boolean(syncSnapshot.secretsLocalOnly);

        if (isLocalOnly) {
          const localSecrets = {};
          secretKeys.forEach(k => {
            if (incomingSync[k] !== undefined) {
              localSecrets[k] = incomingSync[k];
              delete incomingSync[k];
            }
          });
          incomingSync.secretsLocalOnly = true;
          await storageSet('sync', incomingSync);
          if (Object.keys(localSecrets).length > 0) {
            await storageSet('local', localSecrets);
          }
        } else {
          // Never carry a foreign local-only flag into sync — it would flip
          // this device's mode without the guarded confirmation.
          incomingSync.secretsLocalOnly = false;
          await storageSet('sync', incomingSync);
          await new Promise(resolve => chrome.storage.local.remove(secretKeys, resolve));
        }

        // Backups never carry per-document theme keys, so any mirrors on
        // disk now describe settings that no longer exist; the global
        // mirror is re-derived from the imported uiTheme on reload.
        wipeThemeMirrors({ includeGlobal: true });
      } catch (writeErr) {
        // Storage was already cleared (or the import was rejected) — put the
        // previous contents back before reporting the failure.
        try {
          await storageSet('sync', syncSnapshot);
          if (Object.keys(localSnapshot).length > 0) {
            await storageSet('local', localSnapshot);
          }
        } catch (restoreErr) {
          console.error("Failed to restore previous settings after failed import:", restoreErr);
        }
        throw writeErr;
      }

      // Restore Anki settings
      if (ankiSettings.ankiSettings) {
        await storageSet('sync', ankiSettings);
      }

      updateGlobalIOStatus('Settings imported successfully! Reloading...', 'success');

      // The import cleared and replaced storage wholesale, so reload the page
      setTimeout(() => location.reload(), 1000);

    } catch (error) {
      console.error("Error importing settings:", error);
      updateGlobalIOStatus(`Error importing settings: ${error.message}`, 'error');
    } finally {
      // Reset file input so the same file can be imported again
      event.target.value = null;
    }
  };

  reader.onerror = () => {
    updateGlobalIOStatus("Error reading file.", "error");
  };

  reader.readAsText(file);
}

let globalIOStatusTimeout = null;

function updateGlobalIOStatus(message, type = 'info') {
  const statusEl = document.getElementById('global-io-status');
  if (!statusEl) return;

  statusEl.textContent = message;
  statusEl.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');

  // Clear message after 5 seconds; cancel any pending clear so an older
  // timer can't wipe out a newer message early.
  if (globalIOStatusTimeout) clearTimeout(globalIOStatusTimeout);
  globalIOStatusTimeout = setTimeout(() => {
    statusEl.textContent = '';
    globalIOStatusTimeout = null;
  }, 5000);
}

// --- NEW: Helper to build a sorted tree array ---
// Works on shallow copies: the reorder modal's currentLists ARE the
// objects later written back to storage, and mutating them here would
// persist children arrays — duplicating every sub-list inside its parent
// on top of its top-level entry.
function getSortedTreeLists(lists) {
  const listMap = {};
  lists.forEach(l => {
    listMap[l.id] = { ...l, children: [] };
  });

  const roots = [];
  lists.forEach(l => {
    const node = listMap[l.id];
    if (l.parentId && listMap[l.parentId] && l.parentId !== l.id) {
      listMap[l.parentId].children.push(node);
    } else {
      roots.push(node);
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

// --- NEW: Custom Dropdown Component ---
function createCustomDropdown(lists, currentValue, onChange, options = {}) {
  const container = document.createElement('div');
  container.className = 'custom-select-container';

  const selectBtn = document.createElement('div');
  selectBtn.className = 'custom-select';
  selectBtn.tabIndex = 0;
  
  const valueDisplay = document.createElement('span');
  valueDisplay.className = 'custom-select-value';
  valueDisplay.textContent = 'Select a list...';

  const arrow = document.createElement('span');
  arrow.textContent = '▼';
  
  selectBtn.append(valueDisplay, arrow);
  
  const optionsContainer = document.createElement('div');
  optionsContainer.className = 'custom-options';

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
      if (item.id === selectedId) {
        optEl.classList.add('selected');
        valueDisplay.textContent = item.name;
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
        toggle.textContent = expandedState[item.id] ? '▼' : '▶';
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
      textNode.textContent = item.name;
      optEl.appendChild(textNode);

      optEl.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedId = item.id;
        valueDisplay.textContent = item.name;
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
  
  if (!selectedId && allItems.length > 0) {
    selectedId = allItems[0].id;
    valueDisplay.textContent = allItems[0].name;
  }

  renderOptions();

  selectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    optionsContainer.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    if (!container.contains(e.target)) {
      optionsContainer.classList.remove('show');
    }
  });

  Object.defineProperty(container, 'value', {
    get: function() { return selectedId; },
    set: function(val) { selectedId = val; renderOptions(); }
  });
  
  container.getText = function() {
    return valueDisplay.textContent;
  };

  return container;
}

// ---
// --- LIST MANAGEMENT FUNCTIONS
// ---

// --- History skeleton ---
// Fills the history area with pulsing placeholder bars while loadLists()
// round-trips chrome.storage. renderFilteredHistory() clears it by rewriting
// the list contents (empty state or items), so no separate teardown is needed.
function showHistorySkeleton() {
  const historyList = document.getElementById('history-list');
  if (!historyList) return;
  const noHistoryMessage = document.getElementById('no-history-message');
  if (noHistoryMessage) noHistoryMessage.style.display = 'none';
  historyList.style.display = 'block';
  historyList.innerHTML = `
    <div class="history-skeleton" aria-hidden="true">
      <div class="history-skeleton-bar"></div>
      <div class="history-skeleton-bar"></div>
      <div class="history-skeleton-bar"></div>
    </div>`;
}

function loadLists() {
  showHistorySkeleton();
  chrome.storage.local.get({ wordLists: [] }, (data) => {
    let lists = data.wordLists;
    const container = document.getElementById('list-select-container');
    const oldListSelect = document.getElementById('list-select');
    const currentVal = oldListSelect ? oldListSelect.value : '__all_lists__';
    
    container.innerHTML = '';
    const listSelect = createCustomDropdown(lists, currentVal, (val) => {
      if (val === "__create_new__") {
        addList();
      } else {
        applyFilters();
      }
    }, { showAllLists: true, showCreateNew: true });
    
    listSelect.id = 'list-select';
    container.appendChild(listSelect);

    // Load history for the currently selected list with filters
    applyFilters();
  });
}

function addList() {
  const listName = prompt("Enter the name for the new list:");
  if (listName && listName.trim()) {
    chrome.storage.local.get({ wordLists: [] }, (data) => {
      const lists = data.wordLists;
      // Duplicate names break the name->id mapping used by CSV import;
      // the background's createList handler enforces the same rule.
      if (lists.some(l => l.name === listName.trim())) {
        updateStatus('A list with this name already exists.', 'error');
        return;
      }
      const newList = { id: `list_${new Date().getTime()}`, name: listName.trim() };
      lists.push(newList);
      chrome.storage.local.set({ wordLists: lists }, () => {
        updateStatus('List created!', 'success');
        loadLists();
      });
    });
  }
}

function addSubList() {
  const listSelect = document.getElementById('list-select');
  const parentId = listSelect.value;
  if (!parentId || parentId === "__all_lists__" || parentId === "__create_new__") {
    alert("Please select a valid parent list first.");
    return;
  }
  const listName = prompt("Enter the name for the new sub-list:");
  if (listName && listName.trim()) {
    chrome.storage.local.get({ wordLists: [] }, (data) => {
      const lists = data.wordLists;
      // Same uniqueness rule as addList — names are the import mapping key.
      if (lists.some(l => l.name === listName.trim())) {
        updateStatus('A list with this name already exists.', 'error');
        return;
      }
      const newList = { id: `list_${new Date().getTime()}`, name: listName.trim(), parentId: parentId };
      lists.push(newList);
      chrome.storage.local.set({ wordLists: lists }, () => {
        updateStatus('Sub-list created!', 'success');
        loadLists();
      });
    });
  }
}

function renameList() {
  const listSelect = document.getElementById('list-select');
  const listId = listSelect.value;
  if (!listId || listId === "__all_lists__" || listId === "__create_new__") return;

  const currentName = listSelect.getText();
  const newName = prompt("Enter the new name for the list:", currentName);

  if (newName && newName.trim() && newName.trim() !== currentName) {
    chrome.storage.local.get({ wordLists: [] }, (data) => {
      // Exclude the list being renamed from the duplicate check.
      if (data.wordLists.some(l => l.name === newName.trim() && l.id !== listId)) {
        updateStatus('A list with this name already exists.', 'error');
        return;
      }
      const lists = data.wordLists.map(list =>
        list.id === listId ? { ...list, name: newName.trim() } : list
      );
      chrome.storage.local.set({ wordLists: lists }, () => {
        updateStatus('List renamed!', 'success');
        loadLists();
      });
    });
  }
}

function deleteList() {
  const listSelect = document.getElementById('list-select');
  const listId = listSelect.value;
  if (!listId || listId === "__all_lists__" || listId === "__create_new__") {
    alert("No list selected.");
    return;
  }

  // Check actual wordLists array length, not options count (which includes "+ Create New List...")
  chrome.storage.local.get({ wordLists: [], history: [], lastUsedListId: null }, (data) => {
    if (data.wordLists.length <= 1) {
      alert("You cannot delete the last remaining list.");
      return;
    }

    const targetList = data.wordLists.find(l => l.id === listId);
    if (!targetList) return;

    const input = prompt(`To confirm deletion of "${targetList.name}" and its sub-lists, please type its name exactly:`);
    if (input !== targetList.name) {
      alert("Name did not match. Deletion cancelled.");
      return;
    }

    const listsToDelete = new Set([listId]);
    let added = true;
    while (added) {
      added = false;
      for (const list of data.wordLists) {
        if (list.parentId && listsToDelete.has(list.parentId) && !listsToDelete.has(list.id)) {
          listsToDelete.add(list.id);
          added = true;
        }
      }
    }

    const lists = data.wordLists.filter(list => !listsToDelete.has(list.id));
    // History items keep their data but become Unlisted instead of
    // holding ids no list will ever match again — dangling ids vanish
    // from every real list view and per-list export.
    const history = data.history.map(item =>
      listsToDelete.has(item.listId) ? { ...item, listId: null } : item
    );
    // Same for the popup's preselection: a stale lastUsedListId makes the
    // dropdown show "Select a list..." while still returning the dead id,
    // so Save files new words under an unmatchable list. Fall back to the
    // first surviving list (there is always one — the last list is
    // protected above).
    const updates = { wordLists: lists, history };
    if (data.lastUsedListId && listsToDelete.has(data.lastUsedListId)) {
      updates.lastUsedListId = lists[0].id;
    }
    chrome.storage.local.set(updates, () => {
      updateStatus('List and sub-lists deleted.', 'success');
      loadLists();
    });
  });
}

// --- NEW: Drag and Drop Reordering Modal ---
let reorderCurrentLists = [];

function openReorderModal() {
  const modal = document.getElementById('reorder-modal');
  chrome.storage.local.get({ wordLists: [] }, (data) => {
    reorderCurrentLists = data.wordLists;
    renderReorderLists();
    modal.style.display = 'flex';
  });
}

function renderReorderLists() {
  const container = document.getElementById('reorder-list-container');
  container.innerHTML = '';
  
  const sortedList = getSortedTreeLists(reorderCurrentLists);
  
  sortedList.forEach((list) => {
    const item = document.createElement('div');
    item.className = 'reorder-item';
    item.draggable = true;
    item.dataset.id = list.id;
    
    const indent = list.depth > 0 ? '&nbsp;&nbsp;'.repeat(list.depth * 2) + '↳ ' : '';
    
    const handle = document.createElement('div');
    handle.className = 'drag-handle';
    handle.innerHTML = '&#8942;&#8942;'; // :: icon
    
    const nameSpan = document.createElement('span');
    nameSpan.innerHTML = indent;
    nameSpan.appendChild(document.createTextNode(list.name));
    
    item.appendChild(handle);
    item.appendChild(nameSpan);
    
    item.addEventListener('dragstart', handleDragStart);
    item.addEventListener('dragover', handleDragOver);
    item.addEventListener('dragenter', handleDragEnter);
    item.addEventListener('dragleave', handleDragLeave);
    item.addEventListener('drop', handleDrop);
    item.addEventListener('dragend', handleDragEnd);
    
    container.appendChild(item);
  });
}

let dragSrcEl = null;

function handleDragStart(e) {
  dragSrcEl = this;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', this.dataset.id);
  setTimeout(() => this.classList.add('dragging'), 0);
}

function handleDragOver(e) {
  if (e.preventDefault) {
    e.preventDefault();
  }
  e.dataTransfer.dropEffect = 'move';
  return false;
}

function handleDragEnter(e) {
  this.classList.add('over');
}

function handleDragLeave(e) {
  this.classList.remove('over');
}

function handleDrop(e) {
  if (e.stopPropagation) e.stopPropagation();

  if (dragSrcEl !== this) {
    const draggedId = dragSrcEl.dataset.id;
    const targetId = this.dataset.id;
    
    const draggedOrigIndex = reorderCurrentLists.findIndex(l => l.id === draggedId);
    const targetOrigIndex = reorderCurrentLists.findIndex(l => l.id === targetId);
    
    const [removed] = reorderCurrentLists.splice(draggedOrigIndex, 1);
    const newTargetIndex = reorderCurrentLists.findIndex(l => l.id === targetId);
    
    if (draggedOrigIndex < targetOrigIndex) {
      reorderCurrentLists.splice(newTargetIndex + 1, 0, removed);
    } else {
      reorderCurrentLists.splice(newTargetIndex, 0, removed);
    }
    
    renderReorderLists();
  }
  return false;
}

function handleDragEnd(e) {
  this.classList.remove('dragging');
  const items = document.querySelectorAll('.reorder-item');
  items.forEach(item => item.classList.remove('over'));
}

document.getElementById('reorder-cancel-btn')?.addEventListener('click', () => {
  document.getElementById('reorder-modal').style.display = 'none';
});

document.getElementById('reorder-save-btn')?.addEventListener('click', () => {
  chrome.storage.local.set({ wordLists: reorderCurrentLists }, () => {
    document.getElementById('reorder-modal').style.display = 'none';
    loadLists();
    updateStatus('Lists reordered successfully', 'success');
  });
});



// Rebuild the raw stored text from a rendered definition div. Text nodes
// carry already-decoded characters, so & < > and U+00A0 survive the edit
// round-trip; only the display transforms (<br>, <strong>) are reversed.
// Reading innerHTML instead would feed the edit box serialized entities
// (&amp;, &lt;, &nbsp;), and saving those would escape the stored item one
// layer deeper per edit cycle.
function definitionToEditString(node) {
  let out = '';
  node.childNodes.forEach(child => {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.nodeValue;
    } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'BR') {
      out += '\n';
    } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'STRONG') {
      out += '**' + definitionToEditString(child) + '**';
    } else {
      out += definitionToEditString(child);
    }
  });
  return out;
}

// --- handleEditClick ---
function handleEditClick(event) {
  const btn = event.currentTarget;
  const itemElement = btn.closest('.history-item');
  // Absent for unlisted items; legacy junk ("null") maps back to null.
  const currentListId = normalizeListId(itemElement.dataset.listId);

  if (itemElement.classList.contains('history-item-editing')) {
    return;
  }
  itemElement.classList.add('history-item-editing');

  const wordDiv = itemElement.querySelector('.history-word');
  const definitionDiv = itemElement.querySelector('.history-definition');

  const currentWord = wordDiv.textContent;
  const currentDefinitionText = definitionToEditString(definitionDiv);

  itemElement.querySelector('.display-view').style.display = 'none';
  itemElement.querySelector('.anki-item-btn').style.display = 'none';
  itemElement.querySelector('.star-item-btn').style.display = 'none'; // Hide star button during edit
  itemElement.querySelector('.edit-item-btn').style.display = 'none';
  itemElement.querySelector('.delete-item-btn').style.display = 'none';
  const explainBtnInEdit = itemElement.querySelector('.explain-clip-btn');
  if (explainBtnInEdit) explainBtnInEdit.style.display = 'none';

  const editWordInput = document.createElement('input');
  editWordInput.type = 'text';
  editWordInput.className = 'edit-word-input';
  editWordInput.value = currentWord;

  // --- NEW: Create and populate list selector ---
  const listSelector = document.createElement('select');
  listSelector.className = 'edit-list-selector';

  // This container will hold the inputs and selector
  const editControlsContainer = document.createElement('div');
  editControlsContainer.className = 'edit-controls'; // For potential future styling

  chrome.storage.local.get({ wordLists: [] }, (data) => {
    // --- NEW: Sentinel option representing "no list" (null listId) ---
    // Without this, editing an unlisted item silently snaps it to the first
    // real list on save because <select> has no matching option.
    // Remove old manual select creation and use createCustomDropdown
    let listSelector;
    
    function recreateDropdown(listsToUse, currentVal) {
      if (listSelector && listSelector.parentNode) {
        listSelector.parentNode.removeChild(listSelector);
      }
      listSelector = createCustomDropdown(listsToUse, currentVal, (val) => {
        if (val === "__create_new__") {
          const newListName = prompt("Enter the name for the new list:");
          if (newListName && newListName.trim()) {
            chrome.storage.local.get({ wordLists: [] }, (data2) => {
              const updatedLists = data2.wordLists;
              const newList = { id: `list_${new Date().getTime()}`, name: newListName.trim() };
              updatedLists.push(newList);
              chrome.storage.local.set({ wordLists: updatedLists }, () => {
                updateStatus('List created!', 'success');
                recreateDropdown(updatedLists, newList.id);
              });
            });
          } else {
            // Revert value
            listSelector.value = currentListId || '__unlisted__';
          }
        }
      }, { showUnlisted: true, showCreateNew: true });
      listSelector.classList.add('edit-list-selector');
      editControlsContainer.appendChild(listSelector);
    }
    
    recreateDropdown(data.wordLists, currentListId || '__unlisted__');
  });

  const editDefinitionTextarea = document.createElement('textarea');
  editDefinitionTextarea.className = 'edit-definition-textarea';
  editDefinitionTextarea.value = currentDefinitionText;

  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'edit-actions';

  const saveBtn = document.createElement('button');
  saveBtn.textContent = 'Save';
  saveBtn.className = 'save-edit-btn';
  saveBtn.addEventListener('click', handleSaveClick);

  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.className = 'cancel-edit-btn';
  cancelBtn.addEventListener('click', handleCancelClick);

  actionsDiv.append(saveBtn, cancelBtn);

  // Add the controls to the item element
  editControlsContainer.prepend(editWordInput); // Word input at the top
  itemElement.append(editControlsContainer, editDefinitionTextarea, actionsDiv);
}

// --- handleSaveClick ---
function handleSaveClick(event) {
  const btn = event.currentTarget;
  const itemElement = btn.closest('.history-item');
  const itemKey = itemElement.dataset.timestamp;

  const newWord = itemElement.querySelector('.edit-word-input').value;
  const newListId = itemElement.querySelector('.edit-list-selector').value;
  const newDefinition = itemElement.querySelector('.edit-definition-textarea').value;

  updateHistoryItem(itemKey, newWord, newDefinition, newListId);
}

// --- handleCancelClick ---
function handleCancelClick(event) {
  // Simply reload the current list's history to discard changes
  applyFilters();
}

// --- updateHistoryItem ---
function updateHistoryItem(itemKey, newWord, newDefinition, newListId) {
  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];
    // Persist legacy id/listId migration through this write (see applyFilters).
    ensureHistoryIds(history);
    normalizeHistoryListIds(history);

    const newHistory = history.map(item => {
      if (histId(item) === itemKey) {
        const updated = {
          ...item,
          word: newWord,
          definition: newDefinition,
          listId: normalizeListId(newListId) // "__unlisted__" (and any junk) -> null
        };
        if (newDefinition && newDefinition.trim()) {
          delete updated.context;
        }
        return updated;
      }
      return item;
    });

    chrome.storage.local.set({ history: newHistory }, () => {
      applyFilters();
    });
  });
}


// --- handleDeleteClick ---
function handleDeleteClick(event) {
  const btn = event.currentTarget;
  const itemKey = btn.dataset.timestamp;

  if (itemKey) {
    deleteHistoryItem(itemKey);
  }
}

// --- deleteHistoryItem ---
function deleteHistoryItem(itemKey, onDone) {
  // Rebuilding the list replaces its contents and would otherwise reset this
  // scrollable element to the top.
  const historyList = document.getElementById('history-list');
  const scrollTop = historyList.scrollTop;

  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];
    // Persist legacy id/listId migration through this write (applyFilters
    // deliberately doesn't persist its snapshot — see the race note there).
    ensureHistoryIds(history);
    normalizeHistoryListIds(history);
    const newHistory = history.filter(item => histId(item) !== itemKey);
    chrome.storage.local.set({ history: newHistory }, () => {
      applyFilters(scrollTop);
      if (onDone) onDone();
    });
  });
}


// --- clearHistory ---
function clearAllHistory() {
  if (confirm("Are you sure you want to clear all history? This cannot be undone.")) {
    chrome.storage.local.set({ history: [] }, () => {
      loadLists();
      console.log("History cleared.");
    });
  }
}

// --- NEW: Function to clear history for a specific list ---
// (Retired along with its hidden #clear-list-history button; list-scoped
// clearing now happens implicitly when a list is deleted, which unlists
// rather than destroys items.)

// --- escapeHTML ---
function escapeHTML(str) {
  return String(str || '').replace(/[&<>"']/g, function (m) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    }[m];
  });
}

// --- History item identity ---
// Timestamps are millisecond ISO strings and collide under bulk saves; every
// item carries a unique id used for identity (edit/delete/favorite/bulk/merge).
// The timestamp is kept for display, sorting, and CSV round-trips, and serves
// as a legacy fallback for items created before ids existed.
function generateHistoryId() {
  return 'h_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

function histId(item) {
  return item.id || item.timestamp;
}

// Canonical form of a listId. dataset values are strings, so a null
// ("unlisted") listId rendered into data-list-id reads back as the truthy
// string "null" (likewise "undefined"); older builds persisted that
// coercion on edit. Real ids are `list_<timestamp>...` strings, so those
// junk values unambiguously mean "no list".
function normalizeListId(listId) {
  if (!listId || listId === '__unlisted__' || listId === 'null' || listId === 'undefined') {
    return null;
  }
  return listId;
}

// Assign ids to legacy items (pre-id storage or restored old backups).
// Mutates in place; returns true when anything changed so the caller persists.
function ensureHistoryIds(history) {
  let changed = false;
  history.forEach(item => {
    if (!item.id) {
      item.id = generateHistoryId();
      changed = true;
    }
  });
  return changed;
}

// Repair listId corruption from older builds (see normalizeListId).
// Mutates in place and, like ensureHistoryIds, persists only via the
// history writers, which re-read storage before writing.
function normalizeHistoryListIds(history) {
  history.forEach(item => {
    const listId = normalizeListId(item.listId);
    if (item.listId !== listId) item.listId = listId;
  });
}


// ---
// --- IMPORT/EXPORT FUNCTIONS
// ---

// --- Helper to show status messages ---
function updateIOStatus(message, type = 'info') {
  const statusEl1 = document.getElementById('io-status');
  const statusEl2 = document.getElementById('io-status-all');

  [statusEl1, statusEl2].forEach(el => {
    el.textContent = message;
    el.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');
  });

  // Clear message after 5 seconds
  setTimeout(() => {
    statusEl1.textContent = '';
    statusEl2.textContent = '';
  }, 5000);
}

// --- Helper to escape a field for CSV ---
function escapeCSV(str) {
  let result = String(str || '').replace(/"/g, '""');
  if (result.search(/("|,|\n|\r)/g) >= 0) {
    result = `"${result}"`;
  }
  return result;
}

// --- Export Function ---
// --- History CSV shared by list export and full export ---
// Base columns describe the vocabulary itself. The review-progress columns
// carry the full FSRS memory state so a restored file resumes scheduling
// exactly where it left off instead of falling back to migration defaults.
const HISTORY_CSV_BASE_HEADERS = ['timestamp', 'word', 'definition', 'listName', 'modelName', 'promptName', 'sourceUrl', 'sourceTitle', 'favorite'];
const HISTORY_CSV_REVIEW_HEADERS = ['nextReview', 'interval', 'lastReviewed', 'stability', 'difficulty', 'reps', 'lapses', 'learningSteps', 'state', 'reviewLog'];

function buildHistoryCsvString(historyItems, listIdToNameMap, includeReview) {
  const headers = includeReview
    ? [...HISTORY_CSV_BASE_HEADERS, ...HISTORY_CSV_REVIEW_HEADERS]
    : [...HISTORY_CSV_BASE_HEADERS];

  const csvRows = [
    headers.join(','),
    ...historyItems.map(item => {
      const cells = [
        escapeCSV(item.timestamp),
        escapeCSV(item.word),
        escapeCSV(item.definition),
        escapeCSV(listIdToNameMap[item.listId] || 'Unlisted'),
        escapeCSV(item.modelName || ''),
        escapeCSV(item.promptName || ''),
        escapeCSV(item.sourceUrl || ''),
        escapeCSV(item.sourceTitle || ''),
        escapeCSV(item.favorite ? 'true' : 'false')
      ];
      if (includeReview) {
        cells.push(
          escapeCSV(item.nextReview || ''),
          escapeCSV(item.interval || ''),
          escapeCSV(item.lastReviewed || ''),
          escapeCSV(item.stability || ''),
          escapeCSV(item.difficulty || ''),
          escapeCSV(item.reps || ''),
          escapeCSV(item.lapses || ''),
          escapeCSV(item.learningSteps || ''),
          escapeCSV(item.state || ''),
          // Full rating history as compact JSON — the reviewLog holds one
          // record per past rating for future FSRS parameter optimization.
          escapeCSV(item.reviewLog ? JSON.stringify(item.reviewLog) : '')
        );
      }
      return cells.join(',');
    })
  ];

  return csvRows.join('\n');
}

// Read whether review progress should be included in exports (the
// "Flashcard Review Progress" backup setting; on by default).
function withReviewExportPreference(callback) {
  chrome.storage.sync.get({ backupInclude: DEFAULT_BACKUP_INCLUDE }, (syncData) => {
    callback(syncData.backupInclude.review !== false);
  });
}

function exportHistory() {
  const listSelect = document.getElementById('list-select');
  const selectedListId = listSelect.value;
  const selectedListName = listSelect.getText();

  // "All Lists" is the aggregate pseudo-view, not a real list — filtering
  // on its sentinel id always reports the list as empty. The aggregate
  // case belongs to the dedicated Export All History button instead.
  if (!selectedListId || selectedListId === "__create_new__" || selectedListId === "__all_lists__") {
    updateIOStatus("Select a specific list to export, or use Export All History.", "error");
    return;
  }

  // Fetch both history and wordLists to map listId to listName
  chrome.storage.local.get(['history', 'wordLists'], (result) => {
    const allHistory = result.history || [];
    const wordLists = result.wordLists || [];

    // Create a map for quick lookup of list names by ID
    const listIdToNameMap = {};
    wordLists.forEach(list => {
      listIdToNameMap[list.id] = list.name;
    });

    // --- REVISED: Filter history for the selected list ---
    const historyToExport = allHistory.filter(item => item.listId === selectedListId);

    if (historyToExport.length === 0) {
      updateIOStatus(`The list "${selectedListName}" is empty. Nothing to export.`, "error");
      return;
    }

    // --- REVISED: Review-progress columns follow the backup setting ---
    withReviewExportPreference((includeReview) => {
      const csvString = buildHistoryCsvString(historyToExport, listIdToNameMap, includeReview);
      // --- FIX: Add UTF-8 BOM for Excel compatibility ---
      const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const safeFilename = selectedListName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      const link = document.createElement('a');

      link.href = url;
      link.download = `ai_infopedia_${safeFilename}.csv`; // --- REVISED: Dynamic filename ---
      link.style.display = 'none';

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(url);
      updateIOStatus(`List "${selectedListName}" exported successfully!`, "success");

      // --- NEW: Reset backup reminder ---
      resetBackupReminder();
    });
  });
}

// --- NEW: Export All History Function ---
function exportAllHistory() {
  // Fetch both history and wordLists to map listId to listName
  chrome.storage.local.get(['history', 'wordLists'], (result) => {
    const allHistory = result.history || [];
    const wordLists = result.wordLists || [];

    if (allHistory.length === 0) {
      updateIOStatus("History is empty. Nothing to export.", "error");
      return;
    }

    // Create a map for quick lookup of list names by ID
    const listIdToNameMap = {};
    wordLists.forEach(list => {
      listIdToNameMap[list.id] = list.name;
    });

    // --- REVISED: Review-progress columns follow the backup setting ---
    withReviewExportPreference((includeReview) => {
      const csvString = buildHistoryCsvString(allHistory, listIdToNameMap, includeReview);
      // --- FIX: Add UTF-8 BOM for Excel compatibility ---
      const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `ai_infopedia_all_history.csv`; // Static filename for global export
      link.style.display = 'none';

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(url);
      updateIOStatus(`All history exported successfully!`, "success");

      // --- NEW: Reset backup reminder ---
      resetBackupReminder();
    });
  });
}


// --- Robust CSV Parser ---
function parseCSV(text) {
  const rows = [];
  let fields = [];
  let currentField = '';
  let inQuotes = false;

  const cleanText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const csvText = cleanText.endsWith('\n') ? cleanText : cleanText + '\n';

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        fields.push(currentField);
        currentField = '';
      } else if (char === '\n') {
        fields.push(currentField);
        rows.push(fields);
        fields = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  return rows.filter(row => row.length > 1 || (row.length === 1 && row[0] !== ''));
}


// --- UPDATED: Import Function (to handle encoding) ---
function importHistory(event) {
  const file = event.target.files[0];
  if (!file || (!file.type.match('text/csv') && !file.name.endsWith('.csv'))) {
    updateIOStatus("Please select a valid .csv file.", "error");
    return;
  }

  const reader = new FileReader();

  reader.onload = (e) => {
    // --- NEW: Handle character encoding ---
    const arrayBuffer = e.target.result;

    // Use TextDecoder to specify the encoding. 
    // --- FIX: Use UTF-8 which matches the export format. The 'fatal: false' allows it to handle other encodings gracefully. ---
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const text = decoder.decode(arrayBuffer);

    const rows = parseCSV(text);

    if (rows.length < 2) {
      updateIOStatus("File is empty or has no header.", "error");
      return;
    }

    const newItems = [];
    let parseErrors = 0;

    const headers = rows[0].map(h => h.trim());
    const tsIndex = headers.indexOf('timestamp');
    const wordIndex = headers.indexOf('word');
    const defIndex = headers.indexOf('definition');
    const listNameIndex = headers.indexOf('listName');
    const modelNameIndex = headers.indexOf('modelName');
    const promptNameIndex = headers.indexOf('promptName');
    const sourceUrlIndex = headers.indexOf('sourceUrl');
    const sourceTitleIndex = headers.indexOf('sourceTitle');
    const favoriteIndex = headers.indexOf('favorite');
    const nextReviewIndex = headers.indexOf('nextReview');
    const intervalIndex = headers.indexOf('interval');
    const lastReviewedIndex = headers.indexOf('lastReviewed');
    const stabilityIndex = headers.indexOf('stability');
    const difficultyIndex = headers.indexOf('difficulty');
    const repsIndex = headers.indexOf('reps');
    const lapsesIndex = headers.indexOf('lapses');
    const learningStepsIndex = headers.indexOf('learningSteps');
    const stateIndex = headers.indexOf('state');
    const reviewLogIndex = headers.indexOf('reviewLog');

    if (tsIndex === -1 || wordIndex === -1 || defIndex === -1) {
      updateIOStatus("File is missing required headers: timestamp, word, or definition.", "error");
      return;
    }

    for (let i = 1; i < rows.length; i++) {
      const fields = rows[i];
      if (fields.length === 1 && fields[0] === '') {
        continue;
      }

      // Relaxed check - only require the first 3 required fields
      if (fields.length >= 3) {
        const newItem = {
          timestamp: fields[tsIndex],
          word: fields[wordIndex],
          definition: fields[defIndex]
        };

        // Add optional fields if present
        if (listNameIndex !== -1 && fields[listNameIndex]) {
          newItem.listName = fields[listNameIndex];
        }
        if (modelNameIndex !== -1 && fields[modelNameIndex]) {
          newItem.modelName = fields[modelNameIndex];
        }
        if (promptNameIndex !== -1 && fields[promptNameIndex]) {
          newItem.promptName = fields[promptNameIndex];
        }
        if (sourceUrlIndex !== -1 && fields[sourceUrlIndex]) {
          newItem.sourceUrl = fields[sourceUrlIndex];
        }
        if (sourceTitleIndex !== -1 && fields[sourceTitleIndex]) {
          newItem.sourceTitle = fields[sourceTitleIndex];
        }
        if (favoriteIndex !== -1 && fields[favoriteIndex]) {
          newItem.favorite = fields[favoriteIndex].toLowerCase() === 'true';
        }
        // Flashcard progress fields
        if (nextReviewIndex !== -1 && fields[nextReviewIndex]) {
          newItem.nextReview = parseInt(fields[nextReviewIndex]) || 0;
        }
        if (intervalIndex !== -1 && fields[intervalIndex]) {
          newItem.interval = parseInt(fields[intervalIndex]) || 0;
        }
        if (lastReviewedIndex !== -1 && fields[lastReviewedIndex]) {
          newItem.lastReviewed = parseInt(fields[lastReviewedIndex]) || 0;
        }
        // FSRS memory-state fields. Applied only as a complete, valid block —
        // partial rows fall back to the scheduler's interval-based migration.
        const stability = parseFloat(fields[stabilityIndex]) || 0;
        if (stability > 0 && stateIndex !== -1 &&
            ['new', 'learning', 'review', 'relearning'].includes(fields[stateIndex])) {
          newItem.stability = stability;
          newItem.difficulty = Math.min(10, Math.max(1, parseFloat(fields[difficultyIndex]) || 5));
          newItem.reps = parseInt(fields[repsIndex]) || 1;
          newItem.lapses = parseInt(fields[lapsesIndex]) || 0;
          newItem.learningSteps = parseInt(fields[learningStepsIndex]) || 0;
          newItem.state = fields[stateIndex];
        }
        // Rating history (compact JSON). Malformed JSON keeps the item but
        // drops the log — the scheduler doesn't depend on it, only future
        // parameter optimization does.
        if (reviewLogIndex !== -1 && fields[reviewLogIndex]) {
          try {
            const log = JSON.parse(fields[reviewLogIndex]);
            if (Array.isArray(log)) newItem.reviewLog = log;
          } catch (e) {
            console.warn('Skipping malformed reviewLog on CSV row:', e.message);
          }
        }

        newItems.push(newItem);
      } else {
        console.warn(`Skipping malformed CSV line (line ${i + 1}): Expected at least 3 fields, found ${fields.length}`);
        parseErrors++;
      }
    }

    mergeHistory(newItems, parseErrors);
  };

  reader.onerror = () => {
    updateIOStatus("Error reading file.", "error");
  };

  // --- CHANGED: Read as ArrayBuffer instead of Text ---
  reader.readAsArrayBuffer(file);

  event.target.value = null;
}
// --- END UPDATED FUNCTION ---


// --- Helper to merge imported items ---
function mergeHistory(newItems, parseErrors) {
  // Get the currently selected list ID for items without a listName in CSV
  const listSelect = document.getElementById('list-select');
  const currentSelectedListId = listSelect.value;

  chrome.storage.local.get(['history', 'wordLists'], (result) => {
    const oldHistory = result.history || [];

    // Legacy items may lack ids; assign before keying the map by identity.
    // (The ids persist via the merged-history write below.) Same write also
    // repairs any corrupted listIds sitting in stored history.
    ensureHistoryIds(oldHistory);
    normalizeHistoryListIds(oldHistory);

    const historyMap = new Map();
    oldHistory.forEach(item => historyMap.set(histId(item), item));

    // CSV rows carry no ids, and timestamps alone can't identify rows —
    // they collide under bulk saves (see "History item identity" above),
    // which made round-tripped exports silently drop distinct items.
    // Dedup on the timestamp+word+definition composite instead: identical
    // rows still match, same-millisecond items survive.
    const rowKey = (item) => [item.timestamp, item.word, item.definition].join('\u0000');
    const seenRowKeys = new Set(oldHistory.map(rowKey));

    let added = 0;
    let duplicates = 0;

    // --- NEW: Handle wordLists for import ---
    let wordLists = result.wordLists || [];

    // Create a map for quick lookup of list IDs by name
    const listNameToIdMap = {};
    wordLists.forEach(list => {
      listNameToIdMap[list.name] = list.id;
    });

    // Track if wordLists were modified to save them later
    let wordListsModified = false;
    // --- END NEW ---

    newItems.forEach(item => {
      // Clips are the one item type allowed an empty definition — they are
      // raw selections parked for later explanation. Everything else still
      // needs both fields, and malformed clip rows (no word) still skip.
      if (!item.word || (!item.definition && item.modelName !== 'clip')) {
        console.warn("Skipping item with missing data (word or definition):", item);
        parseErrors++;
        return;
      }

      let timestamp = item.timestamp;
      let isNew = false;

      if (!timestamp) {
        timestamp = new Date().toISOString() + '_' + Math.random().toString(36).substring(2, 9);
        item.timestamp = timestamp;
        isNew = true;
      }

      // --- NEW: Determine listId for the imported item ---
      let targetListId;
      if (item.listName && item.listName !== 'Unlisted') {
        // If listName is provided in CSV and is NOT 'Unlisted'
        if (listNameToIdMap[item.listName]) {
          // List already exists, use its ID
          targetListId = listNameToIdMap[item.listName];
        } else {
          // List does not exist, create a new one
          const newListId = `list_${new Date().getTime()}_${Math.random().toString(36).substring(2, 9)}`;
          const newList = { id: newListId, name: item.listName };
          wordLists.push(newList);
          listNameToIdMap[item.listName] = newListId; // Update map
          targetListId = newListId;
          wordListsModified = true; // Mark for saving
        }
      } else {
        // If listName is NOT provided or is 'Unlisted', assign to currently selected list (if user wants) or leave null?
        // Actually, the previous logic fell through to 'targetListId = currentSelectedListId' below?
        // Wait, the original code had:
        // } else { targetListId = currentSelectedListId; }
        // We should replicate that structure properly.

        // Let's rely on the outer-scope handling.
        // If we fall through here, targetListId remains undefined.
      }

      // If we didn't determine a targetListId from the listName (because it was missing or 'Unlisted')
      if (!targetListId) {
        // assign to currently selected list? 
        // Original code logic:
        // } else {
        //   targetListId = currentSelectedListId;
        // }
        // But that was only if item.listName was falsy. 
        // If item.listName was 'Unlisted', we want it to be NULL (Unlisted), NOT currentSelectedListId (which might be "Biology").
        // If we import "Unlisted" items, they should stay unlisted.

        if (item.listName === 'Unlisted') {
          targetListId = null;
        } else {
          // Basic fallback for old CSVs without a listName column: import
          // into the list the dropdown shows — unless it shows the All
          // Lists pseudo-view (the dropdown's default) or the create-new
          // sentinel. Those are not real lists and must never be persisted
          // as a listId: such items would vanish from every real list view
          // and per-list export. Rows then import as Unlisted instead.
          targetListId = (currentSelectedListId && currentSelectedListId !== '__all_lists__' && currentSelectedListId !== '__create_new__')
            ? currentSelectedListId
            : null;
        }
      }
      item.listId = targetListId;

      // If there are no lists at all, the item will be unassigned, which is fine.
      if (!targetListId) {
        item.listId = null;
      }

      if (isNew || !seenRowKeys.has(rowKey(item))) {
        item.id = generateHistoryId();
        seenRowKeys.add(rowKey(item));
        historyMap.set(item.id, item);
        added++;
      } else {
        duplicates++;
      }
    });

    const mergedHistory = Array.from(historyMap.values());
    mergedHistory.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    // Prepare storage update
    const storageUpdates = { history: mergedHistory };
    if (wordListsModified) {
      storageUpdates.wordLists = wordLists;
    }
    chrome.storage.local.set(storageUpdates, () => {
      loadLists(); // Refresh the UI, which will also reload history
      updateIOStatus(
        `Import complete: ${added} new items added, ${duplicates} duplicates skipped, ${parseErrors} invalid rows.`,
        "success"
      );
    });
  });
}

// ---
// --- NEW: ANKI CONNECT FUNCTIONS
// ---

/**
 * Sends a request to the Anki Connect API.
 * @param {string} action - The AnKi Connect action (e.g., 'deckNames', 'addNote').
 * @param {object} params - The parameters for the action.
 * @param {number} version - The Anki Connect API version.
 * @returns {Promise<any>} - The 'result' field from the Anki Connect response.
 * @throws {Error} - If the Anki Connect call returns an error.
 */
async function ankiConnectRequest(action, params = {}, version = 6) {
  try {
    const response = await fetch('http://localhost:8765', {
      method: 'POST',
      body: JSON.stringify({ action, version, params })
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.error) {
      throw new Error(data.error);
    }

    return data.result;

  } catch (e) {
    console.error("Anki Connect request failed:", action, e);
    // Re-throw the error so it can be caught by the calling function
    throw e;
  }
}

/**
 * Updates the status message on the Anki settings tab.
 * @param {string} message - The message to display.
 * @param {'info' | 'success' | 'error'} type - The type of message.
 */
function updateAnkiStatus(message, type = 'info') {
  const statusEl = document.getElementById('anki-status');
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');

  // Do not auto-clear error messages
  if (type !== 'error') {
    setTimeout(() => {
      if (statusEl.textContent === message) {
        statusEl.textContent = '';
      }
    }, 4000);
  }
}

/**
 * Fetches deck names and model names from Anki Connect and populates the dropdowns.
 */
async function loadAnkiDecksAndModels() {
  updateAnkiStatus('Connecting to Anki...', 'info');

  try {
    // Fetch decks and models in parallel
    const [deckNames, modelNames] = await Promise.all([
      ankiConnectRequest('deckNames'),
      ankiConnectRequest('modelNames')
    ]);

    // Populate Decks
    const deckSelect = document.getElementById('anki-deck-select');
    deckSelect.innerHTML = '<option value="">-- Select Deck --</option>'; // Clear old options
    deckNames.forEach(name => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      deckSelect.appendChild(option);
    });

    // Populate Models
    const modelSelect = document.getElementById('anki-model-select');
    modelSelect.innerHTML = '<option value="">-- Select Note Type --</option>'; // Clear old options
    modelNames.forEach(name => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      modelSelect.appendChild(option);
    });

    updateAnkiStatus('Connected! Please configure your settings.', 'success');

    // After loading, re-apply any saved settings
    await loadAnkiSettings();

  } catch (e) {
    updateAnkiStatus(`Error: ${e.message}. Is Anki running with Anki Connect?`, 'error');
  }
}

/**
 * Fetches the field names for a selected Anki model and populates the field mapping dropdowns.
 * @param {string} modelName - The name of the Anki model to get fields for.
 */
async function loadAnkiFields(modelName) {
  const fieldsContainer = document.getElementById('anki-fields-mapping');
  const wordFieldSelect = document.getElementById('anki-word-field-select');
  const defFieldSelect = document.getElementById('anki-definition-field-select');

  // Clear old fields
  wordFieldSelect.innerHTML = '<option value="">-- Select Field --</option>';
  defFieldSelect.innerHTML = '<option value="">-- Select Field --</option>';

  if (!modelName) {
    fieldsContainer.style.display = 'none';
    return;
  }

  fieldsContainer.style.display = 'block';
  updateAnkiStatus('Fetching fields...', 'info');

  try {
    const fieldNames = await ankiConnectRequest('modelFieldNames', { modelName: modelName });

    fieldNames.forEach(name => {
      const option1 = document.createElement('option');
      option1.value = name;
      option1.textContent = name;
      wordFieldSelect.appendChild(option1);

      const option2 = document.createElement('option');
      option2.value = name;
      option2.textContent = name;
      defFieldSelect.appendChild(option2);
    });

    updateAnkiStatus('Fields loaded.', 'success');

    // Re-apply saved settings for fields
    await loadAnkiSettings();

  } catch (e) {
    updateAnkiStatus(`Error fetching fields: ${e.message}`, 'error');
  }
}

/**
 * Saves the selected Anki configuration to chrome.storage.sync.
 */
function saveAnkiSettings(fromEl) {
  const settings = {
    deckName: document.getElementById('anki-deck-select').value,
    modelName: document.getElementById('anki-model-select').value,
    wordField: document.getElementById('anki-word-field-select').value,
    definitionField: document.getElementById('anki-definition-field-select').value
  };

  // Saved once the mapping is complete; until then, say what is missing.
  if (!settings.deckName || !settings.modelName || !settings.wordField || !settings.definitionField) {
    updateAnkiStatus("Choose a deck, note type, and both fields to save the mapping.", "info");
    return;
  }

  chrome.storage.sync.set({ ankiSettings: settings }, () => {
    showSaved(fromEl || 'anki-deck-select');
  });
}

/**
 * Loads saved Anki settings from chrome.storage.sync and applies them to the dropdowns.
 */
async function loadAnkiSettings() {
  const data = await new Promise(resolve => chrome.storage.sync.get('ankiSettings', resolve));

  if (data.ankiSettings) {
    const { deckName, modelName, wordField, definitionField } = data.ankiSettings;

    document.getElementById('anki-deck-select').value = deckName || "";

    // Set model and trigger field loading if needed
    const modelSelect = document.getElementById('anki-model-select');
    if (modelSelect.value !== modelName) {
      modelSelect.value = modelName || "";
      if (modelName) {
        // This will load fields, and *then* we need to set the field values
        await loadAnkiFields(modelName);
      }
    }

    // Set field values
    document.getElementById('anki-word-field-select').value = wordField || "";
    document.getElementById('anki-definition-field-select').value = definitionField || "";
  }
}

/**
 * Handles the click event for the 'Send to Anki' button on a history item.
 * @param {Event} event - The click event.
 */
async function handleSendToAnkiClick(event) {
  const btn = event.currentTarget;
  const itemKey = btn.dataset.timestamp;

  btn.disabled = true;
  btn.innerHTML = '<strong>...</strong>'; // <-- UPDATED

  try {
    // 1. Get Anki Settings
    const settingsData = await new Promise(resolve => chrome.storage.sync.get('ankiSettings', resolve));
    const settings = settingsData.ankiSettings;

    if (!settings || !settings.deckName || !settings.modelName || !settings.wordField || !settings.definitionField) {
      throw new Error('Anki settings are not complete. Please configure them in the Anki tab.');
    }

    // 2. Get History Item
    const historyData = await new Promise(resolve => chrome.storage.local.get('history', resolve));
    const item = (historyData.history || []).find(i => histId(i) === itemKey);

    if (!item) {
      throw new Error('History item not found.');
    }

    // 3. Prepare Note
    const fields = {};
    fields[settings.wordField] = item.word;
    // Format definition: replace <br> with newlines for Anki
    const ankiDefinition = (item.definition || '')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // Keep bold
      .replace(/\n/g, '<br>'); // Convert markdown newlines to HTML <br>

    fields[settings.definitionField] = ankiDefinition;

    const note = {
      deckName: settings.deckName,
      modelName: settings.modelName,
      fields: fields,
      options: {
        "allowDuplicate": false
      }
    };

    // 4. Send to Anki
    const result = await ankiConnectRequest('addNote', { note: note });

    if (result === null) {
      // This often means a duplicate was found and not added
      throw new Error('Note was not added. It might be a duplicate.');
    }

    // Success!
    btn.innerHTML = `<strong>${optIcon('check')}</strong>`;
    // Keep it disabled to show success

  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = '<strong>A</strong>'; // <-- UPDATED
    alert(`Anki Error: ${e.message}`); // alert() is fine in the options page
  }
}

// ---
// --- NEW: REMINDER & BACKUP SETTINGS FUNCTIONS
// ---

const BACKUP_INCLUDE_KEYS = {
  history: 'backup-include-history',
  review: 'backup-include-review',
  models: 'backup-include-models',
  prompts: 'backup-include-prompts',
  apiKeys: 'backup-include-apikeys',
  anki: 'backup-include-anki',
  voice: 'backup-include-voice',
  pdf: 'backup-include-pdf',
  general: 'backup-include-general'
};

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

function getBackupIncludeFromUI() {
  const include = {};
  for (const [key, elementId] of Object.entries(BACKUP_INCLUDE_KEYS)) {
    const el = document.getElementById(elementId);
    include[key] = el ? el.checked : true;
  }
  return include;
}

function setBackupIncludeInUI(include) {
  const merged = { ...DEFAULT_BACKUP_INCLUDE, ...(include || {}) };
  for (const [key, elementId] of Object.entries(BACKUP_INCLUDE_KEYS)) {
    const el = document.getElementById(elementId);
    if (el) el.checked = merged[key] !== false;
  }
}

function saveReminderSettings(fromEl) {
  const freqEl = document.getElementById('reminder-frequency');
  const subfolderEl = document.getElementById('backup-subfolder');
  if (!freqEl || !subfolderEl) return;

  const frequency = freqEl.value;
  const subfolder = subfolderEl.value.trim();
  const backupInclude = getBackupIncludeFromUI();

  const hasAnySelected = Object.values(backupInclude).some(Boolean);
  if (!hasAnySelected) {
    updateReminderStatus('Please select at least one item to include in backups.', 'error');
    return;
  }

  chrome.storage.sync.set({
    backupReminderFrequency: parseInt(frequency, 10),
    backupSubfolder: subfolder,
    backupInclude: backupInclude
  }, () => {
    showSaved(fromEl || 'reminder-frequency');

    // The toolbar badge now shows the due-flashcard count (Issue #25), so
    // this page no longer clears it directly — the background worker
    // recomputes it from history instead.
    chrome.runtime.sendMessage({ type: "refreshDueCardsBadge" }, () => { void chrome.runtime.lastError; });

    // Trigger a check immediately to schedule/unschedule
    chrome.runtime.sendMessage({ type: "checkBackupReminder" });
  });
}

function loadBackupStatus() {
  chrome.storage.local.get({ lastBackupTime: 0, lastBackupType: '', lastBackupError: null }, (localData) => {
    const statusEl = document.getElementById('backup-status');
    if (!statusEl) return;

    if (localData.lastBackupError) {
      statusEl.textContent = `Last Backup Error: ${localData.lastBackupError}`;
      statusEl.style.color = '#d9534f'; // Red color
    } else if (localData.lastBackupTime > 0) {
      const date = new Date(localData.lastBackupTime);
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      const timeStr = date.toLocaleTimeString();
      const typeStr = localData.lastBackupType ? ` (${localData.lastBackupType})` : '';

      statusEl.textContent = `Last Backup: ${day}/${month}/${year}, ${timeStr}${typeStr}`;
      statusEl.style.color = '#61afef'; // Original blue color (or rely on CSS class)
    } else {
      statusEl.textContent = 'Last Backup: Never';
      statusEl.style.color = 'var(--primary-color)';
    }
  });
}

function loadReminderSettings() {
  // Load settings from sync
  chrome.storage.sync.get({ backupReminderFrequency: 0, backupSubfolder: '', backupInclude: DEFAULT_BACKUP_INCLUDE }, (syncData) => {
    const freqEl = document.getElementById('reminder-frequency');
    if (freqEl) freqEl.value = syncData.backupReminderFrequency;
    const subfolderEl = document.getElementById('backup-subfolder');
    if (subfolderEl) subfolderEl.value = syncData.backupSubfolder;
    setBackupIncludeInUI(syncData.backupInclude);
  });

  // Load status from local
  loadBackupStatus();
}

function updateReminderStatus(message, type = 'info') {
  const statusEl = document.getElementById('reminder-status');
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');

  setTimeout(() => {
    statusEl.textContent = '';
  }, 3000);
}

function resetBackupReminder() {
  // Update the last backup time to now
  chrome.storage.local.set({ lastBackupTime: Date.now() }, () => {
    console.log("Backup time updated.");
    // The badge is owned by the due-card count (Issue #25); have the
    // background worker refresh it rather than clearing it here.
    chrome.runtime.sendMessage({ type: "refreshDueCardsBadge" }, () => { void chrome.runtime.lastError; });
  });
}

// --- NEW: Restore Backup Logic ---
function restoreBackup() {
  const fileInput = document.getElementById('restore-backup-file');
  const file = fileInput.files[0];

  if (!file) {
    return;
  }

  // Reset immediately (the File object is already captured): otherwise
  // picking the same backup again fires no change event and the second
  // restore attempt silently does nothing.
  fileInput.value = null;

  const reader = new FileReader();

  reader.onload = function (e) {
    try {
      const backupData = JSON.parse(e.target.result);

      // We expect a structure like: { history: [...], date: ... } or just raw history?
      // Based on export, it likely has history info. 
      // Actually, exportAllHistory usually just dumps the history array or object wrapper.
      // Let's assume the backup format from previous conversations: { history: [], models: [], ... } if it's a full backup.
      // But looking at "Backup Now", it triggers a download. 
      // Let's implement a generic restore that merges/overwrites keys found in the JSON.

      // Update: The requirement is to restore history, lists, settings.
      // Let's iterate over keys and save them to storage.

      const keysToRestore = ['history', 'wordLists', 'lists'];
      const dataToSave = {};
      let restoredCount = 0;

      for (const key in backupData) {
        if (keysToRestore.includes(key) || key === 'history' || key === 'lists' || key === 'wordLists') {
          dataToSave[key] = backupData[key];
          restoredCount++;
        }
      }

      // Special handling if the backup is just an array (old history export)
      if (Array.isArray(backupData)) {
        dataToSave['history'] = backupData;
        restoredCount = 1;
      }

      // Backups taken while the listId corruption was live carry the string
      // "null"; repair before storage so the reconstruction below can't mint
      // a phantom "Restored List null" from it.
      if (Array.isArray(dataToSave.history)) {
        normalizeHistoryListIds(dataToSave.history);
      }

      // --- NEW: Map 'lists' to 'wordLists' if needed ---
      if (!dataToSave.wordLists && dataToSave.lists) {
        dataToSave.wordLists = dataToSave.lists;
      }

      // --- NEW: Reconstruct wordLists if missing ---
      // If history exists but wordLists is missing (empty array), we must rebuild it from history items
      if (dataToSave.history && (!dataToSave.wordLists || dataToSave.wordLists.length === 0)) {
        const uniqueListIds = new Set();
        dataToSave.history.forEach(item => {
          if (item.listId) uniqueListIds.add(item.listId);
        });

        if (uniqueListIds.size > 0) {
          dataToSave.wordLists = [];
          uniqueListIds.forEach(id => {
            let name = "Restored List " + id.substring(0, 4);
            // Try to extract timestamp from id (format: list_TIMESTAMP_RANDOM or list_TIMESTAMP)
            const match = id.match(/list_(\d+)/);
            if (match && match[1]) {
              const date = new Date(parseInt(match[1]));
              if (!isNaN(date.getTime())) {
                name = "Restored List (" + date.toLocaleDateString() + ")";
              }
            }
            dataToSave.wordLists.push({ id: id, name: name });
          });
          restoredCount++; // We effectively restored lists
        }
      }

      // Full backups keep per-URL PDF annotation keys (highlights,
      // bookmarks, last page) namespaced under 'pdfAnnotations'; merge the
      // pdf_* ones into the same local-storage write. URLs absent from the
      // file keep whatever is already stored.
      let pdfAnnotationCount = 0;
      const pdfAnnotations = backupData.pdfAnnotations;
      if (pdfAnnotations && typeof pdfAnnotations === 'object' && !Array.isArray(pdfAnnotations)) {
        for (const key of Object.keys(pdfAnnotations)) {
          if (key.startsWith('pdf_') || key === 'pdf_author_name') {
            dataToSave[key] = pdfAnnotations[key];
            pdfAnnotationCount++;
          }
        }
        if (pdfAnnotationCount > 0) restoredCount++;
      }

      // Fetch currently stored data so we can merge models preserving existing API keys
      chrome.storage.sync.get(null, (existingSyncData) => {
        chrome.storage.local.get(['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'], (existingLocalSecrets) => {
          // This device's own storage mode wins. A backup created in the other
          // mode must not silently re-route (or re-roam) this device's keys —
          // mode changes belong to the guarded toggle only (Issue #32).
          const isLocalSecrets = Boolean(existingSyncData.secretsLocalOnly);
          const currentSecrets = isLocalSecrets ? existingLocalSecrets : existingSyncData;

          const syncKeys = [
            'models', 'customPrompts', 'defaultModelId', 'defaultPromptId', 'askAiButtonIcon',
            'tavilyApiKey', 'enableHallucinationGuard', 'verificationModelId',
            'enableModelFallback', 'enableImplicitContext',
            'ttsSettings', 'ankiSettings', 'backupReminderFrequency', 'backupSubfolder',
            'backupInclude', 'followupCustomMessage', 'showUserQuestions',
            'followupChips', 'enableFollowupSuggestions', 'wordCursorInFullscreen', 'markSavedWordsOnPages',
            'sttEngine', 'sttApiKey', 'sttApiUrl', 'sttModel', 'sttCustomHeaders',
            'sttCustomFormData', 'pdfViewerEnabled', 'uiTheme',
            'customFsrsWeights', 'customFsrsWeightsMeta', 'secretsLocalOnly'
          ];
          const syncData = {};
          let syncCount = 0;
          for (const key of syncKeys) {
            if (backupData[key] !== undefined) {
              syncData[key] = backupData[key];
              syncCount++;
            }
          }

          // Intelligently merge models so blank API keys in sanitized backup don't wipe existing live keys
          if (Array.isArray(backupData.models)) {
            const currentModels = currentSecrets.models || [];
            const currentModelMap = new Map();
            currentModels.forEach(m => {
              if (m.id) currentModelMap.set(m.id, m);
            });

            syncData.models = backupData.models.map(incoming => {
              const hasIncomingKey = typeof incoming.apiKey === 'string' && incoming.apiKey.trim().length > 0;
              if (!hasIncomingKey) {
                const existing = currentModelMap.get(incoming.id) || currentModels.find(m => m.name === incoming.name && m.endpointUrl === incoming.endpointUrl);
                if (existing && typeof existing.apiKey === 'string' && existing.apiKey.trim().length > 0) {
                  return { ...incoming, apiKey: existing.apiKey };
                }
              }
              return { ...incoming };
            });
          }

          // Preserve existing individual credentials if incoming values are empty strings (sanitized backup)
          if (syncData.tavilyApiKey === "" && currentSecrets.tavilyApiKey) {
            syncData.tavilyApiKey = currentSecrets.tavilyApiKey;
          }
          if (syncData.sttApiKey === "" && currentSecrets.sttApiKey) {
            syncData.sttApiKey = currentSecrets.sttApiKey;
          }
          if (syncData.sttCustomHeaders === "" && currentSecrets.sttCustomHeaders) {
            syncData.sttCustomHeaders = currentSecrets.sttCustomHeaders;
          }

          const secretKeysList = ['models', 'defaultModelId', 'verificationModelId', 'tavilyApiKey', 'sttApiKey', 'sttCustomHeaders'];
          if (isLocalSecrets) {
            syncData.secretsLocalOnly = true;
            secretKeysList.forEach(k => {
              if (syncData[k] !== undefined) {
                dataToSave[k] = syncData[k];
                delete syncData[k];
              }
            });
            // Local-only mode must leave nothing readable behind in sync
            // (also heals stray copies left by older restores).
            chrome.storage.sync.remove(secretKeysList);
          } else {
            syncData.secretsLocalOnly = false;
            // Mirror of the above: sync mode keeps a single source of truth.
            chrome.storage.local.remove(secretKeysList);
          }

          if (restoredCount > 0 || syncCount > 0 || Object.keys(dataToSave).length > 0) {
            const parts = [];
            if (dataToSave.history && Array.isArray(dataToSave.history)) parts.push(`${dataToSave.history.length} history items`);
            if (dataToSave.wordLists && Array.isArray(dataToSave.wordLists)) parts.push(`${dataToSave.wordLists.length} lists`);
            if (pdfAnnotationCount > 0) parts.push(`${pdfAnnotationCount} PDF items`);
            const restoredModels = isLocalSecrets ? dataToSave.models : syncData.models;
            if (restoredModels && Array.isArray(restoredModels)) parts.push(`${restoredModels.length} models`);
            if (syncData.customPrompts && Array.isArray(syncData.customPrompts)) parts.push(`${syncData.customPrompts.length} prompts`);
            if (syncData.ankiSettings) parts.push('Anki settings');
            if (syncData.ttsSettings || syncData.sttEngine) parts.push('Voice settings');
            if (syncData.tavilyApiKey || dataToSave.tavilyApiKey) parts.push('Tavily API key');
            if (syncCount > 0 && parts.length === 0) parts.push(`${syncCount} settings`);

            const summaryMsg = `Restored: ${parts.join(', ')}. Reloading...`;

            const applySync = () => {
              if (Object.keys(syncData).length > 0) {
                chrome.storage.sync.set(syncData, () => {
                  updateRestoreStatus(summaryMsg, 'success');
                  setTimeout(() => location.reload(), 2000);
                });
              } else {
                updateRestoreStatus(summaryMsg, 'success');
                setTimeout(() => location.reload(), 2000);
              }
            };

            if (Object.keys(dataToSave).length > 0) {
              chrome.storage.local.set(dataToSave, applySync);
            } else {
              applySync();
            }
          } else {
            updateRestoreStatus('Invalid backup file format or no recognized data found.', 'error');
          }
        });
      });

    } catch (err) {
      console.error("Restore failed:", err);
      updateRestoreStatus('Error parsing backup file.', 'error');
    }
  };

  reader.readAsText(file);
}

function updateRestoreStatus(message, type) {
  const statusEl = document.getElementById('restore-status');
  if (statusEl) {
    statusEl.textContent = message;
    statusEl.style.color = type === 'error' ? 'red' : 'green';
    setTimeout(() => statusEl.textContent = '', 5000);
  }
}


// Prompt changes write one shared array; serialize this page's mutations so
// rapid toggles, saves, deletes, and reorders always read the latest version.
const promptMutationQueue = [];
function mutatePrompts(change, onSaved, onError) {
  const run = () => {
    const finish = (error) => {
      try {
        if (error) onError(error);
        else onSaved();
      } finally {
        promptMutationQueue.shift();
        if (promptMutationQueue.length) promptMutationQueue[0]();
      }
    };
    chrome.storage.sync.get({ customPrompts: [], defaultPromptId: null }, (data) => {
      if (chrome.runtime.lastError) {
        finish(new Error(chrome.runtime.lastError.message));
        return;
      }
      let updates;
      try { updates = change(data); }
      catch (error) { finish(error); return; }
      if (!updates) { finish(); return; }
      chrome.storage.sync.set(updates, () => {
        finish(chrome.runtime.lastError ? new Error(chrome.runtime.lastError.message) : null);
      });
    });
  };
  promptMutationQueue.push(run);
  if (promptMutationQueue.length === 1) run();
}

function loadPrompts() {
  chrome.storage.sync.get({ customPrompts: [] }, (data) => {
    if (chrome.runtime.lastError) {
      updatePromptStatus(`Could not load prompts: ${chrome.runtime.lastError.message}`, 'error');
      return;
    }
    const prompts = data.customPrompts;
    const listContainer = document.getElementById('prompts-list');
    const noPromptsMsg = document.getElementById('no-prompts-message');

    // Clear current list (except the "no prompts" message)
    listContainer.innerHTML = '';
    listContainer.appendChild(noPromptsMsg);

    if (prompts.length === 0) {
      noPromptsMsg.style.display = 'block';
    } else {
      noPromptsMsg.style.display = 'none';

      prompts.forEach((prompt, index) => {
        const promptEl = document.createElement('div');
        promptEl.style.borderBottom = '1px solid var(--border-color)';
        promptEl.style.padding = '10px 0';
        promptEl.style.display = 'flex';
        promptEl.style.justifyContent = 'space-between';
        promptEl.style.alignItems = 'center';
        promptEl.style.flexWrap = 'wrap';
        promptEl.style.gap = '10px';
        promptEl.style.backgroundColor = 'var(--bg-color)'; // Ensure bg for opacity effects
        promptEl.style.transition = 'background-color 0.2s, transform 0.2s';

        // --- NEW: Drag and Drop Logic ---
        // Use the prompt's stable id (not its position) so reordering is
        // resilient to the displayed list being stale.
        promptEl.draggable = true;
        promptEl.dataset.promptId = prompt.id;

        promptEl.addEventListener('dragstart', (e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', prompt.id);
          promptEl.style.opacity = '0.4';
          promptEl.classList.add('dragging');
        });

        promptEl.addEventListener('dragend', () => {
          promptEl.style.opacity = '1';
          promptEl.classList.remove('dragging');
          document.querySelectorAll('#prompts-list > div').forEach(el => {
            el.style.borderTop = '';
            el.style.borderBottom = '1px solid var(--border-color)';
          });
        });

        const infoWrapper = document.createElement('div');
        infoWrapper.style.display = 'flex';
        infoWrapper.style.alignItems = 'center';
        infoWrapper.style.gap = '10px';
        infoWrapper.style.flex = '1 1 240px';
        infoWrapper.style.minWidth = '0';

        // Drag Handle
        const dragHandle = document.createElement('span');
        dragHandle.innerHTML = '&#9776;'; // Hamburger icon
        dragHandle.style.cursor = 'grab';
        dragHandle.style.color = '#888';
        dragHandle.style.fontSize = '1.2em';
        dragHandle.title = 'Drag to reorder';

        const infoDiv = document.createElement('div');
        infoDiv.style.overflowWrap = 'anywhere';
        const iconBadge = prompt.icon ? `<span class="prompt-icon-badge" title="Button icon">${escapeHTML(prompt.icon)}</span>` : '';
        infoDiv.innerHTML = `<strong>${iconBadge}${escapeHTML(prompt.name)}</strong><br><small style="color: #888;">${escapeHTML(prompt.content.substring(0, 50))}${prompt.content.length > 50 ? '...' : ''}</small>`;

        infoWrapper.appendChild(dragHandle);
        infoWrapper.appendChild(infoDiv);

        const actionsDiv = document.createElement('div');
        actionsDiv.style.display = 'flex';
        actionsDiv.style.alignItems = 'center';

        const selectionLabel = document.createElement('label');
        selectionLabel.className = 'checkbox-label';
        selectionLabel.style.margin = '0 12px 0 0';
        selectionLabel.title = 'Show this button alongside Ask AI and Clip when you select text';
        const selectionCheckbox = document.createElement('input');
        selectionCheckbox.type = 'checkbox';
        selectionCheckbox.className = 'prompt-selection-popup-toggle';
        selectionCheckbox.checked = prompt.showInSelectionPopup === true;
        selectionCheckbox.setAttribute('aria-label', `Show ${prompt.name} as a selection popup button`);
        selectionCheckbox.addEventListener('change', () => setPromptSelectionPopup(prompt.id, selectionCheckbox));
        selectionLabel.appendChild(selectionCheckbox);
        selectionLabel.appendChild(document.createTextNode('Show on selection'));
        actionsDiv.appendChild(selectionLabel);

        const editBtn = document.createElement('button');
        editBtn.innerHTML = '&#9998;';
        editBtn.title = 'Edit';
        editBtn.style.marginRight = '5px';
        editBtn.style.backgroundColor = 'var(--primary-color)';
        editBtn.onclick = () => editPrompt(prompt.id);

        const deleteBtn = document.createElement('button');
        deleteBtn.innerHTML = '&#128465;';
        deleteBtn.title = 'Delete';
        deleteBtn.onclick = () => deletePrompt(prompt.id);

        actionsDiv.appendChild(editBtn);
        actionsDiv.appendChild(deleteBtn);

        promptEl.appendChild(infoWrapper);
        promptEl.appendChild(actionsDiv);

        // Add Drop listeners
        promptEl.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          return false;
        });

        promptEl.addEventListener('dragenter', (e) => {
          e.preventDefault();
          promptEl.style.border = '2px dashed var(--primary-color)';
        });

        promptEl.addEventListener('dragleave', (e) => {
          promptEl.style.border = '';
          promptEl.style.borderBottom = '1px solid var(--border-color)';
        });

        promptEl.addEventListener('drop', (e) => {
          e.stopPropagation();
          e.preventDefault();
          const draggedId = e.dataTransfer.getData('text/plain');
          const targetId = prompt.id;
          if (!draggedId || draggedId === targetId) {
            return false;
          }

          // Re-fetch the freshest list from storage so we don't reorder a stale
          // copy if the data changed since this UI was rendered.
          mutatePrompts((data) => {
            const freshPrompts = data.customPrompts || [];
            const fromIndex = freshPrompts.findIndex(p => p.id === draggedId);
            const toIndex = freshPrompts.findIndex(p => p.id === targetId);
            if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
              return; // nothing to move (or ids no longer present)
            }
            const [movedPrompt] = freshPrompts.splice(fromIndex, 1);
            freshPrompts.splice(toIndex, 0, movedPrompt);
            return { customPrompts: freshPrompts };
          }, () => {
            loadPrompts();
            loadDefaultPromptSelect();
          }, error => updatePromptStatus(`Could not reorder prompts: ${error.message}`, 'error'));
          return false;
        });

        listContainer.appendChild(promptEl);
      });
    }
  });
}

// ---
// --- NEW: TTS SETTINGS FUNCTIONS
// ---

function loadTTSSettings() {
  // 1. Load saved settings first
  chrome.storage.sync.get(['ttsSettings'], (data) => {
    const settings = data.ttsSettings || { rate: 1.0, voiceURI: null };

    // Update Rate Slider
    document.getElementById('tts-rate-range').value = settings.rate;
    document.getElementById('tts-rate-value').textContent = settings.rate;

    // 2. Load Voices
    populateVoiceList(settings.voiceURI);
  });
}

function populateVoiceList(savedVoiceURI) {
  const voiceSelect = document.getElementById('tts-voice-select');

  function updateList() {
    const voices = window.speechSynthesis.getVoices();
    voiceSelect.innerHTML = '';

    if (voices.length === 0) {
      const option = document.createElement('option');
      option.textContent = "No voices found (or loading...)";
      voiceSelect.appendChild(option);
      return;
    }

    // Add Default/Auto option
    const defaultOption = document.createElement('option');
    defaultOption.value = "";
    defaultOption.textContent = "Default (Browser Decision)";
    voiceSelect.appendChild(defaultOption);

    voices.forEach(voice => {
      const option = document.createElement('option');
      option.value = voice.voiceURI;
      option.textContent = `${voice.name} (${voice.lang})`;

      if (voice.voiceURI === savedVoiceURI) {
        option.selected = true;
      }
      voiceSelect.appendChild(option);
    });
  }

  updateList();
  // Chrome loads voices asynchronously, so we must listen for changes
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = updateList;
  }
}

function saveTTSSettings(fromEl) {
  const voiceSelect = document.getElementById('tts-voice-select');
  const rateRange = document.getElementById('tts-rate-range');

  const settings = {
    voiceURI: voiceSelect.value || null, // Empty string means null (default)
    rate: parseFloat(rateRange.value)
  };

  chrome.storage.sync.set({ ttsSettings: settings }, () => {
    showSaved(fromEl || voiceSelect);
  });
}

function testTTSVoice() {
  const voiceSelect = document.getElementById('tts-voice-select');
  const rateRange = document.getElementById('tts-rate-range');
  const selectedURI = voiceSelect.value;
  const rate = parseFloat(rateRange.value);

  // Cancel current speech
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance("Hello! This is a test of your selected voice.");
  utterance.rate = rate;

  if (selectedURI) {
    const voices = window.speechSynthesis.getVoices();
    const selectedVoice = voices.find(v => v.voiceURI === selectedURI);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }
  }

  window.speechSynthesis.speak(utterance);
}

function updateTTSStatus(message, type = 'info') {
  const statusEl = document.getElementById('tts-status');
  if (statusEl) {
    statusEl.textContent = message;
    statusEl.style.color = type === 'error' ? '#d9534f' : (type === 'success' ? '#5cb85c' : '#eee');
    setTimeout(() => statusEl.textContent = '', 3000);
  }
}

function savePrompt() {
  const id = document.getElementById('prompt-id').value;
  const name = document.getElementById('prompt-name').value.trim();
  const content = document.getElementById('prompt-content').value.trim();
  const iconInput = document.getElementById('prompt-icon');
  const icon = iconInput ? iconInput.value.trim() : '';
  const showInSelectionPopup = document.getElementById('prompt-show-in-selection-popup').checked;

  if (!name || !content) {
    alert("Please provide both a name and content for the prompt.");
    return;
  }

  const saveButton = document.getElementById('save-custom-prompt-btn');
  saveButton.disabled = true;
  mutatePrompts((data) => {
    let prompts = data.customPrompts;

    if (id) {
      // Edit existing
      if (!prompts.some(p => p.id === id)) {
        throw new Error('This prompt was deleted. Cancel editing to create a new prompt.');
      }
      prompts = prompts.map(p => {
        if (p.id !== id) return p;
        const updated = { ...p, name, content, showInSelectionPopup };
        if (icon) {
          updated.icon = icon;
        } else {
          delete updated.icon;
        }
        return updated;
      });
    } else {
      // Add new
      const newPrompt = {
        id: `prompt_${Date.now()}`,
        name,
        content,
        showInSelectionPopup
      };
      if (icon) {
        newPrompt.icon = icon;
      }
      prompts.push(newPrompt);
    }

    return { customPrompts: prompts };
  }, () => {
    saveButton.disabled = false;
    cancelPromptEdit();
    loadPrompts();
    loadDefaultPromptSelect();
    updatePromptStatus('Prompt saved.');
  }, error => {
    saveButton.disabled = false;
    updatePromptStatus(`Could not save prompt: ${error.message}`, 'error');
  });
}

function cancelPromptEdit() {
  document.getElementById('prompt-id').value = '';
  document.getElementById('prompt-name').value = '';
  document.getElementById('prompt-content').value = '';
  const iconInput = document.getElementById('prompt-icon');
  if (iconInput) iconInput.value = '';
  const iconPreview = document.getElementById('prompt-icon-preview');
  if (iconPreview) iconPreview.textContent = '';
  document.getElementById('prompt-show-in-selection-popup').checked = false;
  updatePromptStatus('');

  document.getElementById('save-custom-prompt-btn').textContent = 'Save Prompt';
  document.getElementById('cancel-custom-prompt-btn').style.display = 'none';
}

function editPrompt(id) {
  chrome.storage.sync.get({ customPrompts: [] }, (data) => {
    if (chrome.runtime.lastError) {
      updatePromptStatus(`Could not load prompt: ${chrome.runtime.lastError.message}`, 'error');
      return;
    }
    const prompt = data.customPrompts.find(p => p.id === id);
    if (prompt) {
      document.getElementById('prompt-id').value = prompt.id;
      document.getElementById('prompt-name').value = prompt.name;
      document.getElementById('prompt-content').value = prompt.content;
      const iconInput = document.getElementById('prompt-icon');
      if (iconInput) iconInput.value = prompt.icon || '';
      const iconPreview = document.getElementById('prompt-icon-preview');
      if (iconPreview) iconPreview.textContent = prompt.icon || '';
      document.getElementById('prompt-show-in-selection-popup').checked = prompt.showInSelectionPopup === true;
      updatePromptStatus('');

      document.getElementById('save-custom-prompt-btn').textContent = 'Update Prompt';
      document.getElementById('cancel-custom-prompt-btn').style.display = 'inline-block';

      // Scroll to top of form
      document.getElementById('prompt-form-container').scrollIntoView({ behavior: 'smooth' });
    }
  });
}

function updatePromptStatus(message, type = 'success') {
  const status = document.getElementById('prompt-status');
  status.textContent = message;
  status.style.color = type === 'error' ? 'var(--danger-color)' : 'var(--secondary-color)';
}

function setPromptSelectionPopup(id, checkbox) {
  const enabled = checkbox.checked;
  let previous = !enabled;
  checkbox.disabled = true;
  const fail = (message) => {
    checkbox.checked = previous;
    checkbox.disabled = false;
    updatePromptStatus(message, 'error');
  };

  mutatePrompts((data) => {
    const prompt = data.customPrompts.find(p => p.id === id);
    if (!prompt) {
      throw new Error('This prompt was deleted. Reopen the Prompts tab to refresh the list.');
    }
    previous = prompt.showInSelectionPopup === true;
    const prompts = data.customPrompts.map(p => p.id === id ? { ...p, showInSelectionPopup: enabled } : p);
    return { customPrompts: prompts };
  }, () => {
    checkbox.disabled = false;
    if (document.getElementById('prompt-id').value === id) {
      document.getElementById('prompt-show-in-selection-popup').checked = enabled;
    }
    loadPrompts();
    updatePromptStatus(enabled ? 'Selection button enabled.' : 'Selection button disabled.');
  }, error => fail(`Could not update selection button: ${error.message}`));
}

function deletePrompt(id) {
  if (confirm("Are you sure you want to delete this prompt?")) {
    mutatePrompts((data) => {
      const prompts = data.customPrompts.filter(p => p.id !== id);
      const updates = { customPrompts: prompts };
      // Deleting the default prompt reverts the default to the built-in
      // system prompt — 'system' is the sentinel content.js and background
      // already resolve correctly. A dangling id would make this dropdown
      // display the first prompt while runtime silently uses the system
      // default.
      if (data.defaultPromptId === id) {
        updates.defaultPromptId = 'system';
      }
      return updates;
    }, () => {
      loadPrompts();
      loadDefaultPromptSelect();
    }, error => updatePromptStatus(`Could not delete prompt: ${error.message}`, 'error'));
  }
}



// ---
// --- NEW: UTILITY FUNCTIONS
// ---

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// ---
// --- NEW: SEARCH, FILTER, AND FAVORITES FUNCTIONS
// ---

function applyFilters(scrollTopToRestore = null) {
  const searchQuery = document.getElementById('history-search').value.toLowerCase().trim();
  const dateFilter = document.getElementById('date-filter').value;
  const favoritesOnly = document.getElementById('favorites-only').checked;
  const listId = document.getElementById('list-select').value;

  // Resolve the effective list filter:
  //   __all_lists__  -> show every item (including ones whose listId is null)
  //   __create_new__ -> shouldn't reach here; treat as "no specific list"
  //   real id        -> only items in that list
  //   empty          -> no lists exist; show nothing
  const showAllLists = listId === "__all_lists__";
  const isRealListId = !!listId && !showAllLists && listId !== "__create_new__";

  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];

    // Migration: legacy items (pre-id era, or restored from an old backup)
    // get a stable unique id before any identity operation can run against
    // them. In-memory only: persisting this snapshot here races a
    // concurrent delete (the delete's filtered write lands first, then
    // this full-array write resurrects the deleted item). The ids persist
    // through the history writers, which re-read storage before writing.
    ensureHistoryIds(history);
    normalizeHistoryListIds(history);

    // Capture the pre-filter size for the empty-state distinction below.
    const totalHistoryCount = history.length;

    // Filter by list first
    if (showAllLists) {
      // No list filter — keep everything (incl. null/unlisted items).
    } else if (isRealListId) {
      history = history.filter(item => item.listId === listId);
    } else {
      // No usable selection: nothing to show.
      history = [];
    }

    // Filter by search query (guard against missing fields)
    if (searchQuery) {
      history = history.filter(item =>
        (item.word && item.word.toLowerCase().includes(searchQuery)) ||
        (item.definition && item.definition.toLowerCase().includes(searchQuery))
      );
    }

    // Filter by date
    if (dateFilter !== 'all') {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      history = history.filter(item => {
        const itemDate = new Date(item.timestamp);
        if (dateFilter === 'today') {
          return itemDate >= startOfDay;
        } else if (dateFilter === 'week') {
          const weekAgo = new Date(startOfDay);
          weekAgo.setDate(weekAgo.getDate() - 7);
          return itemDate >= weekAgo;
        } else if (dateFilter === 'month') {
          const monthAgo = new Date(startOfDay);
          monthAgo.setMonth(monthAgo.getMonth() - 1);
          return itemDate >= monthAgo;
        }
        return true;
      });
    }

    // Filter by favorites
    if (favoritesOnly) {
      history = history.filter(item => item.favorite === true);
    }

    // Render filtered history. totalHistoryCount is the unfiltered size, so
    // an empty list can be told apart from "filters matched nothing".
    renderFilteredHistory(history, scrollTopToRestore, totalHistoryCount);
  });
}

function renderFilteredHistory(history, scrollTopToRestore = null, totalHistoryCount = 0) {
  const historyList = document.getElementById('history-list');
  const noHistoryMessage = document.getElementById('no-history-message');
  historyList.innerHTML = '';

  if (history.length === 0) {
    noHistoryMessage.style.display = 'block';
    historyList.style.display = 'none';

    const noHistoryIcon = document.getElementById('no-history-icon');
    const noHistoryTitle = document.getElementById('no-history-title');
    const noHistoryHint = document.getElementById('no-history-hint');
    if (totalHistoryCount === 0) {
      if (noHistoryIcon) noHistoryIcon.innerHTML = optIcon('inbox');
      if (noHistoryTitle) noHistoryTitle.textContent = 'No saved words yet';
      if (noHistoryHint) noHistoryHint.textContent = 'Select a word on any webpage and save it from the AI popup to see it here.';
    } else {
      if (noHistoryIcon) noHistoryIcon.innerHTML = optIcon('search');
      if (noHistoryTitle) noHistoryTitle.textContent = 'No matching items found';
      if (noHistoryHint) noHistoryHint.textContent = 'Try a different search term, list, or date filter.';
    }
  } else {
    noHistoryMessage.style.display = 'none';
    historyList.style.display = 'block';

    history.forEach(item => {
      const isClip = item.modelName === 'clip';
      const isUndefinedClip = isClip && !item.definition;

      const itemElement = document.createElement('div');
      itemElement.className = 'history-item' + (isClip ? ' is-clip' : '');
      itemElement.dataset.timestamp = histId(item);
      // Only real ids go in the DOM: dataset coerces null to the truthy
      // string "null", which defeats the falsy checks downstream.
      const itemElementListId = normalizeListId(item.listId);
      if (itemElementListId) itemElement.dataset.listId = itemElementListId;

      let formattedDefinition = escapeHTML(item.definition)
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');

      const displayView = document.createElement('div');
      displayView.className = 'display-view';

      let sourceHtml = '';
      if (item.sourceUrl) {
        const displayTitle = item.sourceTitle || (item.sourceUrl.length > 40 ? item.sourceUrl.substring(0, 40) + '...' : item.sourceUrl);
        sourceHtml = ` | <a href="${escapeHTML(item.sourceUrl)}" target="_blank" style="color: #61afef; text-decoration: none;" title="${escapeHTML(item.sourceUrl)}">Source: ${escapeHTML(displayTitle)}</a>`;
      }

      displayView.innerHTML = `
        ${isClip ? '<span class="clip-chip" title="Saved from a selection without an AI call">clipped</span>' : ''}
        <div class="history-word">${escapeHTML(item.word)}</div>
        <div class="history-definition">${formattedDefinition}</div>
        ${isUndefinedClip ? '<div class="clip-hint">Not explained yet — use the ✨ button to explain it with AI, or Edit to add a definition.</div>' : ''}
        <div class="history-model" style="font-size: 0.8em; color: #888; margin-top: 4px;">
          Model: ${escapeHTML(item.modelName || 'Unknown')} |
          Prompt: ${escapeHTML(item.promptName || 'Unknown')} |
          Date: ${new Date(item.timestamp).toLocaleDateString()}${sourceHtml}
        </div>
      `;
      itemElement.appendChild(displayView);

      // Deferred lookup: explain an unexplained clip with the normal AI
      // pipeline and write the answer back into the item. Only shown for
      // clips that still lack a definition.
      if (isUndefinedClip) {
        const explainBtn = document.createElement('button');
        explainBtn.className = 'explain-clip-btn';
        explainBtn.innerHTML = optIcon('zap', 1.1);
        explainBtn.title = 'Explain this clip with AI';
        explainBtn.dataset.timestamp = histId(item);
        explainBtn.addEventListener('click', handleExplainClipClick);
        itemElement.appendChild(explainBtn);
      }

      // Add buttons (same pattern as the edit/delete/favorite rows above)
      const ankiButton = document.createElement('button');
      ankiButton.className = 'anki-item-btn';
      ankiButton.innerHTML = '<strong>A</strong>';
      ankiButton.title = 'Send to Anki';
      ankiButton.dataset.timestamp = histId(item);
      // A clip without a definition would send an empty card back; gray the
      // button out until it is explained or hand-defined via Edit.
      if (isUndefinedClip) {
        ankiButton.disabled = true;
        ankiButton.title = 'Explain or define this clip before sending to Anki';
      }
      ankiButton.addEventListener('click', handleSendToAnkiClick);
      itemElement.appendChild(ankiButton);

      const starButton = document.createElement('button');
      starButton.className = 'star-item-btn' + (item.favorite ? ' favorited' : '');
      starButton.innerHTML = item.favorite ? optIcon('starFilled', 1.1) : optIcon('star', 1.1);
      starButton.title = item.favorite ? 'Remove from favorites' : 'Add to favorites';
      starButton.dataset.timestamp = histId(item);
      starButton.addEventListener('click', handleToggleFavoriteClick);
      itemElement.appendChild(starButton);

      const bulkCheckbox = document.createElement('input');
      bulkCheckbox.type = 'checkbox';
      bulkCheckbox.className = 'bulk-checkbox';
      bulkCheckbox.dataset.timestamp = histId(item);
      bulkCheckbox.addEventListener('change', updateSelectedCount);
      itemElement.appendChild(bulkCheckbox);

      const editButton = document.createElement('button');
      editButton.className = 'edit-item-btn';
      editButton.innerHTML = optIcon('edit');
      editButton.title = 'Edit this item';
      editButton.dataset.timestamp = histId(item);
      editButton.addEventListener('click', handleEditClick);
      itemElement.appendChild(editButton);

      const deleteButton = document.createElement('button');
      deleteButton.className = 'delete-item-btn';
      deleteButton.innerHTML = optIcon('trash');
      deleteButton.title = 'Delete this item';
      deleteButton.dataset.timestamp = histId(item);
      deleteButton.addEventListener('click', handleDeleteClick);
      itemElement.appendChild(deleteButton);

      historyList.appendChild(itemElement);
    });

    if (scrollTopToRestore !== null) {
      requestAnimationFrame(() => {
        const maxScrollTop = Math.max(0, historyList.scrollHeight - historyList.clientHeight);
        historyList.scrollTop = Math.min(scrollTopToRestore, maxScrollTop);
      });
    }
  }
}

function handleToggleFavoriteClick(event) {
  const btn = event.currentTarget;
  const itemKey = btn.dataset.timestamp;

  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];

    history = history.map(item => {
      if (histId(item) === itemKey) {
        return { ...item, favorite: !item.favorite };
      }
      return item;
    });

    chrome.storage.local.set({ history: history }, () => {
      // Update button visually
      const item = history.find(i => histId(i) === itemKey);
      if (item) {
        btn.innerHTML = item.favorite ? optIcon('starFilled', 1.1) : optIcon('star', 1.1);
        btn.className = 'star-item-btn' + (item.favorite ? ' favorited' : '');
        btn.title = item.favorite ? 'Remove from favorites' : 'Add to favorites';
      }
    });
  });
}

// --- Deferred clip lookup: explain an unexplained clip in place ---
// Fires the normal getAiDefinition pipeline (default model, fallback chain,
// grounding) with the clip's full text and original sentence context, then
// writes the answer back into the history item. The item keeps its "Clip"
// prompt name for lineage, but the model credit switches to whoever answered,
// and the temporary sentence context is cleaned up.
function handleExplainClipClick(event) {
  const itemKey = event.currentTarget.dataset.timestamp;

  chrome.storage.local.get(['history'], (result) => {
    const history = result.history || [];
    const index = history.findIndex(i => histId(i) === itemKey);
    if (index === -1) return;
    const clipItem = history[index];

    // Guard against double clicks and stale rows after a re-render.
    const liveBtn = document.querySelector(`.explain-clip-btn[data-timestamp="${CSS.escape(itemKey)}"]`);
    if (liveBtn) {
      liveBtn.disabled = true;
      liveBtn.innerHTML = optIcon('spinner', 1.1);
    }

    const payload = { type: 'getAiDefinition', word: clipItem.word };
    if (clipItem.context && typeof clipItem.context === 'object') {
      payload.context = clipItem.context;
    }

    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) response = { error: chrome.runtime.lastError.message };
      if (!response || response.error) {
        updateStatus(`Clip explanation failed: ${(response && response.error) || 'unknown error'}`, 'error');
        applyFilters(); // restore the button
        return;
      }
      if (response.definition) {
        // Re-read storage freshly to prevent clobbering concurrent changes
        chrome.storage.local.get(['history'], (freshResult) => {
          let freshHistory = freshResult.history || [];
          ensureHistoryIds(freshHistory);
          normalizeHistoryListIds(freshHistory);

          const freshIndex = freshHistory.findIndex(i => histId(i) === itemKey);
          if (freshIndex === -1) {
            // Item was deleted while request was in-flight
            applyFilters();
            return;
          }

          const updatedItem = {
            ...freshHistory[freshIndex],
            definition: response.definition,
            modelName: response.usedModelName || freshHistory[freshIndex].modelName,
            citations: Array.isArray(response.citations) ? response.citations : []
          };
          // Remove temporary sentence context now that definition exists
          delete updatedItem.context;

          freshHistory[freshIndex] = updatedItem;
          chrome.storage.local.set({ history: freshHistory }, () => {
            updateStatus('Clip explained.', 'success');
            applyFilters();
          });
        });
      } else {
        updateStatus('The model returned an empty answer. Try again or edit the clip manually.', 'error');
        applyFilters();
      }
    });
  });
}

// ---
// --- NEW: BULK ACTIONS FUNCTIONS
// ---

let bulkModeActive = false;

function toggleBulkMode() {
  bulkModeActive = !bulkModeActive;
  const historyList = document.getElementById('history-list');
  const bulkBar = document.getElementById('bulk-actions-bar');
  const toggleBtn = document.getElementById('toggle-bulk-mode');

  if (bulkModeActive) {
    historyList.classList.add('bulk-mode');
    bulkBar.style.display = 'block';
    toggleBtn.textContent = 'Exit Bulk Mode';
    toggleBtn.style.backgroundColor = 'var(--danger-color)';
  } else {
    historyList.classList.remove('bulk-mode');
    bulkBar.style.display = 'none';
    toggleBtn.textContent = 'Bulk Select Mode';
    toggleBtn.style.backgroundColor = 'var(--button-bg)';
    // Uncheck all checkboxes
    document.querySelectorAll('.bulk-checkbox').forEach(cb => cb.checked = false);
    document.getElementById('select-all-checkbox').checked = false;
    updateSelectedCount();
  }
}

function toggleSelectAll(event) {
  const isChecked = event.target.checked;
  document.querySelectorAll('.bulk-checkbox').forEach(cb => {
    cb.checked = isChecked;
  });
  updateSelectedCount();
}

function updateSelectedCount() {
  const selected = document.querySelectorAll('.bulk-checkbox:checked').length;
  document.getElementById('selected-count').textContent = `${selected} selected`;
}

function getSelectedTimestamps() {
  return Array.from(document.querySelectorAll('.bulk-checkbox:checked'))
    .map(cb => cb.dataset.timestamp);
}

function bulkDelete() {
  const timestamps = getSelectedTimestamps();
  if (timestamps.length === 0) {
    alert('No items selected.');
    return;
  }

  if (!confirm(`Are you sure you want to delete ${timestamps.length} item(s)?`)) return;

  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];
    history = history.filter(item => !timestamps.includes(histId(item)));

    chrome.storage.local.set({ history: history }, () => {
      updateIOStatus(`${timestamps.length} item(s) deleted.`, 'success');
      applyFilters(); // Reload with current filters
    });
  });
}

function bulkMove() {
  const timestamps = getSelectedTimestamps();
  if (timestamps.length === 0) {
    alert('No items selected.');
    return;
  }

  // Get list of available lists
  chrome.storage.local.get({ wordLists: [] }, (data) => {
    const lists = data.wordLists;
    if (lists.length === 0) {
      alert('No lists available.');
      return;
    }

    // Create a simple prompt with list names
    const listNames = lists.map((l, i) => `${i + 1}. ${l.name}`).join('\n');
    const choice = prompt(`Move ${timestamps.length} item(s) to which list?\n\n${listNames}\n\nEnter number:`);

    if (!choice) return;

    const index = parseInt(choice) - 1;
    if (isNaN(index) || index < 0 || index >= lists.length) {
      alert('Invalid choice.');
      return;
    }

    const targetListId = lists[index].id;

    chrome.storage.local.get(['history'], (result) => {
      let history = result.history || [];

      history = history.map(item => {
        if (timestamps.includes(histId(item))) {
          return { ...item, listId: targetListId };
        }
        return item;
      });

      chrome.storage.local.set({ history: history }, () => {
        updateIOStatus(`${timestamps.length} item(s) moved to "${lists[index].name}".`, 'success');
        applyFilters();
      });
    });
  });
}

async function bulkExportToAnki() {
  const timestamps = getSelectedTimestamps();
  if (timestamps.length === 0) {
    alert('No items selected.');
    return;
  }

  // Get Anki settings
  const settingsData = await new Promise(resolve => chrome.storage.sync.get('ankiSettings', resolve));
  const settings = settingsData.ankiSettings;

  if (!settings || !settings.deckName || !settings.modelName || !settings.wordField || !settings.definitionField) {
    alert('Anki settings are not complete. Please configure them in the Anki tab.');
    return;
  }

  // Get history items
  const historyData = await new Promise(resolve => chrome.storage.local.get('history', resolve));
  const history = historyData.history || [];
  // Unexplained clips would export as blank-backed cards; skip them like
  // the per-item Anki button does (it is disabled for these).
  const selectedItems = history.filter(item => timestamps.includes(histId(item)));
  const skippedClips = selectedItems.filter(item => item.modelName === 'clip' && !item.definition).length;
  const itemsToExport = selectedItems.filter(item => !(item.modelName === 'clip' && !item.definition));

  if (skippedClips > 0) {
    updateIOStatus(`${skippedClips} unexplained clip(s) skipped — explain them first.`, 'error');
    if (itemsToExport.length === 0) return;
  }

  let successCount = 0;

  for (const item of itemsToExport) {
    try {
      const fields = {};
      fields[settings.wordField] = item.word;
      const ankiDefinition = (item.definition || '')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
      fields[settings.definitionField] = ankiDefinition;

      const note = {
        deckName: settings.deckName,
        modelName: settings.modelName,
        fields: fields,
        options: { allowDuplicate: false }
      };

      const result = await ankiConnectRequest('addNote', { note: note });
      if (result !== null) {
        successCount++;
      } else {
        // Stop on first error as requested
        throw new Error(`Failed to add "${item.word}" - might be a duplicate.`);
      }
    } catch (e) {
      alert(`Anki Error: ${e.message}\n\nExported ${successCount} of ${itemsToExport.length} items before error.`);
      return;
    }
  }

  updateIOStatus(`Successfully exported ${successCount} item(s) to Anki!`, 'success');
}

// ---
// --- NEW: FLASHCARD FUNCTIONS
// ---

let flashcardQueue = [];
let currentCardIndex = 0;
let cardsReviewedCount = 0;

function loadFlashcardLists() {
  chrome.storage.local.get({ wordLists: [] }, (data) => {
    const select = document.getElementById('flashcard-list-select');
    select.innerHTML = '<option value="all">All Lists</option>';
    data.wordLists.forEach(list => {
      const option = document.createElement('option');
      option.value = list.id;
      option.textContent = list.name;
      select.appendChild(option);
    });
  });
}

function startFlashcardReview() {
  const selectedList = document.getElementById('flashcard-list-select').value;

  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];

    // Filter by list if specified
    if (selectedList !== 'all') {
      history = history.filter(item => item.listId === selectedList);
    }

    // Filter for cards due for review. Unexplained clips are skipped —
    // their card back would be blank until a definition exists.
    const now = Date.now();
    flashcardQueue = history.filter(item => {
      if (item.modelName === 'clip' && !item.definition) return false;
      return FSRS.isDue(item, now);
    });

    // Shuffle the queue (Fisher–Yates; a random-comparator sort is biased)
    for (let i = flashcardQueue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [flashcardQueue[i], flashcardQueue[j]] = [flashcardQueue[j], flashcardQueue[i]];
    }

    currentCardIndex = 0;
    cardsReviewedCount = 0;

    document.getElementById('cards-due').textContent = `Cards due: ${flashcardQueue.length}`;
    document.getElementById('cards-reviewed').textContent = `Reviewed: 0`;

    if (flashcardQueue.length === 0) {
      document.getElementById('flashcard-container').style.display = 'none';
      document.getElementById('review-complete').style.display = 'none';
      document.getElementById('no-cards-message').style.display = 'block';
      // Nothing left to review: close the overlay rather than leave the
      // completion summary frozen over the classic empty state.
      if (focusModeActive) exitFocusMode();
    } else {
      document.getElementById('flashcard-container').style.display = 'block';
      document.getElementById('review-complete').style.display = 'none';
      document.getElementById('no-cards-message').style.display = 'none';
      showCurrentCard();
      // Auto-enter the distraction-free overlay when the preference is on.
      const focusToggle = document.getElementById('focus-mode-toggle');
      if (focusToggle && focusToggle.checked) enterFocusMode();
    }
  });
}

// Shared markdown-lite formatter for card backs (escape first, then apply
// our own bold/line-break transformations).
function formatFlashcardDefinition(card) {
  return escapeHTML(card.definition)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

function showCurrentCard() {
  focusRatingLock = false;
  // Deletion is offered per card, never on the summary screen.
  document.getElementById('focus-delete-btn').style.display = '';

  if (currentCardIndex >= flashcardQueue.length) {
    // Review complete. Also reset the flip so a session ending mid-flip
    // can't carry a stale .flipped into the next one.
    document.getElementById('flashcard-card').classList.remove('flipped');
    document.getElementById('flashcard-container').style.display = 'none';
    document.getElementById('review-complete').style.display = 'block';
    updateFocusProgress(); // completion means 100%
    if (focusModeActive) showFocusSummary();
    return;
  }

  // Shown-at timestamp feeds the per-card duration recorded in reviewLog.
  focusCardShownAt = Date.now();

  // A fresh card clears any focused-mode summary from a previous run.
  document.getElementById('focus-stage').classList.remove('focus-complete');
  document.getElementById('focus-summary').classList.remove('focus-visible');

  const card = flashcardQueue[currentCardIndex];

  document.getElementById('current-card-num').textContent = currentCardIndex + 1;
  document.getElementById('total-cards-num').textContent = flashcardQueue.length;

  document.getElementById('flashcard-word').textContent = card.word;
  document.getElementById('flashcard-source').textContent = card.sourceTitle ? `From: ${card.sourceTitle}` : '';

  // The back face gets its content up front, not at flip time: the card's
  // grid height is the taller of the two faces, so filling the definition
  // only on reveal would grow the card mid-flip.
  document.getElementById('flashcard-definition').innerHTML = formatFlashcardDefinition(card);

  // Reset card state (flip back to the word face)
  document.getElementById('flashcard-card').classList.remove('flipped');
  document.getElementById('show-answer-btn').style.display = 'inline-block';
  document.getElementById('rating-buttons').style.display = 'none';

  updateFocusProgress();
}

function showFlashcardAnswer() {
  document.getElementById('flashcard-card').classList.add('flipped');
  document.getElementById('show-answer-btn').style.display = 'none';
  document.getElementById('rating-buttons').style.display = 'block';
}

function rateFlashcard(rating) {
  const card = flashcardQueue[currentCardIndex];
  const now = Date.now();

  // FSRS computes the next memory state and due date from the card's full
  // review history (stability, difficulty, time since last review).
  const patch = FSRS.rate(card, rating, now);

  // Silent per-card duration data (how long this card was on screen before
  // the rating). Anki's revlog carries the same field; the optimizer can
  // use it later without any UI cost now.
  const lastLog = patch.reviewLog[patch.reviewLog.length - 1];
  if (lastLog && focusCardShownAt) lastLog.ms = Math.max(0, now - focusCardShownAt);
  focusRatingCounts[rating] = (focusRatingCounts[rating] || 0) + 1;

  // Update the card in storage
  chrome.storage.local.get(['history'], (result) => {
    let history = result.history || [];

    history = history.map(item => {
      if (histId(item) === histId(card)) {
        return {
          ...item,
          ...patch
        };
      }
      return item;
    });

    chrome.storage.local.set({ history: history }, () => {
      // Keep the queued copy current so an in-session re-test schedules
      // from the updated memory state.
      Object.assign(card, patch);

      cardsReviewedCount++;
      document.getElementById('cards-reviewed').textContent = `Reviewed: ${cardsReviewedCount}`;

      // A sub-day interval means the card only moved within its learning
      // steps (1m/10m, or relearning after a lapse). Requeue it instead of
      // letting it come due a few minutes after the session ends.
      if (patch.interval < 24 * 60 * 60 * 1000) {
        flashcardQueue.push(card);
        document.getElementById('total-cards-num').textContent = flashcardQueue.length;
      }

      currentCardIndex++;
      showCurrentCard();
    });
  });
}

// --- FOCUSED REVIEW MODE ---
// Full-screen, keyboard-driven review: card + answer/rating controls only.
// The live DOM nodes (#flashcard-card, #show-answer-btn, #rating-buttons)
// are re-parented into the overlay's stage rather than duplicated, so IDs,
// listeners and the flip animation all keep working unmodified.

let focusModeActive = false;
let focusCardShownAt = 0;
let focusSessionStart = 0;
let focusRatingCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
// Blocks hotkey ratings until the next card renders, so a double keypress
// can never rate the same card twice.
let focusRatingLock = false;

// Brief pressed-state flash so hotkey activations look like real button
// presses (mouse presses get the same look via :active in CSS).
function flashPressedButton(btn) {
  if (!btn) return;
  btn.classList.add('kb-pressed');
  setTimeout(() => btn.classList.remove('kb-pressed'), 140);
}

function enterFocusMode() {
  // Session stats reset on every (re)start — including "Review Again" while
  // the overlay is already active.
  focusSessionStart = Date.now();
  focusRatingCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  if (focusModeActive) return;

  const overlay = document.getElementById('focus-overlay');
  const stage = document.getElementById('focus-stage');
  if (!overlay || !stage) return;

  const summary = document.getElementById('focus-summary');
  stage.insertBefore(document.getElementById('flashcard-card'), summary);
  stage.insertBefore(document.getElementById('show-answer-btn'), summary);
  stage.insertBefore(document.getElementById('rating-buttons'), summary);

  focusModeActive = true;
  document.body.classList.add('focus-lock');
  overlay.classList.add('focus-active');

  document.addEventListener('keydown', focusKeydownHandler);

  // Focus lands on the card itself (not a button) so Enter/Space can never
  // trigger a native button activation alongside the keyboard handler.
  const cardEl = document.getElementById('flashcard-card');
  cardEl.setAttribute('tabindex', '-1');
  cardEl.focus();

  updateFocusProgress();
}

function exitFocusMode() {
  if (!focusModeActive) return;
  focusModeActive = false;
  focusRatingLock = false; // cancels any hotkey rating still in its delay
  document.removeEventListener('keydown', focusKeydownHandler);
  document.getElementById('focus-overlay').classList.remove('focus-active');
  document.body.classList.remove('focus-lock');

  // Return the controls to the classic review container. Its only other
  // child is the progress line, so appending restores the original order.
  const container = document.getElementById('flashcard-container');
  container.appendChild(document.getElementById('flashcard-card'));
  container.appendChild(document.getElementById('show-answer-btn'));
  container.appendChild(document.getElementById('rating-buttons'));

  // Exiting mid-session loses nothing (every rating is already persisted),
  // so there is deliberately no confirmation prompt.
  document.getElementById('start-review-btn').focus();
}

// Keyboard: Space/Enter reveals, 1-4 rate (only after reveal), Esc exits.
// preventDefault keeps activation fully with this handler — a focused button
// must not also respond natively to Space/Enter.
function focusKeydownHandler(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return;

  const answerVisible = document.getElementById('rating-buttons').style.display !== 'none';

  if (e.key === 'Escape') {
    e.preventDefault();
    exitFocusMode();
    return;
  }
  if (e.key === 'Delete') {
    e.preventDefault();
    if (currentCardIndex < flashcardQueue.length) deleteCurrentFocusCard();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    trapFocusInOverlay(e.shiftKey);
    return;
  }
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (!answerVisible) showFlashcardAnswer();
    return;
  }
  if (e.key >= '1' && e.key <= '4' && answerVisible) {
    e.preventDefault();
    if (focusRatingLock) return;
    focusRatingLock = true;
    flashPressedButton(document.querySelector(`.rating-btn[data-rating="${e.key}"]`));
    // A beat lets the pressed-state register before the next card replaces
    // the panel. Esc during the gap cancels the rating.
    setTimeout(() => {
      if (focusModeActive) rateFlashcard(parseInt(e.key, 10));
    }, 90);
  }
}

// Deletes the card on screen. Every occurrence leaves the queue — an
// Again-requeued copy of the same card must not resurface later.
function deleteCurrentFocusCard() {
  if (currentCardIndex >= flashcardQueue.length) return;
  const card = flashcardQueue[currentCardIndex];
  if (!confirm(`Delete "${card.word}" permanently? This cannot be undone.`)) return;

  const key = histId(card);
  flashcardQueue = flashcardQueue.filter(c => histId(c) !== key);
  document.getElementById('total-cards-num').textContent = flashcardQueue.length;
  // The index stays put: the next card shifts into the deleted slot.
  showCurrentCard();
  deleteHistoryItem(key);
}

// Keep Tab cycling inside the dialog. Candidates are enumerated from the
// states the review flow actually toggles, rather than layout queries, so
// this stays testable outside a rendered browser.
function focusOverlayFocusables() {
  const els = [];
  const push = (el) => { if (el && el.style.display !== 'none') els.push(el); };
  push(document.getElementById('focus-delete-btn'));
  push(document.getElementById('focus-exit-btn'));
  if (!document.getElementById('focus-stage').classList.contains('focus-complete')) {
    push(document.getElementById('show-answer-btn'));
    if (document.getElementById('rating-buttons').style.display !== 'none') {
      document.querySelectorAll('#rating-buttons .rating-btn').forEach(b => push(b));
    }
  }
  if (document.getElementById('focus-summary').classList.contains('focus-visible')) {
    push(document.getElementById('focus-review-again-btn'));
    push(document.getElementById('focus-exit-summary-btn'));
  }
  return els;
}

function trapFocusInOverlay(backwards) {
  const focusables = focusOverlayFocusables();
  if (focusables.length === 0) return;
  let idx = focusables.indexOf(document.activeElement);
  if (idx === -1) idx = 0;
  idx = (idx + (backwards ? -1 : 1) + focusables.length) % focusables.length;
  focusables[idx].focus();
}

function updateFocusProgress() {
  if (!focusModeActive) return;
  const fill = document.getElementById('focus-progress-fill');
  if (!fill) return;
  const total = Math.max(flashcardQueue.length, 1);
  const done = Math.min(currentCardIndex, total);
  fill.style.width = `${Math.round((done / total) * 100)}%`;
}

// Session-end summary shown inside the overlay: closure for the run without
// dumping the user straight back into the settings page.
function showFocusSummary() {
  // No card on screen, nothing to delete.
  document.getElementById('focus-delete-btn').style.display = 'none';
  const seconds = Math.max(1, Math.round((Date.now() - focusSessionStart) / 1000));
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  const counts = focusRatingCounts;
  document.getElementById('focus-summary-stats').innerHTML = `
    <span><strong>${cardsReviewedCount}</strong> reviewed</span>
    <span><strong>${counts[1]}</strong> again</span>
    <span><strong>${counts[2]}</strong> hard</span>
    <span><strong>${counts[3]}</strong> good</span>
    <span><strong>${counts[4]}</strong> easy</span>
    <span><strong>${mins}m ${rem}s</strong></span>
  `;
  document.getElementById('focus-stage').classList.add('focus-complete');
  document.getElementById('focus-summary').classList.add('focus-visible');
  document.getElementById('focus-review-again-btn').focus();
}

function initFocusMode() {
  const toggle = document.getElementById('focus-mode-toggle');
  if (toggle) {
    chrome.storage.sync.get({ focusReviewDefault: true }, (data) => {
      toggle.checked = data.focusReviewDefault !== false;
    });
    toggle.addEventListener('change', () => {
      chrome.storage.sync.set({ focusReviewDefault: toggle.checked });
    });
  }
  // Self-contained binding: safeAddListener lives inside the DOMContentLoaded
  // closure and is not visible from this top-level function.
  const bind = (id, handler) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', handler);
  };
  bind('focus-exit-btn', exitFocusMode);
  bind('focus-exit-summary-btn', exitFocusMode);
  bind('focus-review-again-btn', startFlashcardReview);
  bind('focus-delete-btn', deleteCurrentFocusCard);
}

// Toolbar badge toggle (Issue #25): show the due-flashcard count on the
// extension icon. Stored in sync so the preference follows the user; the
// background worker watches the key and repaints (or clears) the badge on
// change, so no direct chrome.action calls happen here.
function initDueBadgeToggle() {
  const toggle = document.getElementById('due-badge-toggle');
  if (!toggle) return;
  chrome.storage.sync.get({ dueBadgeEnabled: true }, (data) => {
    toggle.checked = data.dueBadgeEnabled !== false;
  });
  toggle.addEventListener('change', () => {
    chrome.storage.sync.set({ dueBadgeEnabled: toggle.checked });
  });
}

// Load flashcard lists when tab is clicked (handled by tab switching)

// ---
// --- NEW: STATS DASHBOARD
// ---

// --- Animated stat counters ---
// Counts a stat value from its current number up/down to target over ~400ms
// with an ease-out settle. Jumps instantly when the value is unchanged,
// the element is missing, or the user prefers reduced motion.
function animateStatValue(el, target) {
  if (!el) return;
  const start = parseInt(el.textContent, 10);
  if (!Number.isFinite(start) || start === target) {
    el.textContent = target;
    return;
  }
  if (el._statAnim) cancelAnimationFrame(el._statAnim);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = target;
    return;
  }

  const duration = 400;
  const t0 = performance.now();
  const step = (now) => {
    if (!el.isConnected) {
      el.textContent = target;
      el._statAnim = null;
      return;
    }
    const p = Math.min((now - t0) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(start + (target - start) * eased);
    el._statAnim = p < 1 ? requestAnimationFrame(step) : null;
  };
  el._statAnim = requestAnimationFrame(step);
}

// --- Review streak (Issue #25) ---
// Consecutive local calendar days on which at least one card was rated.
// A day counts when any reviewLog entry falls on it (each rating appends
// one {ts} record), with the item's lastReviewed as the fallback for
// progress imported from CSVs or backups that strip the log. The streak is
// counted back from today — or from yesterday when today has no reviews
// yet, so an active streak isn't zeroed out every morning.
function dayKeyFromTs(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function computeReviewStreakDays(history) {
  const activeDays = new Set();
  for (const item of history) {
    if (!item) continue;
    if (Number.isFinite(item.lastReviewed) && item.lastReviewed > 0) {
      activeDays.add(dayKeyFromTs(item.lastReviewed));
    }
    if (Array.isArray(item.reviewLog)) {
      for (const rec of item.reviewLog) {
        if (rec && Number.isFinite(rec.ts) && rec.ts > 0) {
          activeDays.add(dayKeyFromTs(rec.ts));
        }
      }
    }
  }
  const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const cursor = new Date();
  if (!activeDays.has(keyOf(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDays.has(keyOf(cursor))) return 0;
  }
  let streak = 0;
  while (activeDays.has(keyOf(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function loadStats() {
  chrome.storage.local.get(['history'], (result) => {
    const history = result.history || [];

    // 1. Calculate Simple Metrics
    const totalWords = history.length;
    const favorites = history.filter(item => item.favorite === true).length;

    const now = Date.now();
    const dueCards = history.filter(item => {
      if (item.modelName === 'clip' && !item.definition) return false;
      return FSRS.isDue(item, now);
    }).length;

    // Same definition as the toolbar badge (Issue #25): the count shown
    // here and the count on the icon must agree.
    const streakDays = computeReviewStreakDays(history);

    // Estimate total reviews (if we don't have exact counts, we can estimate based on intervals)
    // For now, let's just count how many items have an interval set (meaning they've been reviewed at least once)
    const totalReviews = history.filter(item => item.interval > 0).length;

    animateStatValue(document.getElementById('stat-total-words'), totalWords);
    animateStatValue(document.getElementById('stat-favorites'), favorites);
    animateStatValue(document.getElementById('stat-due-cards'), dueCards);
    animateStatValue(document.getElementById('stat-total-reviews'), totalReviews);
    animateStatValue(document.getElementById('stat-day-streak'), streakDays);

    // 2. Render the activity heatmap
    heatmapHistory = history;
    renderHeatmap();
    watchHeatmapWidth();
  });
}

// --- Activity heatmap ---
// One column per week (rows Sunday–Saturday, today in the last column),
// with as many weeks as fit the card at roughly the classic cell size, so
// the grid fills the width instead of sitting small in the middle. The grid
// is re-rendered when the card's width changes the number of weeks that fit
// (window resize, or the Flashcards tab becoming visible).
const HEATMAP_CELL_PX = 14;
const HEATMAP_GAP_PX = 4;
const HEATMAP_MIN_WEEKS = 13;
const HEATMAP_MAX_WEEKS = 53;
let heatmapHistory = [];
let heatmapWeeksShown = 0;
let heatmapObserver = null;

function heatmapWeeksToFit(width) {
  if (!width) return HEATMAP_MIN_WEEKS; // hidden tab: re-rendered once visible
  const fit = Math.floor((width + HEATMAP_GAP_PX) / (HEATMAP_CELL_PX + HEATMAP_GAP_PX));
  return Math.max(HEATMAP_MIN_WEEKS, Math.min(HEATMAP_MAX_WEEKS, fit));
}

function renderHeatmap() {
  const heatmapGrid = document.getElementById('heatmap-grid');
  if (!heatmapGrid) return;
  const weeks = heatmapWeeksToFit(heatmapGrid.clientWidth);
  heatmapWeeksShown = weeks;

  const today = new Date();
  today.setHours(0, 0, 0, 0); // Start of today
  // The first column starts on a Sunday (weeks - 1) weeks back, so every row
  // is one weekday and the last column ends today.
  const firstDayAgo = (weeks - 1) * 7 + today.getDay();

  // Activity counts both when a word was added (item.timestamp) AND when it
  // was reviewed (item.lastReviewed). Keyed by days before today.
  const activityMap = new Map();
  heatmapHistory.forEach(item => {
    if (!item) return;
    const datesToLog = [item.timestamp];
    if (item.lastReviewed) datesToLog.push(item.lastReviewed);
    datesToLog.forEach(ts => {
      if (!ts) return;
      const d = new Date(ts);
      d.setHours(0, 0, 0, 0);
      const dayDiff = Math.round((today.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
      if (dayDiff >= 0 && dayDiff <= firstDayAgo) {
        activityMap.set(dayDiff, (activityMap.get(dayDiff) || 0) + 1);
      }
    });
  });

  const fragment = document.createDocumentFragment();
  for (let i = firstDayAgo; i >= 0; i--) {
    const cell = document.createElement('div');
    cell.className = 'heatmap-cell';

    const count = activityMap.get(i) || 0;
    if (count > 0 && count <= 2) cell.dataset.level = "1";
    else if (count > 2 && count <= 5) cell.dataset.level = "2";
    else if (count > 5 && count <= 10) cell.dataset.level = "3";
    else if (count > 10) cell.dataset.level = "4";

    // Tooltip with date and count
    const cellDate = new Date(today);
    cellDate.setDate(today.getDate() - i);
    const dateStr = cellDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    cell.title = `${count} interactions on ${dateStr}`;

    fragment.appendChild(cell);
  }
  heatmapGrid.replaceChildren(fragment);

  const title = document.getElementById('heatmap-title');
  if (title) title.textContent = `Activity · last ${weeks} weeks`;
}

function watchHeatmapWidth() {
  if (heatmapObserver || typeof ResizeObserver !== 'function') return;
  const heatmapGrid = document.getElementById('heatmap-grid');
  if (!heatmapGrid) return;
  // Re-rendering changes the grid's height, so it waits for the next frame:
  // doing it inside the observer callback trips the "ResizeObserver loop"
  // error.
  let framePending = false;
  heatmapObserver = new ResizeObserver(() => {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      if (heatmapWeeksToFit(heatmapGrid.clientWidth) !== heatmapWeeksShown) renderHeatmap();
    });
  });
  heatmapObserver.observe(heatmapGrid);
}

// --- FSRS MEMORY MODEL & 1-CLICK OPTIMIZER ---

function loadMemoryModelSettings() {
  chrome.storage.sync.get(['customFsrsWeights', 'customFsrsWeightsMeta'], (syncData) => {
    if (syncData.customFsrsWeights) {
      FSRS.setWeights(syncData.customFsrsWeights);
    } else {
      FSRS.setWeights(null);
    }

    const isCustom = FSRS.isCustomWeightsActive();
    const badge = document.getElementById('fsrs-model-badge');
    const badgeText = document.getElementById('fsrs-model-badge-text');
    const resetBtn = document.getElementById('fsrs-reset-btn');

    if (badge && badgeText) {
      if (isCustom) {
        const meta = syncData.customFsrsWeightsMeta;
        const dateStr = meta && meta.timestamp ? new Date(meta.timestamp).toLocaleDateString() : 'Active';
        badgeText.textContent = `Personalized (Optimized: ${dateStr})`;
        badge.style.background = 'rgba(5, 150, 105, 0.12)';
        badge.style.color = 'var(--secondary-color)';
        badge.style.borderColor = 'rgba(5, 150, 105, 0.3)';
        if (resetBtn) resetBtn.style.display = 'inline-block';
      } else {
        badgeText.textContent = 'Default (Global Baseline)';
        badge.style.background = 'rgba(37, 99, 235, 0.1)';
        badge.style.color = 'var(--primary-color)';
        badge.style.borderColor = 'rgba(37, 99, 235, 0.25)';
        if (resetBtn) resetBtn.style.display = 'none';
      }
    }

    // Tally review logs & multi-day prediction points
    chrome.storage.local.get(['history'], (localData) => {
      const history = localData.history || [];
      // Counted exactly as the optimizer counts: only cards whose review log
      // starts at their first review, and only reviews a day or more apart.
      const stats = FSRS.trainingStats(history);
      const predictionPoints = stats.reviewCount;
      const eligibleCards = stats.cardCount;
      const minPoints = FSRS.MIN_OPTIMIZE_POINTS;
      let totalLogs = 0;
      history.forEach(item => {
        if (item && Array.isArray(item.reviewLog)) totalLogs += item.reviewLog.length;
      });

      const countEl = document.getElementById('fsrs-review-count');
      if (countEl) countEl.textContent = predictionPoints.toLocaleString();

      const labelEl = document.getElementById('fsrs-review-count-label');
      if (labelEl) {
        labelEl.textContent = totalLogs !== predictionPoints
          ? `multi-day recall points (${totalLogs} total reviews)`
          : `multi-day recall points`;
      }

      const hintEl = document.getElementById('fsrs-status-hint');
      if (hintEl) {
        if (predictionPoints >= 1000) {
          hintEl.innerHTML = `<span style="color: var(--secondary-color); font-weight: 500;">✨ Great! You have ${predictionPoints.toLocaleString()} multi-day recall points across ${eligibleCards.toLocaleString()} cards. Ready for high-confidence optimization!</span>`;
        } else if (predictionPoints >= minPoints) {
          hintEl.textContent = `${predictionPoints} multi-day recall points available across ${eligibleCards} cards (${totalLogs} total logs). 1,000+ recommended for best personalization.`;
        } else if (totalLogs > 0) {
          hintEl.textContent = `Need at least ${minPoints} reviews on separate days to train your model (${predictionPoints} available from ${totalLogs} total reviews; 1,000+ recommended).`;
        } else {
          hintEl.textContent = `No flashcard reviews logged yet. Review cards across multiple days to train your personal model (1,000+ recommended).`;
        }
      }
    });

    renderFsrsParameters();
  });
}

function renderFsrsParameters() {
  const grid = document.getElementById('fsrs-params-grid');
  if (!grid) return;

  const weights = FSRS.getWeights();
  const defWeights = FSRS.getDefaultWeights();
  const descs = FSRS.WEIGHT_DESCRIPTIONS || [];

  grid.innerHTML = '';

  descs.forEach((d, idx) => {
    const val = weights[idx];
    const defVal = defWeights[idx];
    const isDiff = Math.abs(val - defVal) > 1e-4;

    const tile = document.createElement('div');
    tile.style.backgroundColor = 'var(--card-bg)';
    tile.style.border = isDiff ? '1px solid var(--secondary-color)' : '1px solid var(--border-color)';
    tile.style.borderRadius = '8px';
    tile.style.padding = '10px 14px';
    tile.style.display = 'flex';
    tile.style.flexDirection = 'column';
    tile.style.gap = '4px';

    tile.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: baseline;">
        <span style="font-size: 0.82em; font-weight: 600; color: var(--primary-color);">W[${idx}] • ${escapeHTML(d.key.toUpperCase())}</span>
        <span style="font-size: 0.72em; padding: 2px 6px; border-radius: 4px; background: var(--button-bg); color: var(--text-muted);">${escapeHTML(d.group)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 2px;">
        <span style="font-size: 0.88em; font-weight: 500; color: var(--text-color);">${escapeHTML(d.name)}</span>
        <span style="font-size: 1em; font-family: monospace; font-weight: 600; color: ${isDiff ? 'var(--secondary-color)' : 'var(--text-color)'};">${val.toFixed(4)}</span>
      </div>
      <div style="font-size: 0.76em; color: var(--text-muted); line-height: 1.35; margin-top: 2px;">
        ${escapeHTML(d.desc)}
      </div>
    `;

    grid.appendChild(tile);
  });
}

function handleOptimizeMemoryModel() {
  const optBtn = document.getElementById('fsrs-optimize-btn');
  const optBtnText = document.getElementById('fsrs-optimize-btn-text');
  const progressBanner = document.getElementById('fsrs-progress-banner');
  const progressBar = document.getElementById('fsrs-progress-bar');
  const progressPct = document.getElementById('fsrs-progress-pct');
  const progressLabel = document.getElementById('fsrs-progress-label');
  const resultBanner = document.getElementById('fsrs-result-banner');
  const resultDetails = document.getElementById('fsrs-result-details');

  if (optBtn) optBtn.disabled = true;
  if (optBtnText) optBtnText.textContent = 'Optimizing...';
  if (resultBanner) resultBanner.style.display = 'none';

  if (progressBanner) {
    progressBanner.style.display = 'block';
    if (progressBar) progressBar.style.width = '0%';
    if (progressPct) progressPct.textContent = '0%';
    if (progressLabel) progressLabel.textContent = 'Analyzing review log history...';
  }

  chrome.storage.local.get(['history'], (data) => {
    const history = data.history || [];

    function onComplete(result) {
      if (progressBanner) progressBanner.style.display = 'none';
      if (optBtn) optBtn.disabled = false;
      if (optBtnText) optBtnText.textContent = 'Optimize Memory Model';

      if (!result || !result.success) {
        updateStatus(result && result.error ? result.error : 'Optimization could not complete due to insufficient review data.', 'error');
        return;
      }

      const resultTitle = document.getElementById('fsrs-result-title');
      if (result.keptDefaults) {
        // The fitted weights did not predict the held-out reviews clearly
        // better than the defaults, so the defaults are the model to use.
        // This also clears weights saved by an earlier optimization.
        chrome.storage.sync.remove(['customFsrsWeights', 'customFsrsWeightsMeta'], () => {
          FSRS.setWeights(null);
          loadMemoryModelSettings();
          if (resultBanner && resultDetails) {
            if (resultTitle) resultTitle.textContent = 'Default model kept';
            resultBanner.style.display = 'block';
            resultDetails.innerHTML = `
              <div>Personalized parameters did not predict the <strong>${result.heldOutCount}</strong> reviews held out for checking clearly better than the defaults (log loss ${result.initialLoss} with defaults, ${result.optimizedLoss} personalized), so the default model stays active.</div>
              <div style="margin-top: 4px; font-size: 0.95em; color: var(--text-muted);">Try again after more reviews.</div>
            `;
          }
          updateStatus('Kept the default FSRS memory model.', 'success');
        });
        return;
      }

      // Save custom weights & metadata
      chrome.storage.sync.set({
        customFsrsWeights: result.weights,
        customFsrsWeightsMeta: {
          timestamp: Date.now(),
          initialLoss: result.initialLoss,
          optimizedLoss: result.optimizedLoss,
          initialRmse: result.initialRmse,
          optimizedRmse: result.optimizedRmse,
          lossReductionPercent: result.lossReductionPercent,
          reviewCount: result.reviewCount,
          cardCount: result.cardCount,
          durationMs: result.durationMs
        }
      }, () => {
        FSRS.setWeights(result.weights);
        loadMemoryModelSettings();

        if (resultBanner && resultDetails) {
          if (resultTitle) resultTitle.textContent = 'Optimization Successful!';
          resultBanner.style.display = 'block';
          // Every figure is measured on the held-out reviews, not the ones
          // the parameters were fitted to.
          resultDetails.innerHTML = `
            <div>Personalized <strong>21 FSRS parameters</strong> to your memory curve.</div>
            <div style="margin-top: 4px; display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.95em;">
              <span>📉 Error Reduction on held-out reviews: <strong style="color: var(--secondary-color);">${result.lossReductionPercent}%</strong></span>
              <span>📊 Log Loss: <strong>${result.initialLoss} → ${result.optimizedLoss}</strong></span>
              <span>📈 RMSE: <strong>${result.initialRmse} → ${result.optimizedRmse}</strong></span>
              <span>⏱ Analyzed: <strong>${result.reviewCount}</strong> review points (<strong>${result.heldOutCount}</strong> held out for checking) in <strong>${(result.durationMs / 1000).toFixed(2)}s</strong></span>
            </div>
          `;
        }

        updateStatus('FSRS memory model successfully optimized!', 'success');
      });
    }

    // Try Web Worker for non-blocking execution
    let workerLaunched = false;
    try {
      if (typeof Worker !== 'undefined') {
        const worker = new Worker('fsrs-optimizer.worker.js');
        workerLaunched = true;

        worker.onmessage = function (e) {
          const msg = e.data || {};
          if (msg.type === 'progress') {
            const p = msg.data || {};
            if (progressBar) progressBar.style.width = `${p.percent || 0}%`;
            if (progressPct) progressPct.textContent = `${p.percent || 0}%`;
            if (progressLabel) progressLabel.textContent = `Optimizing parameters (Loss: ${p.currentLoss ? p.currentLoss.toFixed(4) : '...'})`;
          } else if (msg.type === 'done') {
            worker.terminate();
            onComplete(msg.data);
          } else if (msg.type === 'error') {
            worker.terminate();
            onComplete({ success: false, error: msg.data && msg.data.error });
          }
        };

        worker.onerror = function (err) {
          console.warn('Worker error, falling back to sync optimizer:', err);
          worker.terminate();
          fallbackSync();
        };

        worker.postMessage({
          action: 'optimize',
          history: history,
          options: { epochs: 100, learningRate: 0.04 }
        });
      }
    } catch (e) {
      console.warn('Could not launch worker, using main thread optimizer:', e);
      workerLaunched = false;
    }

    if (!workerLaunched) {
      fallbackSync();
    }

    function fallbackSync() {
      setTimeout(() => {
        try {
          const result = FSRS.optimize(history, {
            epochs: 80,
            learningRate: 0.04,
            onProgress: (p) => {
              if (progressBar) progressBar.style.width = `${p.percent || 0}%`;
              if (progressPct) progressPct.textContent = `${p.percent || 0}%`;
            }
          });
          onComplete(result);
        } catch (err) {
          onComplete({ success: false, error: err.message });
        }
      }, 50);
    }
  });
}

function handleResetMemoryModel() {
  if (!confirm('Reset memory model back to standard global FSRS default weights?')) {
    return;
  }

  chrome.storage.sync.remove(['customFsrsWeights', 'customFsrsWeightsMeta'], () => {
    FSRS.setWeights(null);
    loadMemoryModelSettings();
    const resultBanner = document.getElementById('fsrs-result-banner');
    if (resultBanner) resultBanner.style.display = 'none';
    updateStatus('FSRS memory model reset to global defaults.', 'success');
  });
}

function initMemoryModelSection() {
  const toggleBtn = document.getElementById('fsrs-toggle-params-btn');
  const drawer = document.getElementById('fsrs-params-drawer');
  if (toggleBtn && drawer) {
    toggleBtn.addEventListener('click', () => {
      const isHidden = drawer.style.display === 'none' || !drawer.style.display;
      drawer.style.display = isHidden ? 'block' : 'none';
      toggleBtn.textContent = isHidden ? 'Hide Parameters' : 'View Parameters';
    });
  }

  const copyBtn = document.getElementById('fsrs-copy-weights-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const weights = FSRS.getWeights();
      navigator.clipboard.writeText(JSON.stringify(weights, null, 2)).then(() => {
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = orig; }, 1800);
      });
    });
  }

  const optBtn = document.getElementById('fsrs-optimize-btn');
  if (optBtn) {
    optBtn.addEventListener('click', handleOptimizeMemoryModel);
  }

  const resetBtn = document.getElementById('fsrs-reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', handleResetMemoryModel);
  }

  loadMemoryModelSettings();
}

// --- STT Settings ---
async function loadSTTSettings() {
  try {
    const [secretData, syncData] = await Promise.all([
      getSecretStorage(['sttApiKey', 'sttCustomHeaders']),
      new Promise(resolve => chrome.storage.sync.get({
        sttEngine: 'native',
        sttApiUrl: 'https://api.openai.com/v1/audio/transcriptions',
        sttModel: 'whisper-1',
        sttCustomFormData: ''
      }, resolve))
    ]);

    const engineSelect = document.getElementById('stt-engine-select');
    if (engineSelect) {
      engineSelect.value = syncData.sttEngine;
      engineSelect.dispatchEvent(new Event('change'));
    }
    const apiKeyInput = document.getElementById('stt-api-key');
    if (apiKeyInput) apiKeyInput.value = secretData.sttApiKey || '';

    const apiUrlInput = document.getElementById('stt-api-url');
    if (apiUrlInput) apiUrlInput.value = syncData.sttApiUrl || '';

    const modelInput = document.getElementById('stt-model');
    if (modelInput) modelInput.value = syncData.sttModel || '';
    
    const headersInput = document.getElementById('stt-custom-headers');
    if (headersInput) headersInput.value = secretData.sttCustomHeaders || '';

    const formDataInput = document.getElementById('stt-custom-formdata');
    if (formDataInput) formDataInput.value = syncData.sttCustomFormData || '';
  } catch (err) {
    console.error("Error loading STT settings:", err);
  }
}

async function saveSTTSettings(fromEl) {
  const engine = document.getElementById('stt-engine-select')?.value || 'native';
  const apiKey = document.getElementById('stt-api-key')?.value || '';
  const apiUrl = document.getElementById('stt-api-url')?.value || '';
  const model = document.getElementById('stt-model')?.value || '';
  const customHeaders = document.getElementById('stt-custom-headers')?.value || '';
  const customFormData = document.getElementById('stt-custom-formdata')?.value || '';

  // Basic JSON validation before saving
  try {
    if (customHeaders.trim()) JSON.parse(customHeaders);
    if (customFormData.trim()) JSON.parse(customFormData);
  } catch (e) {
    const statusEl = document.getElementById('stt-status');
    if (statusEl) {
      statusEl.textContent = 'Error: Invalid JSON format in Custom Headers or Form Data.';
      statusEl.style.color = '#d9534f';
      setTimeout(() => { statusEl.textContent = ''; }, 3000);
    }
    return; // Don't save if invalid JSON
  }

  try {
    await Promise.all([
      new Promise((resolve, reject) => {
        chrome.storage.sync.set({
          sttEngine: engine,
          sttApiUrl: apiUrl,
          sttModel: model,
          sttCustomFormData: customFormData
        }, () => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve();
        });
      }),
      setSecretStorage({
        sttApiKey: apiKey,
        sttCustomHeaders: customHeaders
      })
    ]);

    showSaved(fromEl || 'stt-engine-select');
  } catch (err) {
    console.error("Error saving STT settings:", err);
  }
}

// --- DIAGNOSTIC CONNECTION & SETUP TEST ---
function runDiagnosticTest(targetModelId = null) {
  const modelId = targetModelId || document.getElementById('model-select')?.value;
  executeDiagnosticCheck({ modelId });
}

function runFormDiagnosticTest() {
  const endpoint = document.getElementById('endpoint')?.value?.trim() || '';
  const modelName = document.getElementById('modelName')?.value?.trim() || '';

  if (!endpoint || !modelName) {
    alert("Please enter both an Endpoint URL and a Model Name to run the diagnostic test.");
    return;
  }

  const modelConfig = {
    name: document.getElementById('configName')?.value?.trim() || 'New Model',
    endpointUrl: endpoint,
    modelName: modelName,
    apiKey: document.getElementById('apiKey')?.value?.trim() || '',
    enableSearchGrounding: document.getElementById('enableSearchGrounding')?.checked || false
  };

  executeDiagnosticCheck({ modelConfig });
}

function executeDiagnosticCheck(requestData) {
  const resultsContainer = document.getElementById('test-setup-results');
  const runBtn = document.getElementById('run-test-setup-btn');
  const btnIcon = document.getElementById('test-btn-icon');
  const btnLabel = document.getElementById('test-btn-label');
  const formTestBtn = document.getElementById('test-form-model-btn');
  const summaryBox = document.getElementById('test-final-summary');

  if (!resultsContainer) return;

  resultsContainer.style.display = 'block';
  if (summaryBox) {
    summaryBox.style.display = 'none';
    summaryBox.className = 'test-summary-box';
  }

  // Reset steps to initial state
  const stepIds = ['config', 'reachability', 'auth', 'search'];
  stepIds.forEach(id => {
    const row = document.getElementById(`test-step-${id}`);
    if (row) {
      row.className = 'test-step-row running';
      const icon = row.querySelector('.test-step-icon');
      const detail = row.querySelector('.test-step-detail');
      if (icon) icon.innerHTML = optIcon('spinner', 1.1, 'oi-spin');
      if (detail) detail.textContent = 'Checking...';
    }
  });

  if (runBtn) {
    runBtn.disabled = true;
    if (btnIcon) btnIcon.innerHTML = optIcon('spinner', 1, 'oi-spin');
    if (btnLabel) btnLabel.textContent = 'Testing...';
  }
  if (formTestBtn) {
    formTestBtn.disabled = true;
    formTestBtn.innerHTML = `${optIcon('spinner', 1, 'oi-spin')} Testing...`;
  }

  chrome.runtime.sendMessage({
    type: "testConnection",
    ...requestData
  }, (response) => {
    if (runBtn) {
      runBtn.disabled = false;
      if (btnIcon) btnIcon.innerHTML = optIcon('play');
      if (btnLabel) btnLabel.textContent = 'Run Diagnostic Test';
    }
    if (formTestBtn) {
      formTestBtn.disabled = false;
      formTestBtn.innerHTML = `${optIcon('zap')} Test Inputs`;
    }

    if (chrome.runtime.lastError) {
      stepIds.forEach(id => {
        const row = document.getElementById(`test-step-${id}`);
        if (row) {
          row.className = 'test-step-row fail';
          const icon = row.querySelector('.test-step-icon');
          const detail = row.querySelector('.test-step-detail');
          if (icon) icon.innerHTML = `<span style="color: var(--danger-color);">${optIcon('xCircle', 1.1)}</span>`;
          if (detail) detail.textContent = `Extension error: ${chrome.runtime.lastError.message}`;
        }
      });
      return;
    }

    if (!response || !response.steps) {
      if (summaryBox) {
        summaryBox.style.display = 'flex';
        summaryBox.className = 'test-summary-box failure';
        summaryBox.innerHTML = `<span style="color: #F87171;">${optIcon('xCircle', 1.2)}</span><span>Failed to receive diagnostic test results from background worker.</span>`;
      }
      return;
    }

    // Reset all step rows from running state before rendering response
    stepIds.forEach(id => {
      const row = document.getElementById(`test-step-${id}`);
      if (row) {
        row.className = 'test-step-row pending';
        const icon = row.querySelector('.test-step-icon');
        const detail = row.querySelector('.test-step-detail');
        if (icon) icon.innerHTML = `<span style="color: var(--text-muted);">${optIcon('circle', 1.1)}</span>`;
        if (detail) detail.textContent = 'Skipped.';
      }
    });

    // Render each step from response
    response.steps.forEach(step => {
      const row = document.getElementById(`test-step-${step.id}`);
      if (row) {
        row.className = `test-step-row ${step.status}`;
        const icon = row.querySelector('.test-step-icon');
        const detail = row.querySelector('.test-step-detail');

        if (icon) {
          if (step.status === 'pass') icon.innerHTML = `<span style="color: var(--secondary-color);">${optIcon('checkCircle', 1.1)}</span>`;
          else if (step.status === 'fail') icon.innerHTML = `<span style="color: var(--danger-color);">${optIcon('xCircle', 1.1)}</span>`;
          else if (step.status === 'warn') icon.innerHTML = `<span style="color: #F59E0B;">${optIcon('alertTriangle', 1.1)}</span>`;
          else icon.innerHTML = `<span style="color: var(--text-muted);">${optIcon('circle', 1.1)}</span>`;
        }

        if (detail) {
          detail.textContent = step.message;

          // 1-Click Action Buttons for instant fixes
          if (step.id === 'config' && step.status === 'fail' && step.message.includes('No AI model is configured')) {
            const addBtn = document.createElement('button');
            addBtn.className = 'test-action-btn';
            addBtn.innerHTML = `${optIcon('plus', 0.9)} Add Model Configuration`;
            addBtn.style.cssText = 'margin-top: 8px; background-color: var(--secondary-color); padding: 6px 14px; font-size: 0.88em; font-weight: 600; border-radius: 6px; border: none; color: #fff; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;';
            addBtn.onclick = () => {
              showModelForm(false);
              document.getElementById('model-form-container')?.scrollIntoView({ behavior: 'smooth' });
            };
            detail.appendChild(document.createElement('br'));
            detail.appendChild(addBtn);
          } else if (step.id === 'auth' && step.status === 'fail') {
            const editBtn = document.createElement('button');
            editBtn.className = 'test-action-btn';
            editBtn.innerHTML = `${optIcon('edit', 0.9)} Edit Model & API Key`;
            editBtn.style.cssText = 'margin-top: 8px; background-color: var(--primary-color); padding: 6px 14px; font-size: 0.88em; font-weight: 600; border-radius: 6px; border: none; color: #fff; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;';
            editBtn.onclick = () => {
              editSelectedModel();
              document.getElementById('model-form-container')?.scrollIntoView({ behavior: 'smooth' });
            };
            detail.appendChild(document.createElement('br'));
            detail.appendChild(editBtn);
          } else if (step.id === 'search' && step.status === 'warn') {
            const tavilyBtn = document.createElement('button');
            tavilyBtn.className = 'test-action-btn';
            tavilyBtn.innerHTML = `${optIcon('key', 0.9)} Open Search API Settings`;
            tavilyBtn.style.cssText = 'margin-top: 8px; background-color: #F59E0B; padding: 6px 14px; font-size: 0.88em; font-weight: 600; border-radius: 6px; border: none; color: #000; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;';
            tavilyBtn.onclick = () => {
              const searchSection = document.getElementById('search-api-container');
              if (searchSection) {
                searchSection.scrollIntoView({ behavior: 'smooth' });
                document.getElementById('tavily-api-key')?.focus();
              }
            };
            detail.appendChild(document.createElement('br'));
            detail.appendChild(tavilyBtn);
          }
        }
      }
    });

    // Render final summary
    if (summaryBox) {
      summaryBox.style.display = 'flex';
      if (response.success) {
        summaryBox.className = 'test-summary-box success';
        summaryBox.innerHTML = `<span>${optIcon('checkCircle', 1.2)}</span><span>${escapeHTML(response.summary || 'All checks passed!')}</span>`;
        // A full pass completes onboarding step 2
        chrome.storage.local.set({ onboardingTestPassed: true }, refreshOnboarding);
      } else {
        summaryBox.className = 'test-summary-box failure';
        summaryBox.innerHTML = `<span>${optIcon('xCircle', 1.2)}</span><span>${escapeHTML(response.summary || 'One or more diagnostic checks failed.')}</span>`;
      }
    }
  });
}

// --- ONBOARDING CHECKLIST & SHORTCUT CARD ---
function setOnboardingStep(stepEl, done) {
  if (!stepEl) return;
  stepEl.classList.toggle('done', done);
  const icon = stepEl.querySelector('.onboarding-step-icon');
  if (icon) {
    icon.innerHTML = done
      ? `<span style="color: var(--secondary-color);">${optIcon('checkCircle', 1.1)}</span>`
      : optIcon('circle', 1.1);
  }
}

function refreshOnboarding() {
  const card = document.getElementById('onboarding-card');
  if (!card) return;
  chrome.storage.local.get(['onboardingDismissed', 'onboardingTestPassed', 'history'], (local) => {
    getSecretStorage(['models']).then((secretData) => {
      const steps = [
        (secretData.models || []).length > 0,
        !!local.onboardingTestPassed,
        Array.isArray(local.history) && local.history.length > 0
      ];
      const complete = steps.every(Boolean);
      if (local.onboardingDismissed || complete) {
        card.style.display = 'none';
        // A finished checklist collapses away permanently
        if (complete && !local.onboardingDismissed) {
          chrome.storage.local.set({ onboardingDismissed: true });
        }
        return;
      }
      card.style.display = 'block';
      steps.forEach((done, i) => {
        setOnboardingStep(document.getElementById(`onboarding-step-${i + 1}`), done);
      });
    });
  });
}

function initShortcutCard() {
  // Show the real binding — the user may have remapped it in chrome://extensions/shortcuts
  const kbds = document.querySelectorAll('.popup-shortcut');
  if (!kbds.length) return;
  const clause = document.getElementById('onboarding-shortcut-clause');
  const setBtn = document.getElementById('onboarding-set-shortcut-btn');
  if (chrome.commands && chrome.commands.getAll) {
    chrome.commands.getAll((cmds) => {
      const cmd = (cmds || []).find(c => c.name === 'trigger-popup');
      const shortcut = (cmd && cmd.shortcut) || '';
      kbds.forEach(k => { k.textContent = shortcut || 'Not set'; });
      // Onboarding step 3 never shows a confusing "Not set" — the keyboard
      // clause disappears and a "Set popup shortcut" button takes its place.
      if (clause) clause.style.display = shortcut ? '' : 'none';
      if (setBtn) setBtn.style.display = shortcut ? 'none' : '';
    });
  }
}

function openInNewTab(url) {
  if (chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url });
  else window.open(url, '_blank');
}

function isNewerVersion(latest, current) {
  const a = String(latest).split('.').map(Number);
  const b = String(current).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

function renderUpdateHint(el, current, latest) {
  if (!latest || !isNewerVersion(latest, current)) return;
  const storeUrl = `https://chromewebstore.google.com/detail/${chrome.runtime.id}`;
  const link = document.createElement('a');
  link.href = storeUrl;
  link.textContent = `${latest} available`;
  link.title = 'A newer version is on the Chrome Web Store — click to open it';
  link.style.cssText = 'color: var(--primary-color); text-decoration: none; font-weight: 600;';
  link.addEventListener('click', (e) => {
    e.preventDefault();
    openInNewTab(storeUrl);
  });
  el.appendChild(document.createTextNode(' · '));
  el.appendChild(link);
}

function initBrandVersion() {
  const el = document.getElementById('tab-brand-version');
  if (!el) return;
  const current = chrome.runtime.getManifest().version || '';
  if (current) el.textContent = `v${current}`;

  // Optional nudge: check the Web Store for a newer build. Cached for a day;
  // every failure path (offline, unpacked install, changed store markup) stays
  // silent so the sidebar only ever shows the local version.
  chrome.storage.local.get(['latestVersionCheck'], (data) => {
    const cached = data.latestVersionCheck || {};
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    if (cached.at && now - cached.at < DAY && cached.latest !== undefined) {
      renderUpdateHint(el, current, cached.latest);
      return;
    }
    fetch(`https://chromewebstore.google.com/detail/${chrome.runtime.id}`)
      .then(r => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(html => {
        // Store markup drifts; try the locale-independent escaped-manifest JSON
        // first, then the rendered "Version" details row, then legacy itemprop.
        const m = html.match(/\\\"version\\\"\s*:\s*\\\"([\d.]+)\\\"/)
          || html.match(/>Version<\/div>\s*<div[^>]*>\s*([\d.]+)</)
          || html.match(/"version"\s*:\s*"([\d.]+)"/)
          || html.match(/itemprop="version"[^>]*>\s*([\d.]+)/);
        const latest = m ? m[1] : null;
        chrome.storage.local.set({ latestVersionCheck: { at: now, latest } });
        renderUpdateHint(el, current, latest);
      })
      .catch(() => { /* stay quiet — the store check is best-effort */ });
  });
}

function openShortcutsPage() {
  openInNewTab('chrome://extensions/shortcuts');
}

function resetAllSettings() {
  const ok = confirm(
    'Reset EVERYTHING to a fresh install?\n\n' +
    'This permanently erases your models and API keys, custom prompts, vocabulary history and word lists, ' +
    'flashcard progress, and all other settings (Anki, TTS/STT, PDF, backup schedule).\n\n' +
    'Export a backup first if you might want anything back — this cannot be undone.'
  );
  if (!ok) return;
  Promise.all([
    new Promise(resolve => chrome.storage.sync.clear(() => resolve())),
    new Promise(resolve => chrome.storage.local.clear(() => resolve()))
  ]).then(() => {
    // Fresh install means fresh theme mirrors too: otherwise the next
    // viewer open first-paints from a pre-reset localStorage mirror
    // before its async correction lands.
    wipeThemeMirrors({ includeGlobal: true });
    // Fresh state: reload so every loader re-runs against empty storage
    location.reload();
  });
}

// --- SUPPORT & DIAGNOSTIC HELPERS ---
function loadSupportDiagnosticInfo() {
  const manifest = chrome.runtime.getManifest();
  const version = manifest?.version || '8.0';
  const diagExtVer = document.getElementById('diag-ext-version');
  if (diagExtVer) diagExtVer.textContent = `v${version}`;

  // Browser detection
  const ua = navigator.userAgent;
  let browserStr = 'Chrome';
  if (ua.includes('Edg/')) {
    const match = ua.match(/Edg\/([\d.]+)/);
    browserStr = match ? `Edge ${match[1].split('.')[0]}` : 'Microsoft Edge';
  } else if (ua.includes('Brave/')) {
    browserStr = 'Brave';
  } else if (ua.includes('OPR/') || ua.includes('Opera/')) {
    browserStr = 'Opera';
  } else {
    const match = ua.match(/Chrome\/([\d.]+)/);
    browserStr = match ? `Chrome ${match[1].split('.')[0]}` : 'Chromium';
  }
  const diagBrowser = document.getElementById('diag-browser-version');
  if (diagBrowser) diagBrowser.textContent = browserStr;

  // OS detection
  let osStr = 'Unknown OS';
  if (ua.includes('Win')) osStr = 'Windows';
  else if (ua.includes('Mac')) osStr = 'macOS';
  else if (ua.includes('Linux')) osStr = 'Linux';
  else if (ua.includes('CrOS')) osStr = 'ChromeOS';
  const diagOs = document.getElementById('diag-os-platform');
  if (diagOs) diagOs.textContent = osStr;

  // Active Model & Setup Status
  getSecretStorage(['models', 'defaultModelId', 'tavilyApiKey']).then((data) => {
    const models = data.models || [];
    const defaultModelId = data.defaultModelId;
    const activeModel = models.find(m => m.id === defaultModelId) || (models.length > 0 ? models[0] : null);

    const diagModel = document.getElementById('diag-active-model');
    const diagStatus = document.getElementById('diag-setup-status');

    if (activeModel) {
      if (diagModel) diagModel.textContent = activeModel.name || activeModel.modelName;
      if (diagStatus) {
        diagStatus.innerHTML = `Configured ${optIcon('check')}`;
        diagStatus.style.color = 'var(--secondary-color)';
      }
    } else {
      if (diagModel) diagModel.textContent = 'None';
      if (diagStatus) {
        diagStatus.innerHTML = `Needs Setup ${optIcon('alertTriangle')}`;
        diagStatus.style.color = '#F59E0B';
      }
    }
  });
}

function copyDiagnosticInfo() {
  const manifest = chrome.runtime.getManifest();
  const version = manifest?.version || '8.0';
  const browser = document.getElementById('diag-browser-version')?.textContent || 'Chrome';
  const os = document.getElementById('diag-os-platform')?.textContent || 'Windows';
  const model = document.getElementById('diag-active-model')?.textContent || 'None';
  const status = document.getElementById('diag-setup-status')?.textContent || 'Unknown';

  getSecretStorage(['models', 'defaultModelId', 'tavilyApiKey']).then((data) => {
    const models = data.models || [];
    const activeModel = models.find(m => m.id === data.defaultModelId) || (models.length > 0 ? models[0] : null);
    let endpointHost = 'None';
    if (activeModel?.endpointUrl) {
      try {
        endpointHost = new URL(activeModel.endpointUrl).hostname;
      } catch (e) {
        endpointHost = 'Invalid URL';
      }
    }

    const diagText = [
      '### Infopedia Diagnostic Information',
      `- **Extension Version:** v${version}`,
      `- **Browser:** ${browser}`,
      `- **Operating System:** ${os}`,
      `- **Configured Model:** ${model}`,
      `- **Endpoint Host:** ${endpointHost}`,
      `- **Search Grounding:** ${activeModel?.enableSearchGrounding ? 'Enabled' : 'Disabled'}`,
      `- **Status:** ${status}`,
      `- **Date:** ${new Date().toUTCString()}`
    ].join('\n');

    navigator.clipboard.writeText(diagText).then(() => {
      const copyStatus = document.getElementById('copy-diag-status');
      if (copyStatus) {
        copyStatus.innerHTML = `${optIcon('check')} Diagnostic info copied to clipboard! You can paste it into an email or issue.`;
        setTimeout(() => { copyStatus.textContent = ''; }, 4000);
      }
    }).catch((err) => {
      console.error('Failed to copy diagnostics:', err);
      prompt('Could not copy automatically. You can copy the diagnostic info below:', diagText);
    });
  });
}
