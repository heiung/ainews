import {
  DEFAULT_SOURCE_PACKS,
  DEMO_BRIEFING,
  SCAN_DEPTHS,
  TIMEFRAMES,
} from './config.js';
import {
  askStoryDeepStream,
  checkServerCapabilities,
  computeTimeWindow,
  generateBriefing,
  importArchiveBackupOnServer,
  searchArchiveOnServer,
} from './gemini.js';
import { renderMarkdown } from './markdown.js';
import { buildNewspaperHtml } from './newspaper.js';
import {
  DEFAULT_PANEL_WIDTHS,
  addHistoryItem,
  applyImportedStoreSnapshot,
  clearBookmarks,
  getAllStoryQaThreads,
  getBookmarks,
  getHandles,
  getHistory,
  getLocalStoreStatus,
  getPanelWidths,
  getSelection,
  getSettings,
  getStoryQaForBriefing,
  getStoryQaMetaForBriefing,
  getTopics,
  hydrateStoreFromServer,
  isBookmarked,
  removeBookmark,
  removeHistoryWithUndo,
  resetHandles,
  resetTopics,
  restoreBookmarks,
  saveHandles,
  savePanelWidths,
  saveSelection,
  saveSettings,
  saveStoryQaThread,
  saveTopics,
  toggleBookmark,
} from './storage.js';

const state = {
  settings: getSettings(),
  topics: getTopics(),
  handles: getHandles(),
  selection: getSelection(),
  history: getHistory(),
  bookmarks: getBookmarks(),
  localStoreStatus: getLocalStoreStatus(),
  capabilities: {
    hasFeedsBackend: false,
    hasAgyCli: false,
    hasAgyAsk: false,
    hasPdfExport: false,
    hasFostaProxy: false,
    hasXReader: false,
    hasStreaming: false,
    hasArticleReader: false,
    hasLocalStore: false,
    hasFeedCache: false,
  },
  capabilitiesChecked: false,
  currentBriefing: null,
  lastRenderedBriefingId: null,
  activeView: 'briefing',
  briefingIndexTab: 'toc',
  briefingIndexExpanded: false,
  storyAskControllers: new Map(),
  qaDrawerOpen: false,
  qaSubTab: 'chat',
  activeQaThread: null,
  qaStoryRegistry: new Map(),
  qaPendingThreadKey: null,
  qaLastTriggerEl: null,
  mobileFiltersOpen: false,
  desktopRailCollapsed: false,
  panelWidths: getPanelWidths(),
  isLoading: false,
  loadingStartTime: 0,
  loadingTimerId: null,
  loadingStreamText: '',
  loadingStreamQueries: [],
  serverSearchTimerId: null,
  serverSearchSeq: 0,
  abortController: null,
  deferredInstallPrompt: null,
  lastFocusedEl: null,
  briefingEnterTimerId: null,
};

const modalCloseTimers = new WeakMap();

const els = {};

function cacheElements() {
  const ids = [
    'apiStatusBtn',
    'apiStatusDot',
    'apiStatusText',
    'themeToggleBtn',
    'installAppBtn',
    'openSettingsBtn',
    'topicsCountBadge',
    'topicsList',
    'selectAiTopicsBtn',
    'selectAllTopicsBtn',
    'clearTopicsBtn',
    'toggleAddTopicBtn',
    'addTopicForm',
    'newTopicLabel',
    'newTopicHint',
    'saveNewTopicBtn',
    'cancelNewTopicBtn',
    'resetTopicsBtn',
    'timeframeGroup',
    'customTimeframePanel',
    'customTfModeRelativeBtn',
    'customTfModeRangeBtn',
    'customTfRelativeRow',
    'customTfRangeRow',
    'customTfAmount',
    'customTfDecrease',
    'customTfIncrease',
    'customTfUnit',
    'customTfFromDate',
    'customTfToDate',
    'customTfPreview',
    'customTfError',
    'scanDepthGroup',
    'scanDepthCaption',
    'customFocusInput',
    'includeHandlesToggle',
    'handlesCountBadge',
    'handlesList',
    'newHandleInput',
    'addHandleBtn',
    'resetHandlesBtn',
    'activeModeHint',
    'fetchBriefingBtn',
    'cancelFetchBtn',
    'previewDemoBtn',
    'loadingBanner',
    'loadingTitle',
    'loadingElapsed',
    'errorBanner',
    'errorText',
    'tabBriefingBtn',
    'tabHistoryBtn',
    'historyCountBadge',
    'briefingPanel',
    'historyPanel',
    'emptyState',
    'briefingView',
    'briefingGallery',
    'briefingBody',
    'sourcesSection',
    'sourcesCount',
    'sourcesList',
    'queriesSection',
    'queriesList',
    'downloadMarkdownBtn',
    'historyList',
    'clearHistoryBtn',
    'settingsModal',
    'closeSettingsBtn',
    'antigravityEngineCard',
    'agyAvailabilityBadge',
    'saveSettingsBtn',
    'settingsStatusMsg',
    'installModal',
    'closeInstallBtn',
    'installPromptTriggerBtn',
    'toastContainer',
    'mobileQuickBar',
    'controlsColumn',
    'mobileFilterSummary',
    'toggleMobileFiltersBtn',
    'mobileFetchBtn',
    'sourcePacksCountBadge',
    'sourcePacksAllBtn',
    'sourcePacksMinimalBtn',
    'sourcePacksList',
    'pinnedXInput',
    'briefingIndex',
    'briefingIndexTabToc',
    'briefingIndexTabSources',
    'briefingIndexTocCount',
    'briefingIndexSourcesCount',
    'briefingIndexToggleBtn',
    'briefingIndexToggleLabel',
    'briefingIndexBody',
    'briefingSourceStats',
    'briefingToc',
    'sourcesFilterInput',
    'historyFilterInput',
    'xBearerTokenInput',
    'toggleXBearerBtn',
    'xRssBridgeUrlInput',
    'tabBookmarksBtn',
    'bookmarksCountBadge',
    'bookmarksPanel',
    'clearBookmarksBtn',
    'bookmarksFilterInput',
    'bookmarksList',
    'historySearchMeta',
    'bypassFeedCacheToggle',
    'dataBackupBox',
    'localStoreStatusText',
    'exportStoreBtn',
    'importStoreBtn',
    'importStoreFileInput',
    'toggleDesktopRailBtn',
    'emptyFetchBtn',
    'emptyDemoBtn',
    'briefingHeroKicker',
    'briefingLeadDeck',
    'briefingHighlights',
    'briefingHighlightsCount',
    'briefingHighlightsGrid',
    'briefingFooterBand',
    'briefingFooterMeta',
    'footerExportPdfBtn',
    'footerRefreshBtn',
    'openQaDrawerBtn',
    'qaHeaderBadge',
    'qaDrawerBackdrop',
    'qaDrawer',
    'qaSubTabChatBtn',
    'qaSubTabListBtn',
    'qaListCountBadge',
    'closeQaDrawerBtn',
    'qaChatPane',
    'qaContextBanner',
    'qaContextStory',
    'qaContextThumbWrap',
    'qaContextThumb',
    'qaContextTitle',
    'qaContextExcerpt',
    'qaChatScroll',
    'qaEmptyStoryPrompt',
    'qaEmptyOpenListBtn',
    'qaStoryPreviewCard',
    'qaStoryPreviewText',
    'qaQuickChips',
    'qaMessagesList',
    'qaArticleNote',
    'qaStreamingBubble',
    'qaLoadingRow',
    'qaLoadingText',
    'qaErrorBox',
    'qaComposerForm',
    'qaArticleOptRow',
    'qaFullArticleToggle',
    'qaInput',
    'qaSubmitBtn',
    'qaListPane',
    'qaThreadsSearchInput',
    'qaThreadsListMeta',
    'qaThreadsList',
    'leftRailResizer',
    'qaDrawerResizer',
  ];
  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
}

const isNativeDesktopApp = () => /\bAINewsDesktop\//.test(navigator.userAgent);

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F0E' : '#FFFFFF');
  }
  if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
    try {
      window.chrome.webview.postMessage(JSON.stringify({ type: 'theme', theme }));
    } catch {}
  }
  if (els.themeToggleBtn) {
    els.themeToggleBtn.setAttribute(
      'aria-label',
      theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
    );
    els.themeToggleBtn.setAttribute(
      'title',
      theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'
    );
  }
}

const TOAST_ICONS = {
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
  success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
  warn: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
  error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
};

function dismissToast(toast) {
  if (!toast || toast.dataset.dismissing === '1') return;
  toast.dataset.dismissing = '1';
  if (typeof toast._cleanupToast === 'function') {
    toast._cleanupToast();
  }
  toast.classList.add('toast--leaving');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.setTimeout(() => toast.remove(), reduced ? 170 : 250);
}

function showToast(message, variant = 'info', options = {}) {
  if (!els.toastContainer) return;
  const { duration = 3600, actionLabel = '', onAction = null } = options || {};

  // On small screens leave room for undo actions and warnings.
  if (window.innerWidth <= 640) {
    for (const old of els.toastContainer.querySelectorAll('.toast--info, .toast--success')) {
      if (old.querySelector('.toast-action-btn') || old.contains(document.activeElement)) continue;
      old._cleanupToast?.();
      old.remove();
    }
  }

  while (els.toastContainer.children.length >= 4) {
    // Normal dismissal waits for the exit animation, but the queue must shrink now.
    const oldest = els.toastContainer.firstElementChild;
    oldest._cleanupToast?.();
    oldest.remove();
  }

  const toast = document.createElement('div');
  toast.className = `toast toast--${variant}`;
  toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');

  const iconEl = document.createElement('span');
  iconEl.className = 'toast-icon';
  iconEl.setAttribute('aria-hidden', 'true');
  iconEl.innerHTML = TOAST_ICONS[variant] || TOAST_ICONS.info;

  const msgEl = document.createElement('span');
  msgEl.className = 'toast-message';
  msgEl.textContent = message;

  toast.appendChild(iconEl);
  toast.appendChild(msgEl);

  if (actionLabel && typeof onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action-btn';
    actionBtn.textContent = actionLabel;
    let acted = false;
    actionBtn.addEventListener('click', () => {
      if (acted) return;
      acted = true;
      onAction();
      dismissToast(toast);
    });
    toast.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close-btn';
  closeBtn.setAttribute('aria-label', 'Đóng thông báo');
  closeBtn.title = 'Đóng';
  closeBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  closeBtn.addEventListener('click', () => dismissToast(toast));
  toast.appendChild(closeBtn);

  els.toastContainer.appendChild(toast);

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      if (toast.isConnected && toast.dataset.dismissing !== '1') {
        toast.dataset.mounted = 'true';
      }
    });
  });

  let remainingMs = duration;
  let timerId = null;
  let lastStartedAt = Date.now();
  let isPaused = false;

  const startTimer = () => {
    if (timerId !== null || toast.dataset.dismissing === '1' || remainingMs <= 0) return;
    if (document.visibilityState === 'hidden') return;
    lastStartedAt = Date.now();
    timerId = window.setTimeout(() => {
      timerId = null;
      dismissToast(toast);
    }, remainingMs);
  };

  const pauseTimer = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
      remainingMs = Math.max(400, remainingMs - (Date.now() - lastStartedAt));
    }
    isPaused = true;
  };

  const resumeTimer = () => {
    isPaused = false;
    if (document.visibilityState === 'visible') {
      startTimer();
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
        remainingMs = Math.max(400, remainingMs - (Date.now() - lastStartedAt));
      }
    } else if (!isPaused) {
      startTimer();
    }
  };

  toast.addEventListener('pointerenter', pauseTimer);
  toast.addEventListener('pointerleave', resumeTimer);
  toast.addEventListener('focusin', pauseTimer);
  toast.addEventListener('focusout', (e) => {
    if (!toast.contains(e.relatedTarget)) {
      resumeTimer();
    }
  });
  document.addEventListener('visibilitychange', onVisibilityChange);

  toast._cleanupToast = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };

  startTimer();
}

function formatDateTime(isoString) {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function renderApiStatus() {
  const ready = Boolean(state.capabilities.hasAgyCli);
  const missing = state.capabilitiesChecked && !ready;

  if (els.activeModeHint) {
    els.activeModeHint.textContent = !state.capabilitiesChecked
      ? 'Đang kiểm tra Antigravity…'
      : missing ? 'Thiếu Antigravity trên máy' : 'Antigravity · Gemini Helium (Medium)';
    els.activeModeHint.classList.toggle('active-mode-hint--ready', ready);
    els.activeModeHint.classList.toggle('active-mode-hint--warn', missing);
  }
}

function renderCapabilitiesBadge() {
  if (!els.agyAvailabilityBadge) return;
  if (!state.capabilitiesChecked) {
    els.agyAvailabilityBadge.textContent = 'Đang kiểm tra…';
    els.agyAvailabilityBadge.className = 'mode-note';
    return;
  }
  if (state.capabilities.hasAgyCli) {
    els.agyAvailabilityBadge.textContent = 'Sẵn sàng · Helium Medium';
    els.agyAvailabilityBadge.className = 'mode-note mode-note--accent';
  } else {
    els.agyAvailabilityBadge.textContent = 'Chưa tìm thấy trên máy';
    els.agyAvailabilityBadge.className = 'mode-note mode-note--warn';
  }
}

function syncTopicsSelection() {
  const selected = new Set(state.selection.selectedTopicIds);
  if (els.topicsCountBadge) {
    els.topicsCountBadge.textContent = `${selected.size}/${state.topics.length}`;
  }
  for (const wrapper of els.topicsList.children) {
    const btn = wrapper.querySelector('.topic-chip');
    const id = btn?.dataset.topicId;
    if (!id) continue;
    const isSelected = selected.has(id);
    wrapper.classList.toggle('topic-item--selected', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  }
  updateMobileFilterSummary();
}

function renderTopics(forceRebuild = false) {
  if (!forceRebuild && els.topicsList.children.length === state.topics.length) {
    syncTopicsSelection();
    return;
  }

  const selected = new Set(state.selection.selectedTopicIds);
  els.topicsList.innerHTML = '';

  for (const topic of state.topics) {
    const isSelected = selected.has(topic.id);
    const wrapper = document.createElement('div');
    wrapper.className = `topic-item ${isSelected ? 'topic-item--selected' : ''}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'topic-chip';
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.dataset.topicId = topic.id;

    const checkSpan = document.createElement('span');
    checkSpan.className = 'topic-check';
    checkSpan.setAttribute('aria-hidden', 'true');
    checkSpan.innerHTML =
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

    const textWrap = document.createElement('span');
    textWrap.className = 'topic-text';

    const titleEl = document.createElement('span');
    titleEl.className = 'topic-label';
    titleEl.textContent = topic.label;

    const descText = topic.description || topic.queryHint || '';
    if (descText) {
      btn.title = descText;
    }

    textWrap.appendChild(titleEl);

    btn.appendChild(checkSpan);
    btn.appendChild(textWrap);
    btn.addEventListener('click', () => toggleTopic(topic.id));

    wrapper.appendChild(btn);

    if (topic.isCustom) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'topic-remove-btn';
      delBtn.setAttribute('aria-label', `Xóa chủ đề ${topic.label}`);
      delBtn.title = `Xóa chủ đề ${topic.label}`;
      delBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeCustomTopic(topic.id);
      });
      wrapper.appendChild(delBtn);
    }

    els.topicsList.appendChild(wrapper);
  }
  syncTopicsSelection();
}

function toggleTopic(topicId) {
  const current = new Set(state.selection.selectedTopicIds);
  if (current.has(topicId)) {
    current.delete(topicId);
  } else {
    current.add(topicId);
  }
  state.selection = saveSelection({ selectedTopicIds: Array.from(current) });
  syncTopicsSelection();
}

function removeCustomTopic(topicId) {
  state.topics = saveTopics(state.topics.filter((t) => t.id !== topicId));
  state.selection = saveSelection({
    selectedTopicIds: state.selection.selectedTopicIds.filter((id) => id !== topicId),
  });
  renderTopics(true);
  showToast('Đã xóa chủ đề tùy chỉnh.');
}

function renderTimeframes() {
  if (els.timeframeGroup.children.length !== TIMEFRAMES.length) {
    els.timeframeGroup.innerHTML = '';
    for (const tf of TIMEFRAMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'timeframe-pill';
      btn.dataset.tfId = tf.id;
      btn.textContent = tf.pillLabel || tf.shortLabel;
      btn.title = tf.label;
      btn.setAttribute('aria-label', tf.label);
      btn.addEventListener('click', () => {
        state.selection = saveSelection({ timeframeId: tf.id });
        renderTimeframes();
      });
      els.timeframeGroup.appendChild(btn);
    }
  }

  for (const btn of els.timeframeGroup.children) {
    const active = state.selection.timeframeId === btn.dataset.tfId;
    btn.classList.toggle('timeframe-pill--active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  renderCustomTimeframePanel();
  updateMobileFilterSummary();
}

function validateCustomTimeframe() {
  if (state.selection.timeframeId !== 'custom') return '';
  const ctf = state.selection.customTimeframe;
  if (!ctf) return '';
  if (ctf.mode === 'relative') {
    const amt = Number(els.customTfAmount.value);
    const maxAmt = ctf.unit === 'hours' ? 720 : 365;
    if (!Number.isInteger(amt) || amt < 1 || amt > maxAmt) {
      return `Vui lòng nhập số nguyên từ 1 đến ${maxAmt}.`;
    }
    return '';
  }
  const fromDate = els.customTfFromDate.value;
  const toDate = els.customTfToDate.value;
  if (!fromDate || !toDate) {
    return 'Vui lòng chọn đầy đủ Từ ngày và Đến ngày.';
  }
  if (fromDate > toDate) {
    return '“Từ ngày” không được lớn hơn “Đến ngày”.';
  }
  return '';
}

function renderCustomTimeframePanel({ editing = false } = {}) {
  if (!els.customTimeframePanel) return;
  const isCustom = state.selection.timeframeId === 'custom';
  els.customTimeframePanel.hidden = !isCustom;
  if (!isCustom) return;

  const ctf = state.selection.customTimeframe;
  const isRange = ctf.mode === 'range';

  els.customTfModeRelativeBtn.setAttribute('aria-pressed', String(!isRange));
  els.customTfModeRangeBtn.setAttribute('aria-pressed', String(isRange));

  els.customTfRelativeRow.hidden = isRange;
  els.customTfRangeRow.hidden = !isRange;

  if (!editing) {
    els.customTfAmount.value = String(ctf.amount);
    els.customTfFromDate.value = ctf.fromDate;
    els.customTfToDate.value = ctf.toDate;
  }
  els.customTfAmount.max = ctf.unit === 'hours' ? '720' : '365';
  const amount = els.customTfAmount.valueAsNumber;
  els.customTfDecrease.disabled = amount <= 1;
  els.customTfIncrease.disabled = amount >= Number(els.customTfAmount.max);
  els.customTfUnit.value = ctf.unit;

  const errMsg = validateCustomTimeframe();
  els.customTfError.textContent = errMsg;
  els.customTfError.hidden = !errMsg;
  const isInvalid = Boolean(errMsg);
  els.customTfAmount.setAttribute('aria-invalid', String(isInvalid && ctf.mode === 'relative'));
  els.customTfFromDate.setAttribute('aria-invalid', String(isInvalid && ctf.mode === 'range'));
  els.customTfToDate.setAttribute('aria-invalid', String(isInvalid && ctf.mode === 'range'));

  if (errMsg) {
    els.customTfPreview.hidden = true;
  } else {
    const win = computeTimeWindow('custom', ctf);
    if (isRange) {
      els.customTfPreview.textContent = win.timeframe.days + ' ngày · Giờ Việt Nam';
    } else {
      const start = new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit',
        ...(ctf.unit === 'hours' ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
      }).format(win.start);
      els.customTfPreview.textContent = win.timeframe.label + ' · từ ' + start;
    }
    els.customTfPreview.hidden = false;
  }
}

function renderScanDepths({ instant = false } = {}) {
  if (!els.scanDepthGroup) return;
  const activeId = state.selection.scanDepth || 'deep';

  if (els.scanDepthGroup.children.length !== SCAN_DEPTHS.length) {
    els.scanDepthGroup.innerHTML = '';
    for (const depth of SCAN_DEPTHS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scan-depth-btn';
      btn.dataset.depthId = depth.id;
      btn.title = depth.desc;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'scan-depth-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML =
        depth.id === 'standard'
          ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>'
          : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>';

      const titleEl = document.createElement('span');
      titleEl.className = 'scan-depth-title';
      titleEl.textContent = depth.id === 'standard' ? 'Nhanh gọn' : 'Quét rộng & sâu';

      btn.appendChild(iconWrap);
      btn.appendChild(titleEl);
      btn.addEventListener('click', () => {
        state.selection = saveSelection({ scanDepth: depth.id });
        renderScanDepths();
      });
      els.scanDepthGroup.appendChild(btn);
    }
  }

  els.scanDepthGroup.dataset.instant = instant ? 'true' : 'false';
  els.scanDepthGroup.dataset.activeIndex = activeId === 'deep' ? '1' : '0';
  for (const btn of els.scanDepthGroup.children) {
    const active = activeId === btn.dataset.depthId;
    btn.classList.toggle('scan-depth-btn--active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  if (els.scanDepthCaption) {
    els.scanDepthCaption.textContent =
      activeId === 'standard' ? '2–4 tin chính mỗi mục' : 'Toàn diện, kèm báo lớn & X';
  }
  updateMobileFilterSummary();
}

const SOURCE_PACK_META = new Map(DEFAULT_SOURCE_PACKS.map((p) => [p.id, p]));

function updateMobileFilterSummary() {
  if (!els.mobileFilterSummary) return;
  const topicsCount = state.selection.selectedTopicIds.length;
  const tfObj = TIMEFRAMES.find((t) => t.id === state.selection.timeframeId);
  const custom = state.selection.customTimeframe;
  const tfLabel = tfObj?.id === 'custom' && custom.mode === 'relative' && !els.customTfPreview.hidden
    ? `${custom.amount}${custom.unit === 'hours' ? 'h' : ' ngày'}`
    : tfObj?.shortLabel || '24h';
  const packsCount = Array.isArray(state.selection.enabledSourcePacks)
    ? state.selection.enabledSourcePacks.length
    : DEFAULT_SOURCE_PACKS.length;
  els.mobileFilterSummary.textContent = `${topicsCount} chủ đề · ${tfLabel} · ${packsCount} gói`;
}

function setMobileFiltersOpen(open) {
  state.mobileFiltersOpen = Boolean(open);
  if (els.controlsColumn) {
    els.controlsColumn.classList.toggle('controls-column--collapsed-mobile', !state.mobileFiltersOpen);
  }
  if (els.toggleMobileFiltersBtn) {
    els.toggleMobileFiltersBtn.setAttribute('aria-expanded', String(state.mobileFiltersOpen));
    els.toggleMobileFiltersBtn.textContent = state.mobileFiltersOpen ? 'Thu gọn' : 'Bộ lọc';
  }
}

function renderSourcePacks() {
  if (!els.sourcePacksList) return;
  const enabledSet = new Set(
    Array.isArray(state.selection.enabledSourcePacks) && state.selection.enabledSourcePacks.length > 0
      ? state.selection.enabledSourcePacks
      : DEFAULT_SOURCE_PACKS.map((p) => p.id)
  );
  if (els.sourcePacksCountBadge) {
    els.sourcePacksCountBadge.textContent = `${enabledSet.size}/${DEFAULT_SOURCE_PACKS.length}`;
  }
  els.sourcePacksList.innerHTML = '';

  for (const pack of DEFAULT_SOURCE_PACKS) {
    const isActive = enabledSet.has(pack.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `source-pack-btn ${isActive ? 'source-pack-btn--active' : ''}`;
    btn.setAttribute('aria-pressed', String(isActive));
    btn.dataset.packId = pack.id;

    const info = document.createElement('span');
    info.className = 'source-pack-info';

    const title = document.createElement('span');
    title.className = 'source-pack-title';
    title.textContent = pack.label;

    const desc = document.createElement('span');
    desc.className = 'source-pack-desc';
    desc.textContent = pack.description;

    info.appendChild(title);
    info.appendChild(desc);

    const indicator = document.createElement('span');
    indicator.className = 'source-pack-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    indicator.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

    btn.appendChild(info);
    btn.appendChild(indicator);
    btn.addEventListener('click', () => {
      const next = new Set(state.selection.enabledSourcePacks || DEFAULT_SOURCE_PACKS.map((p) => p.id));
      if (next.has(pack.id)) {
        if (next.size <= 1) {
          showToast('Cần bật ít nhất 1 gói nguồn tin để tổng hợp.', 'warn');
          return;
        }
        next.delete(pack.id);
      } else {
        next.add(pack.id);
      }
      state.selection = saveSelection({ enabledSourcePacks: Array.from(next) });
      renderSourcePacks();
    });

    els.sourcePacksList.appendChild(btn);
  }
  updateMobileFilterSummary();
}

function parsePinnedXUrlsFromText(raw) {
  const regex = /https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/(?:i\/web|[A-Za-z0-9_]{1,30})\/status(?:es)?\/\d{8,24}/gi;
  const matches = String(raw || '').match(regex) || [];
  return Array.from(new Set(matches)).slice(0, 20);
}

function syncPinnedXInput() {
  if (!els.pinnedXInput) return;
  const list = Array.isArray(state.selection.pinnedXUrls) ? state.selection.pinnedXUrls : [];
  if (document.activeElement !== els.pinnedXInput) {
    els.pinnedXInput.value = list.join('\n');
  }
}

function renderHandles() {
  els.includeHandlesToggle.checked = state.selection.includeHandles;
  if (els.handlesCountBadge) {
    els.handlesCountBadge.textContent = String(state.handles.length);
  }
  els.handlesList.innerHTML = '';
  els.handlesList.classList.toggle('handles-list--muted', !state.selection.includeHandles);

  if (state.handles.length === 0) {
    const emptyNote = document.createElement('span');
    emptyNote.className = 'muted-hint';
    emptyNote.textContent = 'Chưa có tài khoản X nào trong danh sách.';
    els.handlesList.appendChild(emptyNote);
    return;
  }

  for (const handle of state.handles) {
    const chip = document.createElement('span');
    chip.className = 'handle-chip';

    const label = document.createElement('span');
    label.className = 'handle-text';
    label.textContent = handle;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'handle-remove';
    removeBtn.setAttribute('aria-label', `Xóa ${handle}`);
    removeBtn.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    removeBtn.addEventListener('click', () => {
      state.handles = saveHandles(state.handles.filter((h) => h !== handle));
      renderHandles();
    });

    chip.appendChild(label);
    chip.appendChild(removeBtn);
    els.handlesList.appendChild(chip);
  }
}

function renderActiveTab() {
  const validViews = ['briefing', 'bookmarks', 'history'];
  const activeView = validViews.includes(state.activeView) ? state.activeView : 'briefing';
  state.activeView = activeView;
  const pairs = [
    ['briefing', els.tabBriefingBtn, els.briefingPanel],
    ['bookmarks', els.tabBookmarksBtn, els.bookmarksPanel],
    ['history', els.tabHistoryBtn, els.historyPanel],
  ];
  for (const [view, btn, panel] of pairs) {
    const isActive = view === activeView;
    if (btn) {
      btn.classList.toggle('view-tab--active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
      btn.tabIndex = isActive ? 0 : -1;
    }
    if (panel) panel.hidden = !isActive;
  }
}

const SPARKLE_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z"></path><path d="M19 17l.9 2.1L22 20l-2.1.9L19 23l-.9-2.1L16 20l2.1-.9L19 17z"></path></svg>';

const BOOKMARK_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>';

function normalizeForSearch(input) {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSearchExcerpt(rawText, normQuery) {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean || !normQuery) return '';
  const norm = normalizeForSearch(clean);
  const idx = norm.indexOf(normQuery);
  if (idx < 0) return clean.slice(0, 150) + (clean.length > 150 ? '…' : '');
  const start = Math.max(0, idx - 48);
  const end = Math.min(clean.length, idx + normQuery.length + 96);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

function syncLocalStoreStatusUi() {
  if (!els.localStoreStatusText) return;
  const st = state.localStoreStatus || getLocalStoreStatus();
  if (st.connected) {
    const pathLabel = st.storePath ? ` (${st.storePath})` : '';
    els.localStoreStatusText.textContent = `Đã kết nối kho JSON cục bộ${pathLabel}. Bản tin, mẩu tin đã lưu và ghi chú Antigravity được tự động đồng bộ an toàn — tuyệt đối không lưu API Key hay token.`;
  } else {
    els.localStoreStatusText.textContent =
      'Đang dùng bộ nhớ trình duyệt (localStorage). Khi mở qua máy chủ nội bộ, bản tin, mẩu tin đã lưu và hỏi đáp Antigravity sẽ tự động đồng bộ xuống tệp JSON cục bộ (không chứa API Key).';
  }
}

const QUICK_ASK_SUGGESTIONS = [
  'Giải thích dễ hiểu',
  'Chi tiết kỹ thuật',
  'Tác động thực tế',
];

function simpleHashStr(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i += 1) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function formatShortTime(isoStr) {
  const dt = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

function syncBriefingIndexUi() {
  if (!els.briefingIndex) return;
  const hasToc = Boolean(els.briefingToc && els.briefingToc.children.length >= 2);
  const hasSources = Boolean(els.briefingSourceStats && els.briefingSourceStats.children.length > 0);

  if (!hasToc && !hasSources) {
    els.briefingIndex.hidden = true;
    return;
  }

  els.briefingIndex.hidden = false;

  if (els.briefingIndexTabToc) els.briefingIndexTabToc.hidden = !hasToc;
  if (els.briefingIndexTabSources) els.briefingIndexTabSources.hidden = !hasSources;

  if (state.briefingIndexTab === 'toc' && !hasToc) {
    state.briefingIndexTab = 'sources';
  } else if (state.briefingIndexTab === 'sources' && !hasSources) {
    state.briefingIndexTab = 'toc';
  }

  const isToc = state.briefingIndexTab === 'toc';
  if (els.briefingIndexTabToc) {
    els.briefingIndexTabToc.setAttribute('aria-selected', String(isToc));
    els.briefingIndexTabToc.classList.toggle('briefing-index-tab--active', isToc);
  }
  if (els.briefingIndexTabSources) {
    els.briefingIndexTabSources.setAttribute('aria-selected', String(!isToc));
    els.briefingIndexTabSources.classList.toggle('briefing-index-tab--active', !isToc);
  }

  if (els.briefingToc) els.briefingToc.hidden = !isToc;
  if (els.briefingSourceStats) els.briefingSourceStats.hidden = isToc;

  const expanded = Boolean(state.briefingIndexExpanded);
  if (els.briefingIndexBody) els.briefingIndexBody.hidden = !expanded;
  if (els.briefingIndexToggleBtn) {
    els.briefingIndexToggleBtn.setAttribute('aria-expanded', String(expanded));
  }
  if (els.briefingIndexToggleLabel) {
    els.briefingIndexToggleLabel.textContent = expanded ? 'Thu gọn' : 'Mở rộng';
  }
  els.briefingIndex.classList.toggle('briefing-index--expanded', expanded);
}

function setBriefingIndexExpanded(nextExpanded) {
  state.briefingIndexExpanded = Boolean(nextExpanded);
  syncBriefingIndexUi();
}

function selectBriefingIndexTab(tabName) {
  if (state.briefingIndexTab === tabName) {
    state.briefingIndexExpanded = !state.briefingIndexExpanded;
  } else {
    state.briefingIndexTab = tabName;
    state.briefingIndexExpanded = true;
  }
  syncBriefingIndexUi();
}

function buildBriefingToc() {
  if (!els.briefingToc || !els.briefingBody) return;
  els.briefingToc.innerHTML = '';
  const headings = Array.from(els.briefingBody.querySelectorAll('h2'));
  if (headings.length < 2) {
    if (els.briefingIndexTocCount) els.briefingIndexTocCount.textContent = '0';
    return;
  }

  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let itemIdx = 0;
  headings.forEach((h2, idx) => {
    const label = h2.textContent?.trim();
    if (!label) return;
    h2.dataset.number = String(idx + 1).padStart(2, '0');
    if (!h2.id) {
      h2.id = `briefing-sec-${idx + 1}`;
    }
    itemIdx += 1;
    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'toc-list-item';

    const numSpan = document.createElement('span');
    numSpan.className = 'toc-list-num';
    numSpan.textContent = String(itemIdx).padStart(2, '0');

    const textSpan = document.createElement('span');
    textSpan.className = 'toc-list-label';
    textSpan.textContent = label;

    itemBtn.appendChild(numSpan);
    itemBtn.appendChild(textSpan);
    itemBtn.addEventListener('click', () => {
      setBriefingIndexExpanded(false);
      h2.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });
    els.briefingToc.appendChild(itemBtn);
  });

  if (els.briefingIndexTocCount) {
    els.briefingIndexTocCount.textContent = String(els.briefingToc.children.length);
  }
}

function abortAllStoryAskControllers() {
  for (const ctrl of state.storyAskControllers.values()) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
  }
  state.storyAskControllers.clear();
  state.qaPendingThreadKey = null;
}

function generateSmartThreadTitle({ storyTitle = '', storyText = '', sectionTitle = '', question = '' } = {}) {
  const cleanPiece = (raw) =>
    String(raw || '')
      .replace(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_`#>]/g, '')
      .replace(/^\s*(?:\[\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\]|\(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\))\s*/i, '')
      .replace(/^\s*(?:thông báo về việc|công bố mới nhất về|cập nhật mới về|chính thức ra mắt|tin mới|bản tin)\s*[:\-–—]?\s*/i, '')
      .replace(/\s+/g, ' ')
      .replace(/[:\-–—.,;]+$/, '')
      .trim();

  const trimWords = (str, maxLen = 64) => {
    if (str.length <= maxLen) return str;
    const cut = str.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    const base = lastSpace > 24 ? cut.slice(0, lastSpace) : cut;
    return `${base.replace(/[:\-–—.,;]+$/, '')}…`;
  };

  const titleCore = cleanPiece(storyTitle);
  const bodyCore = cleanPiece(storyText);

  let candidate = titleCore;
  if (candidate && candidate.length < 18 && bodyCore.length > candidate.length + 10) {
    const rest = bodyCore
      .slice(bodyCore.toLowerCase().startsWith(candidate.toLowerCase()) ? candidate.length : 0)
      .replace(/^[:\-–—\s]+/, '');
    const firstSentence = rest.split(/(?<=[.!?])\s+/)[0] || rest;
    if (firstSentence) {
      candidate = `${candidate}: ${firstSentence}`;
    }
  }

  if (!candidate && bodyCore) {
    const colonIdx = bodyCore.indexOf(':');
    if (colonIdx >= 10 && colonIdx <= 60) {
      candidate = bodyCore.slice(0, colonIdx).trim();
    } else {
      candidate = bodyCore.split(/(?<=[.!?])\s+/)[0] || bodyCore;
    }
  }

  if (!candidate) {
    candidate = cleanPiece(question) || cleanPiece(sectionTitle) || 'Đoạn chat mới';
  }

  return trimWords(candidate, 64);
}

function getQaCompositeKey(briefingId, storyKey) {
  return `${briefingId || ''}::${storyKey || ''}`;
}

function syncQaBadges() {
  const allThreads = getAllStoryQaThreads();
  const count = allThreads.length;
  if (els.qaListCountBadge) {
    els.qaListCountBadge.textContent = String(count);
  }
  if (els.qaHeaderBadge) {
    els.qaHeaderBadge.textContent = String(count);
    els.qaHeaderBadge.hidden = count === 0;
  }
  if (els.qaEmptyOpenListBtn) {
    els.qaEmptyOpenListBtn.hidden = count === 0;
    els.qaEmptyOpenListBtn.textContent = `Xem ${count} đoạn chat đã lưu`;
  }
}

function syncStoryItemQaIndicators() {
  const activeKey = state.activeQaThread
    ? getQaCompositeKey(state.activeQaThread.briefingId, state.activeQaThread.storyKey)
    : '';
  const currentId = state.currentBriefing?.id;
  const qaMap = currentId ? getStoryQaForBriefing(currentId) : {};

  for (const [storyKey, entry] of state.qaStoryRegistry.entries()) {
    const turns = Array.isArray(qaMap[storyKey]) ? qaMap[storyKey] : [];
    const hasQa = turns.length > 0;
    const isActive =
      state.qaDrawerOpen &&
      state.qaSubTab === 'chat' &&
      getQaCompositeKey(currentId, storyKey) === activeKey;

    entry.li.classList.toggle('story-item--has-qa', hasQa);
    entry.li.classList.toggle('story-item--qa-active', isActive);
    entry.trigger.setAttribute('aria-expanded', String(isActive));
    if (entry.triggerLabel) {
      entry.triggerLabel.textContent = hasQa ? `Hỏi đáp (${turns.length})` : 'Hỏi Antigravity';
    }
  }
}

function setQaSubTab(tabName) {
  const nextTab = tabName === 'list' ? 'list' : 'chat';
  state.qaSubTab = nextTab;
  const isChat = nextTab === 'chat';

  if (els.qaSubTabChatBtn) {
    els.qaSubTabChatBtn.classList.toggle('qa-subtab--active', isChat);
    els.qaSubTabChatBtn.setAttribute('aria-selected', String(isChat));
  }
  if (els.qaSubTabListBtn) {
    els.qaSubTabListBtn.classList.toggle('qa-subtab--active', !isChat);
    els.qaSubTabListBtn.setAttribute('aria-selected', String(!isChat));
  }
  if (els.qaChatPane) els.qaChatPane.hidden = !isChat;
  if (els.qaListPane) els.qaListPane.hidden = isChat;

  if (isChat) {
    renderQaActiveChat();
  } else {
    renderQaThreadsList();
  }
  syncStoryItemQaIndicators();
}

const PANEL_LIMITS = {
  LEFT_MIN: 320,
  LEFT_MAX: 540,
  RIGHT_MIN: 320,
  RIGHT_MAX: 760,
  CENTER_MIN: 420,
};

function computeSafePanelWidths(desired = state.panelWidths, { activeSide = null } = {}) {
  const mediaW = window.innerWidth || 1440;
  const availW = document.documentElement.clientWidth || mediaW;
  const leftVisible = mediaW >= 1024 && !state.desktopRailCollapsed;
  const rightSideBySide = mediaW >= 1280 && state.qaDrawerOpen;

  let left = Math.round(Number(desired?.left) || DEFAULT_PANEL_WIDTHS.left);
  let right = Math.round(Number(desired?.right) || DEFAULT_PANEL_WIDTHS.right);

  const clampedMaxLeft = (reservedRight) => {
    const raw = rightSideBySide
      ? Math.min(PANEL_LIMITS.LEFT_MAX, availW - PANEL_LIMITS.CENTER_MIN - reservedRight)
      : mediaW >= 1024
        ? Math.min(PANEL_LIMITS.LEFT_MAX, availW - PANEL_LIMITS.CENTER_MIN)
        : PANEL_LIMITS.LEFT_MAX;
    return Math.max(PANEL_LIMITS.LEFT_MIN, raw);
  };

  const clampedMaxRight = (reservedLeft) => {
    const raw = rightSideBySide
      ? Math.min(PANEL_LIMITS.RIGHT_MAX, availW - PANEL_LIMITS.CENTER_MIN - (leftVisible ? reservedLeft : 0))
      : mediaW > 640
        ? Math.min(PANEL_LIMITS.RIGHT_MAX, availW - 48)
        : PANEL_LIMITS.RIGHT_MAX;
    return Math.max(PANEL_LIMITS.RIGHT_MIN, raw);
  };

  if (activeSide === 'left') {
    const maxRightFloor = clampedMaxRight(leftVisible ? PANEL_LIMITS.LEFT_MIN : 0);
    right = Math.min(maxRightFloor, Math.max(PANEL_LIMITS.RIGHT_MIN, right));
    left = Math.min(clampedMaxLeft(right), Math.max(PANEL_LIMITS.LEFT_MIN, left));
  } else {
    const maxLeftFloor = clampedMaxLeft(PANEL_LIMITS.RIGHT_MIN);
    left = Math.min(maxLeftFloor, Math.max(PANEL_LIMITS.LEFT_MIN, left));
    right = Math.min(clampedMaxRight(left), Math.max(PANEL_LIMITS.RIGHT_MIN, right));
  }

  return {
    left,
    right,
    maxLeft: clampedMaxLeft(right),
    maxRight: clampedMaxRight(left),
  };
}

function applyPanelWidths({ persist = false, activeSide = null } = {}) {
  const { left, right, maxLeft, maxRight } = computeSafePanelWidths(state.panelWidths, { activeSide });
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--left-rail-w', `${left}px`);
  rootStyle.setProperty('--qa-drawer-w', `${right}px`);

  if (els.leftRailResizer) {
    els.leftRailResizer.setAttribute('aria-valuemin', String(PANEL_LIMITS.LEFT_MIN));
    els.leftRailResizer.setAttribute('aria-valuemax', String(Math.round(maxLeft)));
    els.leftRailResizer.setAttribute('aria-valuenow', String(left));
  }
  if (els.qaDrawerResizer) {
    els.qaDrawerResizer.setAttribute('aria-valuemin', String(PANEL_LIMITS.RIGHT_MIN));
    els.qaDrawerResizer.setAttribute('aria-valuemax', String(Math.round(maxRight)));
    els.qaDrawerResizer.setAttribute('aria-valuenow', String(right));
  }

  if (persist) {
    state.panelWidths = savePanelWidths({ left, right });
  }
  return { left, right, maxLeft, maxRight };
}

function attachPanelResizer(handleEl, side) {
  if (!handleEl || (side !== 'left' && side !== 'right')) return;

  let activePointerId = null;
  let startX = 0;
  let startWidth = 0;
  let didMove = false;

  const stopDragging = (e, persist) => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    const shouldPersist = persist && didMove;
    didMove = false;
    handleEl.classList.remove('panel-resizer--dragging');
    document.documentElement.classList.remove('is-resizing-panels');
    try {
      handleEl.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (shouldPersist) {
      applyPanelWidths({ persist: true, activeSide: side });
    }
  };

  handleEl.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const safeNow = computeSafePanelWidths(state.panelWidths, { activeSide: side });
    activePointerId = e.pointerId;
    startX = e.clientX;
    startWidth = side === 'left' ? safeNow.left : safeNow.right;
    didMove = false;

    handleEl.classList.add('panel-resizer--dragging');
    document.documentElement.classList.add('is-resizing-panels');
    try {
      handleEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  handleEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    const delta = e.clientX - startX;
    if (delta !== 0) didMove = true;
    const nextWidth = side === 'left' ? startWidth + delta : startWidth - delta;
    state.panelWidths = {
      ...state.panelWidths,
      [side]: Math.round(nextWidth),
    };
    const applied = applyPanelWidths({ persist: false, activeSide: side });
    state.panelWidths = { left: applied.left, right: applied.right };
  });

  handleEl.addEventListener('pointerup', (e) => stopDragging(e, true));
  handleEl.addEventListener('pointercancel', (e) => stopDragging(e, false));

  handleEl.addEventListener('dblclick', () => {
    state.panelWidths = {
      ...state.panelWidths,
      [side]: DEFAULT_PANEL_WIDTHS[side],
    };
    applyPanelWidths({ persist: true, activeSide: side === 'left' ? 'right' : 'left' });
    showToast('Đã đặt lại độ rộng mặc định.', 'info');
  });

  handleEl.addEventListener('keydown', (e) => {
    if (e.key === 'Home') {
      e.preventDefault();
      state.panelWidths = {
        ...state.panelWidths,
        [side]: DEFAULT_PANEL_WIDTHS[side],
      };
      applyPanelWidths({ persist: true, activeSide: side === 'left' ? 'right' : 'left' });
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 48 : 16;
    const dir = side === 'left' ? (e.key === 'ArrowRight' ? 1 : -1) : e.key === 'ArrowLeft' ? 1 : -1;
    const safeNow = computeSafePanelWidths(state.panelWidths, { activeSide: side });
    state.panelWidths = {
      ...state.panelWidths,
      [side]: (side === 'left' ? safeNow.left : safeNow.right) + dir * step,
    };
    applyPanelWidths({ persist: true, activeSide: side });
  });
}

function setQaDrawerOpen(open, { subTab = null, focusInput = false } = {}) {
  const nextOpen = Boolean(open);
  state.qaDrawerOpen = nextOpen;

  if (els.qaDrawer) {
    els.qaDrawer.hidden = !nextOpen;
    els.qaDrawer.dataset.open = nextOpen ? 'true' : 'false';
  }
  if (els.qaDrawerBackdrop) {
    els.qaDrawerBackdrop.hidden = !nextOpen;
  }
  document.body.classList.toggle('qa-drawer-open', nextOpen);
  applyPanelWidths();
  if (els.openQaDrawerBtn) {
    els.openQaDrawerBtn.setAttribute('aria-expanded', String(nextOpen));
    els.openQaDrawerBtn.classList.toggle('qa-header-btn--active', nextOpen);
  }

  if (nextOpen) {
    if (subTab) {
      setQaSubTab(subTab);
    } else if (!state.activeQaThread && getAllStoryQaThreads().length > 0) {
      setQaSubTab('list');
    } else {
      setQaSubTab(state.qaSubTab || 'chat');
    }

    if (focusInput && state.qaSubTab === 'chat' && state.activeQaThread && els.qaInput && !els.qaInput.disabled) {
      window.setTimeout(() => els.qaInput?.focus(), 60);
    } else if (state.qaSubTab === 'list' && els.qaThreadsSearchInput) {
      window.setTimeout(() => els.qaThreadsSearchInput?.focus(), 60);
    }
  } else {
    syncStoryItemQaIndicators();
    if (state.qaLastTriggerEl && document.contains(state.qaLastTriggerEl)) {
      state.qaLastTriggerEl.focus();
      state.qaLastTriggerEl = null;
    }
  }
}

const briefingStoryLookupCache = new Map();

function cleanStoryDisplayText(raw) {
  return String(raw || '')
    .replace(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*(?:Đã lưu|Lưu)?\s*(?:Hỏi Antigravity|Hỏi đáp\s*\(\d+\))\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractStoryBannerParts({ storyTitle = '', storyText = '', title = '' } = {}) {
  const cleanTitle = cleanStoryDisplayText(storyTitle).replace(/:\s*$/, '').trim();
  const cleanBody = cleanStoryDisplayText(storyText);

  if (cleanTitle) {
    let excerpt = '';
    if (cleanBody) {
      const startsWithTitle = cleanBody.toLowerCase().startsWith(cleanTitle.toLowerCase());
      excerpt = startsWithTitle
        ? cleanBody.slice(cleanTitle.length).replace(/^[:\-–—\s]+/, '').trim()
        : cleanBody;
    }
    return { headline: cleanTitle, excerpt };
  }

  if (cleanBody) {
    const colonIdx = cleanBody.indexOf(':');
    if (colonIdx >= 12 && colonIdx <= 130) {
      return {
        headline: cleanBody.slice(0, colonIdx).trim(),
        excerpt: cleanBody.slice(colonIdx + 1).replace(/^[\s\-–—]+/, '').trim(),
      };
    }
    const sentenceMatch = cleanBody.match(/^(.{18,140}?[.!?])\s+(.+)$/);
    if (sentenceMatch) {
      return {
        headline: sentenceMatch[1].trim(),
        excerpt: sentenceMatch[2].trim(),
      };
    }
    return { headline: cleanBody, excerpt: '' };
  }

  return {
    headline: cleanStoryDisplayText(title) || 'Mẩu tin đã lưu',
    excerpt: '',
  };
}

function hydrateStoryContextFromBriefings(briefingId, storyKey) {
  if (!briefingId || !storyKey) return null;
  if (state.currentBriefing?.id === briefingId && state.qaStoryRegistry.has(storyKey)) {
    return state.qaStoryRegistry.get(storyKey).context;
  }

  let storyMap = briefingStoryLookupCache.get(briefingId);
  if (!storyMap) {
    const candidates = [state.currentBriefing, ...state.history, DEMO_BRIEFING];
    const briefing = candidates.find((b) => b?.id === briefingId && b?.markdown);
    if (!briefing) return null;

    const container = document.createElement('div');
    container.innerHTML = renderMarkdown(briefing.markdown, {
      sources: Array.isArray(briefing.sources) ? briefing.sources : [],
    });
    const briefingTitle = briefing.title
      ? briefing.title
      : `Bản tin AI và công nghệ (${briefing.timeframeLabel || briefing.timeframeId || ''})`;
    const timeframeLabel = briefing.timeframeLabel || briefing.timeframeId || '';

    storyMap = new Map();
    const items = Array.from(container.querySelectorAll('li.story-item'));
    items.forEach((li, idx) => {
      const bodyEl = li.querySelector('.story-item-body') || li;
      const rawStoryText = (bodyEl.textContent || '').replace(/\s+/g, ' ').trim();
      if (!rawStoryText) return;

      const firstStrong = bodyEl.querySelector('strong');
      const storyTitle = firstStrong ? firstStrong.textContent.replace(/:\s*$/, '').trim() : '';

      let sectionTitle = '';
      const parentList = li.closest('ul, ol');
      let prev = parentList ? parentList.previousElementSibling : li.previousElementSibling;
      while (prev) {
        if (prev.tagName === 'H2') {
          sectionTitle = (prev.textContent || '').trim();
          break;
        }
        prev = prev.previousElementSibling;
      }

      const storyUrls = Array.from(bodyEl.querySelectorAll('a[href]'))
        .filter((a) => !a.classList.contains('story-media-link'))
        .map((a) => a.href)
        .filter((href) => /^https?:\/\//i.test(href))
        .slice(0, 5);

      const imgEl = li.querySelector('.story-media-img');
      const key = `s${idx}_${simpleHashStr(storyTitle || rawStoryText.slice(0, 96))}`;
      storyMap.set(key, {
        storyTitle,
        storyText: rawStoryText,
        sectionTitle,
        storyUrls,
        imageUrl: imgEl?.getAttribute('src') || '',
        imageAlt: imgEl?.getAttribute('alt') || '',
        briefingTitle,
        timeframeLabel,
      });
    });

    briefingStoryLookupCache.set(briefingId, storyMap);
  }

  return storyMap.get(storyKey) || null;
}

function openStoryQaDrawer(storyContext, { triggerEl = null, focusInput = true } = {}) {
  if (!storyContext?.briefingId || !storyContext?.storyKey) return;
  if (triggerEl) state.qaLastTriggerEl = triggerEl;

  const savedMeta = getStoryQaMetaForBriefing(storyContext.briefingId)[storyContext.storyKey];
  const hydrated = hydrateStoryContextFromBriefings(storyContext.briefingId, storyContext.storyKey);

  const storyTitle = storyContext.storyTitle || hydrated?.storyTitle || savedMeta?.storyTitle || '';
  const storyText = storyContext.storyText || hydrated?.storyText || savedMeta?.storyText || '';
  const sectionTitle = storyContext.sectionTitle || hydrated?.sectionTitle || savedMeta?.sectionTitle || '';
  const storyUrls =
    Array.isArray(storyContext.storyUrls) && storyContext.storyUrls.length > 0
      ? storyContext.storyUrls
      : Array.isArray(hydrated?.storyUrls) && hydrated.storyUrls.length > 0
        ? hydrated.storyUrls
        : Array.isArray(savedMeta?.storyUrls)
          ? savedMeta.storyUrls
          : [];
  const imageUrl = storyContext.imageUrl || hydrated?.imageUrl || savedMeta?.imageUrl || '';
  const imageAlt = storyContext.imageAlt || hydrated?.imageAlt || savedMeta?.imageAlt || '';
  const briefingTitle = storyContext.briefingTitle || hydrated?.briefingTitle || savedMeta?.briefingTitle || '';
  const timeframeLabel = storyContext.timeframeLabel || hydrated?.timeframeLabel || savedMeta?.timeframeLabel || '';

  const smartTitle =
    savedMeta?.title ||
    storyContext.title ||
    generateSmartThreadTitle({
      storyTitle,
      storyText,
      sectionTitle,
    });

  const prevKey = state.activeQaThread
    ? getQaCompositeKey(state.activeQaThread.briefingId, state.activeQaThread.storyKey)
    : '';
  const nextKey = getQaCompositeKey(storyContext.briefingId, storyContext.storyKey);

  state.activeQaThread = {
    briefingId: storyContext.briefingId,
    storyKey: storyContext.storyKey,
    title: smartTitle,
    storyTitle,
    storyText,
    sectionTitle,
    storyUrls,
    imageUrl,
    imageAlt,
    briefingTitle,
    timeframeLabel,
  };

  if (prevKey !== nextKey) {
    if (els.qaErrorBox) {
      els.qaErrorBox.hidden = true;
      els.qaErrorBox.textContent = '';
    }
    if (els.qaArticleNote) {
      els.qaArticleNote.hidden = true;
      els.qaArticleNote.textContent = '';
    }
    if (els.qaFullArticleToggle) {
      els.qaFullArticleToggle.checked = false;
    }
  }

  setQaDrawerOpen(true, { subTab: 'chat', focusInput });
}

function syncQaComposerPendingState() {
  const active = state.activeQaThread;
  const activeKey = active ? getQaCompositeKey(active.briefingId, active.storyKey) : '';
  const isPending = Boolean(activeKey && state.qaPendingThreadKey === activeKey);

  if (els.qaLoadingRow) els.qaLoadingRow.hidden = !isPending;
  if (!isPending && els.qaStreamingBubble) {
    els.qaStreamingBubble.hidden = true;
    els.qaStreamingBubble.innerHTML = '';
  }
  if (els.qaInput) els.qaInput.disabled = isPending;
  if (els.qaFullArticleToggle) els.qaFullArticleToggle.disabled = isPending;
  if (els.qaSubmitBtn) {
    els.qaSubmitBtn.textContent = isPending ? 'Hủy' : 'Gửi';
    els.qaSubmitBtn.type = isPending ? 'button' : 'submit';
    els.qaSubmitBtn.classList.toggle('story-ask-submit--cancel', isPending);
  }
  if (els.qaQuickChips) {
    for (const chip of els.qaQuickChips.querySelectorAll('.story-ask-chip')) {
      chip.disabled = isPending;
    }
  }
}

function renderQaActiveChat() {
  const active = state.activeQaThread;
  syncQaBadges();

  if (!active) {
    if (els.qaContextBanner) els.qaContextBanner.hidden = true;
    if (els.qaEmptyStoryPrompt) els.qaEmptyStoryPrompt.hidden = false;
    if (els.qaStoryPreviewCard) els.qaStoryPreviewCard.hidden = true;
    if (els.qaMessagesList) {
      els.qaMessagesList.hidden = true;
      els.qaMessagesList.innerHTML = '';
    }
    if (els.qaComposerForm) els.qaComposerForm.hidden = true;
    syncQaComposerPendingState();
    return;
  }

  if (!active.storyTitle || !active.storyText || !active.imageUrl) {
    const hydrated = hydrateStoryContextFromBriefings(active.briefingId, active.storyKey);
    if (hydrated) {
      if (!active.storyTitle && hydrated.storyTitle) active.storyTitle = hydrated.storyTitle;
      if (!active.storyText && hydrated.storyText) active.storyText = hydrated.storyText;
      if (!active.sectionTitle && hydrated.sectionTitle) active.sectionTitle = hydrated.sectionTitle;
      if ((!active.storyUrls || active.storyUrls.length === 0) && hydrated.storyUrls?.length) {
        active.storyUrls = hydrated.storyUrls;
      }
      if (!active.imageUrl && hydrated.imageUrl) active.imageUrl = hydrated.imageUrl;
      if (!active.imageAlt && hydrated.imageAlt) active.imageAlt = hydrated.imageAlt;
      if (!active.briefingTitle && hydrated.briefingTitle) active.briefingTitle = hydrated.briefingTitle;
      if (!active.timeframeLabel && hydrated.timeframeLabel) active.timeframeLabel = hydrated.timeframeLabel;
    }
  }

  const turns = getStoryQaForBriefing(active.briefingId)[active.storyKey] || [];
  const hasTurns = turns.length > 0;
  const hasUrls = Array.isArray(active.storyUrls) && active.storyUrls.length > 0;
  const { headline, excerpt } = extractStoryBannerParts(active);

  if (els.qaEmptyStoryPrompt) els.qaEmptyStoryPrompt.hidden = true;
  if (els.qaContextBanner) els.qaContextBanner.hidden = false;
  if (els.qaContextTitle) {
    els.qaContextTitle.textContent = headline;
    els.qaContextTitle.title = headline;
  }
  if (els.qaContextExcerpt) {
    if (excerpt) {
      els.qaContextExcerpt.textContent = excerpt;
      els.qaContextExcerpt.title = excerpt;
      els.qaContextExcerpt.hidden = false;
    } else {
      els.qaContextExcerpt.textContent = '';
      els.qaContextExcerpt.removeAttribute('title');
      els.qaContextExcerpt.hidden = true;
    }
  }
  if (els.qaContextThumbWrap && els.qaContextThumb && els.qaContextStory) {
    const safeImg = active.imageUrl && isSafePreviewImgUrl(active.imageUrl) ? active.imageUrl : '';
    if (safeImg) {
      els.qaContextThumb.src = safeImg;
      els.qaContextThumb.alt = active.imageAlt || headline;
      els.qaContextThumbWrap.hidden = false;
      els.qaContextStory.classList.remove('qa-context-story--no-thumb');
    } else {
      els.qaContextThumb.removeAttribute('src');
      els.qaContextThumb.alt = '';
      els.qaContextThumbWrap.hidden = true;
      els.qaContextStory.classList.add('qa-context-story--no-thumb');
    }
  }
  if (els.qaContextBanner) {
    els.qaContextBanner.classList.add('qa-context-banner--clickable');
    els.qaContextBanner.title = hasUrls ? 'Bấm để mở bài viết gốc ↗' : 'Bấm để tới mẩu tin gốc';
  }
  if (els.qaContextStory) {
    els.qaContextStory.setAttribute('role', hasUrls ? 'link' : 'button');
    els.qaContextStory.setAttribute(
      'aria-label',
      hasUrls ? `Mở bài viết gốc: ${headline}` : `Đi tới mẩu tin gốc: ${headline}`
    );
  }

  if (els.qaStoryPreviewCard) {
    els.qaStoryPreviewCard.hidden = hasTurns;
    if (!hasTurns) {
      if (els.qaStoryPreviewText) {
        els.qaStoryPreviewText.textContent = '';
        els.qaStoryPreviewText.hidden = true;
      }
      if (els.qaQuickChips) {
        els.qaQuickChips.innerHTML = '';
        for (const sText of QUICK_ASK_SUGGESTIONS) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'story-ask-chip';
          chip.textContent = sText;
          chip.addEventListener('click', () => {
            if (els.qaInput) els.qaInput.value = sText;
            submitQaDrawerQuestion(sText);
          });
          els.qaQuickChips.appendChild(chip);
        }
        if (hasUrls) {
          const readChip = document.createElement('button');
          readChip.type = 'button';
          readChip.className = 'story-ask-chip story-ask-chip--article';
          readChip.textContent = 'Phân tích sâu bài gốc';
          readChip.addEventListener('click', () => {
            const promptText =
              'Tóm lược các điểm kỹ thuật, số liệu hoặc chi tiết đáng chú ý nhất trong toàn văn bài gốc chưa có trong bản tin.';
            if (els.qaInput) els.qaInput.value = promptText;
            submitQaDrawerQuestion(promptText);
          });
          els.qaQuickChips.appendChild(readChip);
        }
      }
    }
  }

  if (els.qaMessagesList) {
    els.qaMessagesList.innerHTML = '';
    els.qaMessagesList.hidden = !hasTurns;
    for (const turn of turns) {
      const group = document.createElement('div');
      group.className = 'qa-turn-group';

      const userBubble = document.createElement('div');
      userBubble.className = 'qa-msg qa-msg--user';
      userBubble.textContent = turn.question;

      const aiBubble = document.createElement('div');
      aiBubble.className = 'qa-msg qa-msg--ai';

      const aiBody = document.createElement('div');
      aiBody.className = 'story-ask-a';
      aiBody.innerHTML = renderMarkdown(turn.answer || '');

      const metaEl = document.createElement('div');
      metaEl.className = 'story-ask-meta';
      const timePart = formatShortTime(turn.createdAt);
      const engineLabel =
        turn.engine === 'fosta'
          ? 'Fosta dự phòng'
          : turn.engine === 'gemini'
            ? 'Gemini dự phòng'
            : 'Antigravity';
      const fullTag = turn.usedFullArticle ? ' · Đã đọc bài gốc' : '';
      metaEl.textContent = `Trả lời bởi ${engineLabel}${fullTag}${timePart ? ` · ${timePart}` : ''}`;

      aiBubble.appendChild(aiBody);
      aiBubble.appendChild(metaEl);

      group.appendChild(userBubble);
      group.appendChild(aiBubble);
      els.qaMessagesList.appendChild(group);
    }
  }

  if (els.qaComposerForm) els.qaComposerForm.hidden = false;
  if (els.qaArticleOptRow) els.qaArticleOptRow.hidden = true;
  syncQaComposerPendingState();
  syncStoryItemQaIndicators();

  if (els.qaChatScroll) {
    els.qaChatScroll.scrollTop = els.qaChatScroll.scrollHeight;
  }
}

async function ensureAntigravityReady() {
  if (state.capabilities.hasAgyAsk || state.capabilities.hasAgyCli) {
    return true;
  }
  const caps = await checkServerCapabilities();
  state.capabilities = caps;
  state.capabilitiesChecked = true;
  renderApiStatus();
  renderCapabilitiesBadge();
  return Boolean(caps.hasAgyAsk || caps.hasAgyCli);
}

async function submitQaDrawerQuestion(rawQ, opts = {}) {
  const active = state.activeQaThread;
  if (!active) return;

  const q = String(rawQ || '').trim();
  if (!q) {
    if (els.qaErrorBox) {
      els.qaErrorBox.textContent = 'Vui lòng nhập câu hỏi cần khám phá thêm.';
      els.qaErrorBox.hidden = false;
    }
    els.qaInput?.focus();
    return;
  }

  const threadCompositeKey = getQaCompositeKey(active.briefingId, active.storyKey);
  if (state.qaPendingThreadKey === threadCompositeKey) return;

  const agyReady = await ensureAntigravityReady();
  if (!agyReady) {
    if (els.qaErrorBox) {
      els.qaErrorBox.textContent =
        'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity.';
      els.qaErrorBox.hidden = false;
    }
    return;
  }

  // Cancel any previous pending request before starting a new one
  abortAllStoryAskControllers();

  // Always read full original article automatically when the story has source URL(s)
  const useFullArticle = Array.isArray(active.storyUrls) && active.storyUrls.length > 0;
  if (els.qaErrorBox) {
    els.qaErrorBox.hidden = true;
    els.qaErrorBox.textContent = '';
  }
  if (els.qaArticleNote) {
    els.qaArticleNote.hidden = true;
    els.qaArticleNote.classList.remove('story-ask-article-note--warn');
  }
  if (els.qaStreamingBubble) {
    els.qaStreamingBubble.hidden = true;
    els.qaStreamingBubble.innerHTML = '';
  }
  if (els.qaLoadingText) {
    els.qaLoadingText.textContent = 'Đang gửi câu hỏi tới Antigravity…';
  }

  state.qaPendingThreadKey = threadCompositeKey;
  const ctrl = new AbortController();
  state.storyAskControllers.set(threadCompositeKey, ctrl);
  syncQaComposerPendingState();

  const existingTurns = getStoryQaForBriefing(active.briefingId)[active.storyKey] || [];
  const fallbackProvider = null;

  let streamBuffer = '';
  let streamRaf = 0;
  const paintStream = () => {
    streamRaf = 0;
    if (!streamBuffer || !els.qaStreamingBubble) return;
    if (
      !state.activeQaThread ||
      getQaCompositeKey(state.activeQaThread.briefingId, state.activeQaThread.storyKey) !== threadCompositeKey
    ) {
      return;
    }
    els.qaStreamingBubble.hidden = false;
    els.qaStreamingBubble.innerHTML = renderMarkdown(streamBuffer);
    if (els.qaChatScroll) {
      els.qaChatScroll.scrollTop = els.qaChatScroll.scrollHeight;
    }
  };

  try {
    const res = await askStoryDeepStream({
      question: q,
      storyText: active.storyText || active.storyTitle || active.title,
      storyTitle: active.storyTitle || active.title,
      sectionTitle: active.sectionTitle || '',
      storyUrls: active.storyUrls || [],
      briefingTitle: active.briefingTitle || '',
      timeframeLabel: active.timeframeLabel || '',
      history: existingTurns.slice(-4).map((t) => ({ question: t.question, answer: t.answer })),
      includeFullArticle: useFullArticle,
      fallbackProvider,
      onStage: (info) => {
        if (info?.label && els.qaLoadingText) els.qaLoadingText.textContent = info.label;
      },
      onArticle: (info) => {
        if (!info || !els.qaArticleNote) return;
        if (info.ok) {
          els.qaArticleNote.hidden = false;
          els.qaArticleNote.classList.remove('story-ask-article-note--warn');
          const titleText = info.title || info.siteName || 'bài gốc';
          const chars = Number(info.charCount) || 0;
          els.qaArticleNote.textContent = `Đã tự động đọc trọn bài gốc: ${titleText} (${chars.toLocaleString('vi-VN')} ký tự).`;
        } else {
          els.qaArticleNote.hidden = true;
        }
      },
      onDelta: (chunk) => {
        streamBuffer += chunk;
        if (!streamRaf) {
          streamRaf = window.requestAnimationFrame(paintStream);
        }
      },
      onQuery: (queryText) => {
        if (queryText && els.qaLoadingText) els.qaLoadingText.textContent = `Đang tra cứu: ${queryText}`;
      },
      signal: ctrl.signal,
    });

    if (streamRaf) {
      window.cancelAnimationFrame(streamRaf);
      streamRaf = 0;
    }

    const nextTurns = [
      ...existingTurns,
      {
        id: `qa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        question: q,
        answer: res.answer,
        model: res.model,
        engine: res.engine || 'antigravity',
        usedFullArticle: Boolean(res.usedFullArticle),
        createdAt: new Date().toISOString(),
      },
    ];

    const finalTitle =
      active.title ||
      generateSmartThreadTitle({
        storyTitle: active.storyTitle,
        storyText: active.storyText,
        sectionTitle: active.sectionTitle,
        question: q,
      });
    active.title = finalTitle;

    saveStoryQaThread(active.briefingId, active.storyKey, nextTurns, {
      title: finalTitle,
      storyTitle: active.storyTitle,
      storyText: active.storyText,
      sectionTitle: active.sectionTitle,
      storyUrls: active.storyUrls,
      imageUrl: active.imageUrl || '',
      imageAlt: active.imageAlt || '',
      briefingTitle: active.briefingTitle,
      timeframeLabel: active.timeframeLabel,
    });

    if (els.qaInput) els.qaInput.value = '';
    if (els.qaArticleNote) {
      els.qaArticleNote.hidden = true;
      els.qaArticleNote.textContent = '';
    }
    syncQaBadges();
    renderQaActiveChat();
    renderQaThreadsList();
  } catch (err) {
    if (streamRaf) {
      window.cancelAnimationFrame(streamRaf);
      streamRaf = 0;
    }
    if (err?.name !== 'AbortError' && els.qaErrorBox) {
      els.qaErrorBox.textContent = err?.message || 'Không thể nhận phản hồi từ Antigravity. Vui lòng thử lại.';
      els.qaErrorBox.hidden = false;
    }
  } finally {
    state.storyAskControllers.delete(threadCompositeKey);
    if (state.qaPendingThreadKey === threadCompositeKey) {
      state.qaPendingThreadKey = null;
    }
    syncQaComposerPendingState();
    if (state.qaDrawerOpen && state.qaSubTab === 'chat') {
      els.qaInput?.focus();
    }
  }
}

function renderQaThreadsList() {
  syncQaBadges();
  if (!els.qaThreadsList) return;

  const allThreads = getAllStoryQaThreads();
  const rawQ = els.qaThreadsSearchInput ? els.qaThreadsSearchInput.value.trim() : '';
  const qNorm = normalizeForSearch(rawQ);
  const activeKey = state.activeQaThread
    ? getQaCompositeKey(state.activeQaThread.briefingId, state.activeQaThread.storyKey)
    : '';

  const filtered = allThreads.filter((th) => {
    const needsHydrate = !th.storyTitle && !th.storyText;
    const hydrated = needsHydrate ? hydrateStoryContextFromBriefings(th.briefingId, th.storyKey) : null;
    const resolvedStoryTitle = th.storyTitle || hydrated?.storyTitle || '';
    const resolvedStoryText = th.storyText || hydrated?.storyText || '';
    const resolvedSection = th.sectionTitle || hydrated?.sectionTitle || '';
    th._resolvedStoryTitle = resolvedStoryTitle;
    th._resolvedStoryText = resolvedStoryText;
    th._resolvedSection = resolvedSection;
    th._resolvedImageUrl = th.imageUrl || hydrated?.imageUrl || '';
    th._resolvedImageAlt = th.imageAlt || hydrated?.imageAlt || '';
    const resolvedTitle =
      th.title ||
      generateSmartThreadTitle({
        storyTitle: resolvedStoryTitle,
        storyText: resolvedStoryText,
        sectionTitle: resolvedSection,
        question: th.turns[0]?.question || '',
      });
    th._resolvedTitle = resolvedTitle;
    if (!qNorm) return true;
    const turnsText = th.turns.map((t) => `${t.question} ${t.answer}`).join(' ');
    const hay = normalizeForSearch(
      `${resolvedTitle} ${resolvedSection} ${resolvedStoryTitle} ${resolvedStoryText} ${turnsText}`
    );
    return hay.includes(qNorm);
  });

  if (els.qaThreadsListMeta) {
    if (allThreads.length === 0) {
      els.qaThreadsListMeta.textContent = 'Chưa có đoạn chat nào được lưu.';
    } else if (qNorm) {
      els.qaThreadsListMeta.textContent = `Tìm thấy ${filtered.length}/${allThreads.length} đoạn chat khớp “${rawQ}”`;
    } else {
      els.qaThreadsListMeta.textContent = `${allThreads.length} đoạn chat theo từng mẩu tin`;
    }
  }

  els.qaThreadsList.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'qa-list-empty';
    empty.textContent =
      allThreads.length === 0
        ? 'Khi bạn bấm “Hỏi Antigravity” ở bất kỳ tin nào và đặt câu hỏi, hệ thống sẽ tự đặt tên ngắn gọn và lưu danh sách đoạn chat tại đây.'
        : `Không tìm thấy đoạn chat nào khớp với “${rawQ}”.`;
    els.qaThreadsList.appendChild(empty);
    return;
  }

  for (const th of filtered) {
    const composite = getQaCompositeKey(th.briefingId, th.storyKey);
    const card = document.createElement('div');
    card.className = `qa-thread-card${composite === activeKey ? ' qa-thread-card--active' : ''}`;

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'qa-thread-card-main';
    openBtn.addEventListener('click', () => {
      openStoryQaDrawer(
        {
          briefingId: th.briefingId,
          storyKey: th.storyKey,
          title: th._resolvedTitle,
          storyTitle: th._resolvedStoryTitle || th.storyTitle,
          storyText: th._resolvedStoryText || th.storyText,
          sectionTitle: th._resolvedSection || th.sectionTitle,
          storyUrls: th.storyUrls,
          imageUrl: th._resolvedImageUrl || th.imageUrl || '',
          imageAlt: th._resolvedImageAlt || th.imageAlt || '',
          briefingTitle: th.briefingTitle,
          timeframeLabel: th.timeframeLabel,
        },
        { focusInput: true }
      );
    });

    const titleEl = document.createElement('div');
    titleEl.className = 'qa-thread-title';
    titleEl.textContent = th._resolvedTitle;

    const metaRow = document.createElement('div');
    metaRow.className = 'qa-thread-meta';
    if (th._resolvedSection || th.sectionTitle) {
      const secPill = document.createElement('span');
      secPill.className = 'qa-thread-sec';
      secPill.textContent = th._resolvedSection || th.sectionTitle;
      metaRow.appendChild(secPill);
    }
    const turnsPill = document.createElement('span');
    turnsPill.className = 'qa-thread-count';
    turnsPill.textContent = `${th.turns.length} lượt hỏi`;
    metaRow.appendChild(turnsPill);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'qa-thread-time';
    timeSpan.textContent = formatShortTime(th.updatedAt);
    metaRow.appendChild(timeSpan);

    const lastTurn = th.turns[th.turns.length - 1];
    const previewEl = document.createElement('p');
    previewEl.className = 'qa-thread-preview';
    const rawPreview = lastTurn ? `Hỏi: ${lastTurn.question}` : th.storyText;
    previewEl.textContent = rawPreview.slice(0, 110) + (rawPreview.length > 110 ? '…' : '');

    openBtn.appendChild(titleEl);
    openBtn.appendChild(metaRow);
    openBtn.appendChild(previewEl);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'history-delete-btn qa-thread-del-btn';
    delBtn.setAttribute('aria-label', `Xóa đoạn chat ${th._resolvedTitle}`);
    delBtn.title = 'Xóa đoạn chat này';
    delBtn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const snapshotTurns = th.turns.map((t) => ({ ...t }));
      const snapshotMeta = {
        title: th._resolvedTitle,
        storyTitle: th.storyTitle,
        storyText: th.storyText,
        sectionTitle: th.sectionTitle,
        storyUrls: th.storyUrls,
        briefingTitle: th.briefingTitle,
        timeframeLabel: th.timeframeLabel,
      };
      saveStoryQaThread(th.briefingId, th.storyKey, []);
      if (activeKey === composite) {
        renderQaActiveChat();
      }
      syncStoryItemQaIndicators();
      renderQaThreadsList();
      showToast(`Đã xóa đoạn chat “${th._resolvedTitle}”.`, 'info', {
        duration: 6000,
        actionLabel: 'Hoàn tác',
        onAction: () => {
          saveStoryQaThread(th.briefingId, th.storyKey, snapshotTurns, snapshotMeta);
          syncStoryItemQaIndicators();
          renderQaThreadsList();
          if (state.activeQaThread && getQaCompositeKey(state.activeQaThread.briefingId, state.activeQaThread.storyKey) === composite) {
            renderQaActiveChat();
          }
          showToast('Đã khôi phục đoạn chat hỏi đáp.', 'success');
        },
      });
    });

    card.appendChild(openBtn);
    card.appendChild(delBtn);
    els.qaThreadsList.appendChild(card);
  }
}

function openActiveQaSource() {
  const active = state.activeQaThread;
  if (!active) return;
  const sourceUrl = Array.isArray(active.storyUrls)
    ? active.storyUrls.find((u) => /^https?:\/\//i.test(String(u || '').trim()))
    : '';
  if (sourceUrl) {
    window.open(sourceUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  jumpToActiveQaStory();
}

function jumpToActiveQaStory() {
  const active = state.activeQaThread;
  if (!active) return;

  if (state.currentBriefing?.id !== active.briefingId) {
    const targetBriefing = state.history.find((h) => h.id === active.briefingId);
    if (!targetBriefing) {
      showToast('Bản tin gốc của đoạn chat này không còn trong lịch sử.', 'warn');
      return;
    }
    state.currentBriefing = targetBriefing;
    state.activeView = 'briefing';
    renderActiveTab();
    renderBriefing();
    renderHistory();
  } else if (state.activeView !== 'briefing') {
    state.activeView = 'briefing';
    renderActiveTab();
  }

  const targetLi = els.briefingBody?.querySelector(`li.story-item[data-story-key="${CSS.escape(active.storyKey)}"]`);
  if (!targetLi) {
    showToast('Không tìm thấy vị trí mẩu tin trong bản tin hiện tại.', 'warn');
    return;
  }

  if (window.innerWidth < 1280) {
    setQaDrawerOpen(false);
  }
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  targetLi.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  targetLi.classList.remove('story-item--flash');
  void targetLi.offsetWidth;
  targetLi.classList.add('story-item--flash');
  window.setTimeout(() => targetLi.classList.remove('story-item--flash'), 1600);
}

function attachStoryAskControls(briefing) {
  state.qaStoryRegistry.clear();
  if (!els.briefingBody || !briefing?.id) return;

  const briefingId = briefing.id;
  const briefingTitle = briefing.isDemo
    ? 'Bản tin mẫu: Chuyển động AI và công nghệ'
    : `Bản tin AI và công nghệ (${briefing.timeframeLabel || briefing.timeframeId || ''})`;
  const timeframeLabel = briefing.timeframeLabel || briefing.timeframeId || '';
  const savedQaMap = getStoryQaForBriefing(briefingId);
  const savedMetaMap = getStoryQaMetaForBriefing(briefingId);

  const storyItems = Array.from(els.briefingBody.querySelectorAll('li.story-item'));
  storyItems.forEach((li, idx) => {
    const bodyEl = li.querySelector('.story-item-body') || li;
    const rawStoryText = (bodyEl.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawStoryText) return;

    const firstStrong = bodyEl.querySelector('strong');
    const storyTitle = firstStrong ? firstStrong.textContent.replace(/:\s*$/, '').trim() : '';

    let sectionTitle = '';
    const parentList = li.closest('ul, ol');
    let prev = parentList ? parentList.previousElementSibling : li.previousElementSibling;
    while (prev) {
      if (prev.tagName === 'H2') {
        sectionTitle = (prev.textContent || '').trim();
        break;
      }
      prev = prev.previousElementSibling;
    }

    const storyUrls = Array.from(bodyEl.querySelectorAll('a[href]'))
      .filter((a) => !a.classList.contains('story-media-link'))
      .map((a) => a.href)
      .filter((href) => /^https?:\/\//i.test(href))
      .slice(0, 5);

    const storyKey = `s${idx}_${simpleHashStr(storyTitle || rawStoryText.slice(0, 96))}`;
    li.dataset.storyKey = storyKey;
    const bookmarkKey = `${briefingId}_${storyKey}`;
    const storyImgEl = li.querySelector('.story-media-img');
    const storyImageUrl = storyImgEl?.getAttribute('src') || '';
    const storyImageAlt = storyImgEl?.getAttribute('alt') || '';
    const turns = Array.isArray(savedQaMap[storyKey]) ? savedQaMap[storyKey] : [];
    const smartTitle =
      savedMetaMap[storyKey]?.title ||
      generateSmartThreadTitle({ storyTitle, storyText: rawStoryText, sectionTitle });

    // Only separate leading, colon-terminated headlines from the article text.
    // Keep the original text for bookmark keys and Q&A context.
    if (firstStrong && bodyEl.firstChild === firstStrong && /:\s*$/.test(firstStrong.textContent)) {
      firstStrong.classList.add('story-headline');
      const last = firstStrong.lastChild;
      if (last?.nodeType === Node.TEXT_NODE) last.textContent = last.textContent.replace(/:\s*$/, '');
    }

    const inlineActions = document.createElement('span');
    inlineActions.className = 'story-inline-actions';

    const bookmarkBtn = document.createElement('button');
    bookmarkBtn.type = 'button';
    bookmarkBtn.className = 'story-bookmark-trigger';
    bookmarkBtn.innerHTML = `${BOOKMARK_ICON_SVG}<span class="story-bookmark-label"></span>`;
    const bookmarkLabel = bookmarkBtn.querySelector('.story-bookmark-label');

    const syncBookmarkBtn = (saved) => {
      li.classList.toggle('story-item--bookmarked', saved);
      bookmarkBtn.classList.toggle('story-bookmark-trigger--saved', saved);
      bookmarkBtn.setAttribute('aria-pressed', String(saved));
      bookmarkBtn.setAttribute('aria-label', saved ? 'Bỏ lưu mẩu tin này' : 'Lưu mẩu tin này');
      bookmarkBtn.title = saved ? 'Đã lưu — bấm để bỏ lưu' : 'Lưu mẩu tin này';
      if (bookmarkLabel) bookmarkLabel.textContent = saved ? 'Đã lưu' : 'Lưu';
    };
    syncBookmarkBtn(isBookmarked(bookmarkKey));

    bookmarkBtn.addEventListener('click', () => {
      const result = toggleBookmark({
        storyKey: bookmarkKey,
        briefingId,
        briefingTitle,
        timeframeLabel,
        sectionTitle,
        storyTitle: storyTitle || rawStoryText.slice(0, 120),
        storyText: rawStoryText.slice(0, 480),
        storyUrl: storyUrls[0] || '',
        imageUrl: storyImageUrl,
      });
      state.bookmarks = result.bookmarks;
      syncBookmarkBtn(result.saved);
      renderBookmarks();
      showToast(result.saved ? 'Đã lưu mẩu tin vào mục “Đã lưu”.' : 'Đã bỏ lưu mẩu tin.', result.saved ? 'success' : 'info');
    });

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'story-ask-trigger';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'qaDrawer');
    trigger.setAttribute('aria-label', `Mở tab hỏi đáp Antigravity cho tin: ${smartTitle}`);
    trigger.innerHTML = `${SPARKLE_ICON_SVG}<span class="story-ask-trigger-label">${turns.length > 0 ? `Hỏi đáp (${turns.length})` : 'Hỏi Antigravity'}</span>`;
    const triggerLabel = trigger.querySelector('.story-ask-trigger-label');

    const storyContext = {
      briefingId,
      storyKey,
      title: smartTitle,
      storyTitle,
      storyText: rawStoryText,
      sectionTitle,
      storyUrls,
      imageUrl: storyImageUrl,
      imageAlt: storyImageAlt,
      briefingTitle,
      timeframeLabel,
    };

    trigger.addEventListener('click', () => {
      openStoryQaDrawer(storyContext, { triggerEl: trigger, focusInput: true });
    });

    state.qaStoryRegistry.set(storyKey, { context: storyContext, li, trigger, triggerLabel });

    inlineActions.appendChild(bookmarkBtn);
    inlineActions.appendChild(trigger);
    bodyEl.appendChild(inlineActions);
  });

  syncStoryItemQaIndicators();
}

function filterSourcesList() {
  if (!els.sourcesList || !els.sourcesFilterInput) return;
  const q = els.sourcesFilterInput.value.trim().toLowerCase();
  const cards = Array.from(els.sourcesList.querySelectorAll('.source-link'));
  let visibleCount = 0;
  for (const card of cards) {
    const text = card.dataset.searchText || '';
    const match = !q || text.includes(q);
    card.hidden = !match;
    if (match) visibleCount += 1;
  }

  let emptyNote = els.sourcesList.querySelector('.filter-empty-note');
  if (q && visibleCount === 0 && cards.length > 0) {
    if (!emptyNote) {
      emptyNote = document.createElement('div');
      emptyNote.className = 'filter-empty-note';
      els.sourcesList.appendChild(emptyNote);
    }
    emptyNote.textContent = `Không có nguồn nào khớp với “${els.sourcesFilterInput.value.trim()}”.`;
    emptyNote.hidden = false;
  } else if (emptyNote) {
    emptyNote.hidden = true;
  }
}

function filterBookmarksList() {
  if (!els.bookmarksList || !els.bookmarksFilterInput) return;
  const qNorm = normalizeForSearch(els.bookmarksFilterInput.value);
  const cards = Array.from(els.bookmarksList.querySelectorAll('.bookmark-card'));
  let visibleCount = 0;
  for (const card of cards) {
    const hay = card.dataset.searchText || '';
    const match = !qNorm || hay.includes(qNorm);
    card.hidden = !match;
    if (match) visibleCount += 1;
  }

  let emptyNote = els.bookmarksList.querySelector('.filter-empty-note');
  if (qNorm && visibleCount === 0 && cards.length > 0) {
    if (!emptyNote) {
      emptyNote = document.createElement('div');
      emptyNote.className = 'filter-empty-note';
      els.bookmarksList.appendChild(emptyNote);
    }
    emptyNote.textContent = `Không có mẩu tin đã lưu nào khớp với “${els.bookmarksFilterInput.value.trim()}”.`;
    emptyNote.hidden = false;
  } else if (emptyNote) {
    emptyNote.hidden = true;
  }
}

function isSafePreviewImgUrl(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) || /^\.\/icons\/[a-z0-9._-]+\.(?:svg|png|jpe?g|webp)$/i.test(s);
}

function applyDesktopRailState() {
  const mainEl = document.querySelector('.app-main');
  const collapsed = Boolean(state.desktopRailCollapsed);
  if (mainEl) {
    mainEl.classList.toggle('app-main--rail-collapsed', collapsed);
  }
  if (els.toggleDesktopRailBtn) {
    els.toggleDesktopRailBtn.setAttribute('aria-expanded', String(!collapsed));
    els.toggleDesktopRailBtn.classList.toggle('desktop-rail-toggle--collapsed', collapsed);
    els.toggleDesktopRailBtn.title = collapsed
      ? 'Mở bảng bộ lọc bên trái'
      : 'Thu gọn bảng bộ lọc để đọc rộng hơn';
  }
  applyPanelWidths();
}

function populateBriefingPortalChrome(briefing) {
  if (!briefing) return;
  const sources = Array.isArray(briefing.sources) ? briefing.sources : [];
  const storyItems = els.briefingBody
    ? Array.from(els.briefingBody.querySelectorAll('li.story-item'))
    : [];
  const sectionHeadings = els.briefingBody
    ? Array.from(els.briefingBody.querySelectorAll('h2'))
        .map((h) => h.textContent?.trim())
        .filter(Boolean)
    : [];

  storyItems.forEach((li, idx) => {
    if (!li.id) li.id = `story-card-${idx + 1}`;
  });

  const tf = briefing.timeframeLabel || briefing.timeframeId || '';
  const date = formatDateTime(briefing.createdAt);
  const headline = document.getElementById('briefingTitle');
  // Move the reporting dates into the dateline, keeping other parentheses in the title.
  const range = headline.textContent.match(/\s+\(([^()]*\d{1,2}\/\d{1,2}[^()]*)\)$/);
  if (range) headline.textContent = headline.textContent.slice(0, range.index);
  els.briefingHeroKicker.textContent = [
    briefing.isDemo ? 'Bản mẫu' : range?.[1] || date,
    tf && tf !== range?.[1] ? tf : '',
  ].filter(Boolean).join('  ·  ');

  const summary = [
    storyItems.length && `${storyItems.length} tin`,
    sectionHeadings.length && `${sectionHeadings.length} chuyên mục`,
    briefing.scanDepth && (briefing.scanDepth === 'standard' ? 'Nhanh gọn' : 'Quét rộng & sâu'),
  ].filter(Boolean);
  els.briefingLeadDeck.textContent = summary.join('  ·  ');
  els.briefingLeadDeck.hidden = !summary.length;

  // Build highlights before appending reader controls to each headline.
  const visualStories = [];
  const seenImgSrcs = new Set();
  for (const li of storyItems) {
    const imgEl = li.querySelector('.story-media-img');
    const srcAttr = imgEl?.getAttribute('src')?.trim() || '';
    if (!srcAttr || !isSafePreviewImgUrl(srcAttr) || seenImgSrcs.has(srcAttr)) continue;
    seenImgSrcs.add(srcAttr);

    const bodyEl = li.querySelector('.story-item-body') || li;
    const firstStrong = bodyEl.querySelector('strong');
    const rawText = (bodyEl.textContent || '').replace(/\s+/g, ' ').trim();
    const headline = firstStrong
      ? firstStrong.textContent.replace(/:\s*$/, '').trim()
      : rawText.slice(0, 96);
    const summaryRaw = firstStrong
      ? rawText.slice(firstStrong.textContent.length).replace(/^[:\s—–-]+/, '').trim()
      : rawText;
    let sectionTitle = '';
    const parentList = li.closest('ul, ol');
    let prev = parentList ? parentList.previousElementSibling : li.previousElementSibling;
    while (prev) {
      if (prev.tagName === 'H2') {
        sectionTitle = (prev.textContent || '').trim();
        break;
      }
      prev = prev.previousElementSibling;
    }
    const caption = li.querySelector('.story-media-caption')?.textContent?.trim() || '';
    visualStories.push({
      targetId: li.id,
      imgUrl: srcAttr,
      headline,
      summary: summaryRaw.slice(0, 125) + (summaryRaw.length > 125 ? '…' : ''),
      sectionTitle: sectionTitle || 'Tiêu điểm',
      caption,
    });
  }

  // Breaking Highlights strip ("Tiêu điểm nổi bật") — diverse visual stories across sections
  if (els.briefingHighlights && els.briefingHighlightsGrid) {
    els.briefingHighlightsGrid.innerHTML = '';
    const picked = [];
    const seenSections = new Set();
    for (const vs of visualStories) {
      if (picked.length >= 4) break;
      if (!seenSections.has(vs.sectionTitle)) {
        seenSections.add(vs.sectionTitle);
        picked.push(vs);
      }
    }
    for (const vs of visualStories) {
      if (picked.length >= 4) break;
      if (!picked.includes(vs)) picked.push(vs);
    }

    if (picked.length < 2) {
      els.briefingHighlights.hidden = true;
    } else {
      els.briefingHighlights.hidden = false;
      if (els.briefingHighlightsCount) {
        els.briefingHighlightsCount.textContent = `${picked.length} tin`;
      }
      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      for (const item of picked) {
        const cardBtn = document.createElement('button');
        cardBtn.type = 'button';
        cardBtn.className = 'highlight-card';

        const mediaBox = document.createElement('span');
        mediaBox.className = 'highlight-card-media';
        const img = document.createElement('img');
        img.className = 'highlight-card-img';
        img.src = item.imgUrl;
        img.alt = item.headline;
        img.width = 360;
        img.height = 225;
        img.loading = 'eager';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        mediaBox.appendChild(img);

        const bodyBox = document.createElement('span');
        bodyBox.className = 'highlight-card-body';

        const metaLine = document.createElement('span');
        metaLine.className = 'highlight-card-meta';
        metaLine.textContent = item.sectionTitle;

        const titleLine = document.createElement('span');
        titleLine.className = 'highlight-card-title';
        titleLine.textContent = item.headline;

        const descLine = document.createElement('span');
        descLine.className = 'highlight-card-desc';
        descLine.textContent = item.summary;

        bodyBox.appendChild(metaLine);
        bodyBox.appendChild(titleLine);
        if (item.summary) bodyBox.appendChild(descLine);
        cardBtn.appendChild(mediaBox);
        cardBtn.appendChild(bodyBox);

        cardBtn.addEventListener('click', () => {
          const targetEl = document.getElementById(item.targetId);
          if (!targetEl) return;
          targetEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
          targetEl.classList.remove('story-item--flash');
          void targetEl.offsetWidth;
          targetEl.classList.add('story-item--flash');
          window.setTimeout(() => targetEl.classList.remove('story-item--flash'), 1500);
        });

        els.briefingHighlightsGrid.appendChild(cardBtn);
      }
    }
  }

  if (els.briefingFooterMeta) {
    const storeText = state.localStoreStatus?.connected
      ? 'Đã đồng bộ kho JSON cục bộ'
      : 'Lưu cục bộ trên trình duyệt';
    els.briefingFooterMeta.textContent = `${storyItems.length} điểm tin · ${sources.length} nguồn đối chiếu · ${storeText}.`;
  }
}

function openSavedBriefing(briefing) {
  state.currentBriefing = briefing;
  state.activeView = 'briefing';
  renderActiveTab();
  renderBriefing();
  renderHistory();
  setMobileFiltersOpen(false);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function showEmptyCollection(list, tab, heading, hint) {
  const empty = document.createElement('div');
  empty.className = 'history-empty';
  const icon = tab.querySelector('svg').cloneNode(true);
  const title = document.createElement('strong');
  title.textContent = heading;
  const description = document.createElement('p');
  description.textContent = hint;
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'primary-btn';
  action.textContent = 'Đến bản tin';
  action.addEventListener('click', () => {
    els.tabBriefingBtn.click();
    els.tabBriefingBtn.focus();
  });
  empty.append(icon, title, description, action);
  list.appendChild(empty);
}

function renderBookmarks() {
  const list = getBookmarks();
  state.bookmarks = list;
  if (els.bookmarksCountBadge) {
    els.bookmarksCountBadge.textContent = String(list.length);
  }
  if (els.clearBookmarksBtn) {
    els.clearBookmarksBtn.disabled = list.length === 0;
  }
  if (!els.bookmarksList) return;
  els.bookmarksList.innerHTML = '';

  if (list.length === 0) {
    showEmptyCollection(els.bookmarksList, els.tabBookmarksBtn, 'Chưa có tin đã lưu',
      'Chọn “Lưu” bên dưới tin bạn muốn đọc lại. Bạn sẽ tìm thấy tin đó ở đây.');
    return;
  }

  for (const bm of list) {
    const card = document.createElement('div');
    card.className = 'bookmark-card';

    const main = document.createElement('div');
    main.className = 'bookmark-card-main';

    if (isSafePreviewImgUrl(bm.imageUrl)) {
      const thumb = document.createElement('div');
      thumb.className = 'bookmark-thumb';
      const img = document.createElement('img');
      img.src = bm.imageUrl;
      img.alt = bm.storyTitle || '';
      img.width = 168;
      img.height = 116;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      thumb.appendChild(img);
      main.appendChild(thumb);
    }

    const body = document.createElement('div');
    body.className = 'bookmark-body';

    const meta = document.createElement('div');
    meta.className = 'bookmark-meta';
    if (bm.sectionTitle) {
      const secSpan = document.createElement('span');
      secSpan.textContent = bm.sectionTitle;
      meta.appendChild(secSpan);
    }
    if (bm.timeframeLabel) {
      const tfSpan = document.createElement('span');
      tfSpan.textContent = bm.timeframeLabel;
      meta.appendChild(tfSpan);
    }
    if (bm.savedAt) {
      const dateSpan = document.createElement('span');
      dateSpan.textContent = `Lưu lúc ${formatDateTime(bm.savedAt)}`;
      meta.appendChild(dateSpan);
    }

    const titleEl = document.createElement('h3');
    titleEl.className = 'bookmark-title';
    titleEl.textContent = bm.storyTitle || 'Mẩu tin đã lưu';

    const snippetEl = document.createElement('p');
    snippetEl.className = 'bookmark-snippet';
    const text = String(bm.storyText || '');
    const rawSnippet = bm.storyTitle && text.startsWith(bm.storyTitle)
      ? text.slice(bm.storyTitle.length).replace(/^[:\s]+/, '')
      : text;
    snippetEl.textContent = rawSnippet.slice(0, 180) + (rawSnippet.length > 180 ? '…' : '');

    const actions = document.createElement('div');
    actions.className = 'bookmark-actions';

    if (bm.storyUrl && /^https?:\/\//i.test(bm.storyUrl)) {
      const extLink = document.createElement('a');
      extLink.className = 'bookmark-action-link';
      extLink.href = bm.storyUrl;
      extLink.target = '_blank';
      extLink.rel = 'noopener noreferrer';
      extLink.textContent = 'Đọc bài gốc ↗';
      actions.appendChild(extLink);
    }

    const sourceBriefing = state.history.find((h) => h.id === bm.briefingId);
    if (sourceBriefing) {
      const openBriefBtn = document.createElement('button');
      openBriefBtn.type = 'button';
      openBriefBtn.className = 'bookmark-action-link';
      openBriefBtn.textContent = 'Mở bản tin gốc';
      openBriefBtn.addEventListener('click', () => openSavedBriefing(sourceBriefing));
      actions.appendChild(openBriefBtn);
    }

    body.appendChild(meta);
    body.appendChild(titleEl);
    if (rawSnippet) body.appendChild(snippetEl);
    if (actions.children.length > 0) body.appendChild(actions);
    main.appendChild(body);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'history-delete-btn';
    delBtn.setAttribute('aria-label', 'Bỏ lưu mẩu tin này');
    delBtn.title = 'Bỏ lưu mẩu tin này';
    delBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
    delBtn.addEventListener('click', () => {
      const removed = bm;
      state.bookmarks = removeBookmark(bm.storyKey);
      renderBookmarks();
      if (state.currentBriefing?.id === removed.briefingId) {
        renderBriefing();
      }
      showToast('Đã bỏ lưu mẩu tin.', 'info', {
        duration: 5000,
        actionLabel: 'Hoàn tác',
        onAction: () => {
          state.bookmarks = restoreBookmarks([removed]);
          renderBookmarks();
          if (state.currentBriefing?.id === removed.briefingId) {
            renderBriefing();
          }
          showToast('Đã khôi phục mẩu tin đã lưu.', 'success');
        },
      });
    });

    card.dataset.searchText = normalizeForSearch(
      `${bm.storyTitle || ''} ${bm.storyText || ''} ${bm.sectionTitle || ''} ${bm.timeframeLabel || ''} ${bm.storyUrl || ''}`
    );
    card.appendChild(main);
    card.appendChild(delBtn);
    els.bookmarksList.appendChild(card);
  }
  filterBookmarksList();
}

function handleClearBookmarks() {
  const snapshot = getBookmarks().map((entry) => ({ ...entry }));
  if (snapshot.length === 0) return;
  state.bookmarks = clearBookmarks();
  renderBookmarks();
  if (state.currentBriefing) renderBriefing();
  showToast('Đã xóa toàn bộ mẩu tin đã lưu.', 'info', {
    duration: 6000,
    actionLabel: 'Hoàn tác',
    onAction: () => {
      state.bookmarks = restoreBookmarks(snapshot);
      renderBookmarks();
      if (state.currentBriefing) renderBriefing();
      showToast('Đã khôi phục các mẩu tin đã lưu.', 'success');
    },
  });
}

function filterHistoryList() {
  if (!els.historyList || !els.historyFilterInput) return;
  const seq = ++state.serverSearchSeq;
  const rawQuery = els.historyFilterInput.value.trim();
  const qNorm = normalizeForSearch(rawQuery);
  const cards = Array.from(els.historyList.querySelectorAll('.history-card'));
  const historyById = new Map(state.history.map((h) => [h.id, h]));

  let visibleCount = 0;
  for (const card of cards) {
    const existingExcerpt = card.querySelector('.history-match-excerpt');
    if (existingExcerpt) existingExcerpt.remove();

    const item = historyById.get(card.dataset.briefingId || '');
    if (!qNorm) {
      card.hidden = false;
      visibleCount += 1;
      continue;
    }

    const plainMd = String(item?.markdown || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*_`>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const metaText = `${item?.timeframeLabel || ''} ${item?.model || ''} ${(item?.topicLabels || []).join(' ')}`;
    const srcText = (item?.sources || []).map((s) => `${s.title || ''} ${s.uri || ''}`).join(' ');
    const qaMap = item ? getStoryQaForBriefing(item.id) : {};
    const qaText = Object.values(qaMap)
      .flat()
      .map((t) => `${t.question || ''} ${t.answer || ''}`)
      .join(' · ');

    const matches = [
      ['nội dung', plainMd],
      ['hỏi đáp Antigravity', qaText],
      ['nguồn', srcText],
      ['tiêu đề', metaText],
    ].filter(([, text]) => normalizeForSearch(text).includes(qNorm));

    const match = matches.length > 0;
    card.hidden = !match;
    if (match) {
      visibleCount += 1;
      const openBtn = card.querySelector('.history-card-main');
      const matchedIn = matches.map(([label]) => label);
      const excerpt = buildSearchExcerpt(matches[0][1], qNorm);
      if (openBtn && excerpt) {
        const excerptEl = document.createElement('div');
        excerptEl.className = 'history-match-excerpt';
        excerptEl.textContent = `[${matchedIn.join(', ')}] ${excerpt}`;
        openBtn.appendChild(excerptEl);
      }
    }
  }

  if (els.historySearchMeta) {
    if (!qNorm || cards.length === 0) {
      els.historySearchMeta.hidden = true;
      els.historySearchMeta.textContent = '';
    } else {
      els.historySearchMeta.hidden = false;
      els.historySearchMeta.textContent = `Tìm thấy ${visibleCount} bản tin khớp “${rawQuery}”`;
    }
  }

  let emptyNote = els.historyList.querySelector('.filter-empty-note');
  if (qNorm && visibleCount === 0 && cards.length > 0) {
    if (!emptyNote) {
      emptyNote = document.createElement('div');
      emptyNote.className = 'filter-empty-note';
      els.historyList.appendChild(emptyNote);
    }
    emptyNote.textContent = `Không có bản tin, nguồn hoặc ghi chú Antigravity nào khớp với “${rawQuery}”.`;
    emptyNote.hidden = false;
  } else if (emptyNote) {
    emptyNote.hidden = true;
  }

  if (state.serverSearchTimerId) {
    window.clearTimeout(state.serverSearchTimerId);
    state.serverSearchTimerId = null;
  }
  if (cards.length && qNorm && state.localStoreStatus?.connected && rawQuery.length >= 2) {
    state.serverSearchTimerId = window.setTimeout(async () => {
      try {
        const res = await searchArchiveOnServer(rawQuery);
        if (seq !== state.serverSearchSeq || !res || !els.historySearchMeta) return;
        const bCount = visibleCount;
        const bmCount = Array.isArray(res.bookmarks) ? res.bookmarks.length : 0;
        const qaCount = Array.isArray(res.qaMatches) ? res.qaMatches.length : 0;
        const extra = [];
        if (bmCount > 0) extra.push(`${bmCount} tin đã lưu`);
        if (qaCount > 0) extra.push(`${qaCount} lượt hỏi đáp Antigravity`);
        els.historySearchMeta.textContent = `Tìm thấy ${bCount} bản tin${extra.length ? ` · ${extra.join(' · ')}` : ''} khớp “${rawQuery}” (đã quét kho JSON cục bộ).`;
      } catch {
        // Ignore transient search error
      }
    }, 240);
  }
}

function renderBriefing() {
  const b = state.currentBriefing;
  if (!b) {
    state.lastRenderedBriefingId = null;
    state.qaStoryRegistry.clear();
    els.emptyState.hidden = false;
    els.briefingView.hidden = true;
    if (els.downloadMarkdownBtn) {
      els.downloadMarkdownBtn.disabled = true;
      els.downloadMarkdownBtn.title = 'Hãy tổng hợp hoặc mở một bản tin trước khi xuất PDF';
    }
    return;
  }

  els.emptyState.hidden = true;
  els.briefingView.hidden = false;
  if (els.downloadMarkdownBtn) {
    els.downloadMarkdownBtn.disabled = false;
    els.downloadMarkdownBtn.title = 'Xuất bản tin thành tệp PDF dàn trang như tờ báo';
  }

  if (b.id && b.id !== state.lastRenderedBriefingId) {
    state.lastRenderedBriefingId = b.id;
    if (state.briefingEnterTimerId) {
      window.clearTimeout(state.briefingEnterTimerId);
    }
    els.briefingView.classList.remove('briefing-view--entering');
    void els.briefingView.offsetWidth;
    els.briefingView.classList.add('briefing-view--entering');
    state.briefingEnterTimerId = window.setTimeout(() => {
      els.briefingView.classList.remove('briefing-view--entering');
      state.briefingEnterTimerId = null;
    }, 450);
  }

  const sources = Array.isArray(b.sources) ? b.sources : [];

  els.briefingBody.innerHTML = renderMarkdown(b.markdown, { sources });
  // The Markdown renderer maps both # and ## to h2. Promote only the document title.
  const heading = /^\s*#\s+/.test(b.markdown) && els.briefingBody.querySelector(':scope > h2:first-child');
  const headline = document.getElementById('briefingTitle');
  headline.textContent = heading?.textContent?.trim() || b.title ||
    (b.isDemo ? 'Chuyển động AI và công nghệ' : 'Bản tin AI và công nghệ');
  if (heading) heading.remove();
  buildBriefingToc();
  populateBriefingPortalChrome(b);
  attachStoryAskControls(b);

  if (els.briefingSourceStats) {
    els.briefingSourceStats.innerHTML = '';
    const stats = b.sourceStats && typeof b.sourceStats === 'object' ? b.sourceStats : {};
    const statEntries = Object.entries(stats).filter(([, count]) => Number(count) > 0);
    const totalSourcesCount = statEntries.reduce((acc, [, c]) => acc + Number(c), 0);
    const maxCount = statEntries.reduce((m, [, c]) => Math.max(m, Number(c)), 1);

    if (els.briefingIndexSourcesCount) {
      els.briefingIndexSourcesCount.textContent = String(totalSourcesCount);
    }

    for (const [packId, count] of statEntries) {
      const numVal = Number(count);
      const row = document.createElement('div');
      row.className = 'source-stat-row';

      const topRow = document.createElement('div');
      topRow.className = 'source-stat-row-top';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'source-stat-label';
      labelSpan.textContent = SOURCE_PACK_META.get(packId)?.label || packId;

      const numEl = document.createElement('strong');
      numEl.className = 'source-stat-value';
      numEl.textContent = String(numVal);

      topRow.appendChild(labelSpan);
      topRow.appendChild(numEl);

      const bar = document.createElement('div');
      bar.className = 'source-stat-bar';
      const fill = document.createElement('span');
      fill.className = 'source-stat-fill';
      fill.style.width = `${Math.max(4, Math.round((numVal / maxCount) * 100))}%`;
      bar.appendChild(fill);

      row.appendChild(topRow);
      row.appendChild(bar);
      els.briefingSourceStats.appendChild(row);
    }
  }

  state.briefingIndexTab =
    els.briefingToc && els.briefingToc.children.length >= 2 ? 'toc' : 'sources';
  state.briefingIndexExpanded = false;
  syncBriefingIndexUi();

  const inlineImageUrls = new Set();
  const mdImgRe = /!\[[^\]]*\]\(([^)\s]+)\)/g;
  let mdMatch;
  while ((mdMatch = mdImgRe.exec(b.markdown || '')) !== null) {
    inlineImageUrls.add(mdMatch[1].trim());
  }
  for (const renderedImg of els.briefingBody.querySelectorAll('img')) {
    const rawAttr = renderedImg.getAttribute('src');
    if (rawAttr) inlineImageUrls.add(rawAttr.trim());
    if (renderedImg.src) inlineImageUrls.add(renderedImg.src);
  }

  if (els.briefingGallery) {
    els.briefingGallery.innerHTML = '';
    const galleryItems = [];
    if (inlineImageUrls.size < 2) {
      const seenGalleryImgs = new Set();
      for (const src of sources) {
        if (galleryItems.length >= 4) break;
        const imgUrl = typeof src?.imageUrl === 'string' ? src.imageUrl.trim() : '';
        if (!imgUrl || inlineImageUrls.has(imgUrl) || seenGalleryImgs.has(imgUrl)) continue;
        seenGalleryImgs.add(imgUrl);
        galleryItems.push({ ...src, imageUrl: imgUrl });
      }
    }

    els.briefingGallery.hidden = galleryItems.length === 0;
    els.briefingGallery.classList.toggle('briefing-gallery--single', galleryItems.length === 1);

    for (const item of galleryItems) {
      const card = document.createElement('a');
      card.className = 'gallery-card';
      card.href = item.uri;
      card.target = '_blank';
      card.rel = 'noopener noreferrer';

      let host = '';
      try {
        host = new URL(item.uri).hostname.replace(/^www\./, '');
      } catch {
        host = '';
      }

      const media = document.createElement('div');
      media.className = 'gallery-media';

      const img = document.createElement('img');
      img.className = 'gallery-img';
      img.src = item.imageUrl;
      img.alt = item.title || host || 'Ảnh minh họa bản tin';
      img.width = 640;
      img.height = 360;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      media.appendChild(img);

      const caption = document.createElement('div');
      caption.className = 'gallery-caption';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'gallery-title';
      titleSpan.textContent = item.title || host || 'Nguồn tin';

      const hostSpan = document.createElement('span');
      hostSpan.className = 'gallery-host';
      hostSpan.textContent = host || 'Bài viết gốc';

      caption.appendChild(titleSpan);
      caption.appendChild(hostSpan);
      card.appendChild(media);
      card.appendChild(caption);
      els.briefingGallery.appendChild(card);
    }
  }

  els.sourcesSection.hidden = sources.length === 0;
  els.sourcesCount.textContent = String(sources.length);
  els.sourcesList.innerHTML = '';
  for (const src of sources) {
    const a = document.createElement('a');
    a.className = 'source-link';
    a.href = src.uri;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    let host = '';
    try {
      host = new URL(src.uri).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }

    if (typeof src.imageUrl === 'string' && src.imageUrl.trim()) {
      a.classList.add('source-link--with-thumb');
      const thumbWrap = document.createElement('span');
      thumbWrap.className = 'source-thumb';
      const thumbImg = document.createElement('img');
      thumbImg.className = 'source-thumb-img';
      thumbImg.src = src.imageUrl.trim();
      thumbImg.alt = '';
      thumbImg.width = 156;
      thumbImg.height = 104;
      thumbImg.loading = 'lazy';
      thumbImg.decoding = 'async';
      thumbImg.referrerPolicy = 'no-referrer';
      thumbWrap.appendChild(thumbImg);
      a.appendChild(thumbWrap);
    }

    const bodyWrap = document.createElement('span');
    bodyWrap.className = 'source-body';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'source-title';
    titleSpan.textContent = src.title || host || 'Nguồn';

    const hostSpan = document.createElement('span');
    hostSpan.className = 'source-host';
    hostSpan.innerHTML =
      `<span>${host ? host.replace(/</g, '&lt;') : 'Nguồn bài viết'}</span>` +
      '<svg class="source-ext-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>';

    bodyWrap.appendChild(titleSpan);
    bodyWrap.appendChild(hostSpan);
    a.appendChild(bodyWrap);
    a.dataset.searchText = `${src.title || ''} ${host} ${src.uri || ''}`.toLowerCase();
    els.sourcesList.appendChild(a);
  }
  if (els.sourcesFilterInput) {
    els.sourcesFilterInput.value = '';
  }
  filterSourcesList();

  const queries = Array.isArray(b.searchQueries) ? b.searchQueries : [];
  els.queriesSection.hidden = queries.length === 0;
  els.queriesList.innerHTML = '';
  for (const q of queries) {
    const li = document.createElement('li');
    li.textContent = q;
    els.queriesList.appendChild(li);
  }
}

function handleDeleteHistory(id = null) {
  if (!state.history.length) return;
  const all = id === null;
  const prevCurrent = state.currentBriefing;
  const currentRemoved = all || prevCurrent?.id === id;
  if (all || state.qaPendingThreadKey?.startsWith(`${id}::`)) abortAllStoryAskControllers();
  if (all || state.activeQaThread?.briefingId === id) {
    state.activeQaThread = null;
    if (els.qaInput) els.qaInput.value = '';
    renderQaActiveChat();
  }

  const deletion = removeHistoryWithUndo(id);
  state.history = deletion.history;
  const fallback = state.history[0] || null;
  const refresh = () => {
    renderHistory();
    renderBookmarks();
    renderQaThreadsList();
  };
  if (currentRemoved) {
    state.currentBriefing = fallback;
    renderBriefing();
  }
  refresh();
  showToast(all ? 'Đã xóa toàn bộ lịch sử bản tin.' : 'Đã xóa bản tin khỏi lịch sử.', 'info', {
    duration: 6000,
    actionLabel: 'Hoàn tác',
    onAction: () => {
      state.history = deletion.undo();
      if (currentRemoved && state.currentBriefing === fallback && state.history.includes(prevCurrent)) {
        state.currentBriefing = prevCurrent;
        renderBriefing();
      }
      refresh();
      showToast(all ? 'Đã khôi phục toàn bộ lịch sử bản tin.' : 'Đã khôi phục bản tin vào lịch sử.', 'success');
    },
  });
}

function renderHistory() {
  els.historyCountBadge.textContent = String(state.history.length);
  els.clearHistoryBtn.disabled = state.history.length === 0;
  els.historyList.innerHTML = '';

  if (state.history.length === 0) {
    showEmptyCollection(els.historyList, els.tabHistoryBtn, 'Chưa có lịch sử',
      'Các bản tin bạn tổng hợp và bản mẫu bạn mở sẽ được lưu ở đây.');
    filterHistoryList();
    return;
  }

  for (const item of state.history) {
    const card = document.createElement('div');
    card.className = `history-card ${
      state.currentBriefing?.id === item.id ? 'history-card--active' : ''
    }`;

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'history-card-main';
    openBtn.addEventListener('click', () => openSavedBriefing(item));

    const topRow = document.createElement('div');
    topRow.className = 'history-card-top';

    const tfBadge = document.createElement('span');
    tfBadge.className = 'byline-item byline-item--accent';
    tfBadge.textContent = item.timeframeLabel || item.timeframeId;
    topRow.appendChild(tfBadge);

    if (item.isDemo) {
      const demoBadge = document.createElement('span');
      demoBadge.className = 'byline-item byline-item--strong';
      demoBadge.textContent = 'Bản mẫu';
      topRow.appendChild(demoBadge);
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'byline-item byline-item--num history-time';
    timeEl.textContent = formatDateTime(item.createdAt);
    topRow.appendChild(timeEl);

    const topicsLine = document.createElement('div');
    topicsLine.className = 'history-topics';
    const markdown = item.markdown || '';
    const title = markdown.match(/^#\s+(.+)$/m)?.[1]?.replace(/[*_`]/g, '').trim();
    const topics = (item.topicLabels || []).join(' · ');
    topicsLine.textContent = title || item.title || (item.isDemo ? 'Bản tin mẫu' : topics || 'Bản tin AI');
    topicsLine.title = topics;

    const snippet = document.createElement('p');
    snippet.className = 'history-snippet';
    const lead = markdown.match(/^[-*+]\s+\*\*(.+?)\*\*/m)?.[1]?.replace(/:$/, '');
    const plain = lead || topics || markdown.replace(/[#*_>]/g, '').replace(/\s+/g, ' ').trim();
    snippet.textContent = plain.slice(0, 150) + (plain.length > 150 ? '…' : '');

    openBtn.appendChild(topRow);
    openBtn.appendChild(topicsLine);
    openBtn.appendChild(snippet);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'history-delete-btn';
    delBtn.setAttribute('aria-label', 'Xóa bản tin này');
    delBtn.title = 'Xóa bản tin này';
    delBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleDeleteHistory(item.id);
    });

    card.dataset.briefingId = item.id;
    card.dataset.searchText = `${item.timeframeLabel || ''} ${item.model || ''} ${topicsLine.textContent || ''} ${plain.slice(0, 180)}`.toLowerCase();
    card.appendChild(openBtn);
    card.appendChild(delBtn);
    els.historyList.appendChild(card);
  }
  filterHistoryList();
}

function restoreModalFocus() {
  if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
    state.lastFocusedEl.focus({ preventScroll: true });
  }
  state.lastFocusedEl = null;
}

function openDialog(modalEl, focusTarget) {
  if (!modalEl) return;
  const pendingTimer = modalCloseTimers.get(modalEl);
  if (pendingTimer) {
    window.clearTimeout(pendingTimer);
    modalCloseTimers.delete(modalEl);
  }
  if (modalEl.hidden || modalEl.dataset.state === 'closing') {
    if (modalEl.hidden) {
      state.lastFocusedEl = document.activeElement;
    }
    const card = modalEl.querySelector('.modal-card');
    if (card) {
      card.classList.remove('modal-card--dragging');
      card.style.transform = '';
    }
    modalEl.hidden = false;
    delete modalEl.dataset.state;
    document.documentElement.classList.add('modal-open');
    void modalEl.offsetHeight;
    window.requestAnimationFrame(() => {
      if (!modalEl.hidden) {
        modalEl.dataset.state = 'open';
      }
    });
    focusTarget?.focus({ preventScroll: true });
  }
}

function closeDialog(modalEl, immediateTransformExit = false) {
  if (!modalEl || modalEl.hidden || modalEl.dataset.state === 'closing') return;
  const card = modalEl.querySelector('.modal-card');
  const isMobileSheet = window.matchMedia('(max-width: 640px)').matches;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const delay = reduced ? 160 : isMobileSheet ? 270 : 190;

  modalEl.dataset.state = 'closing';
  if (card && !immediateTransformExit) {
    card.style.transform = '';
  }

  const timer = window.setTimeout(() => {
    modalCloseTimers.delete(modalEl);
    modalEl.hidden = true;
    delete modalEl.dataset.state;
    if (card) {
      card.classList.remove('modal-card--dragging');
      card.style.transform = '';
    }
    if (els.settingsModal?.hidden && els.installModal?.hidden) {
      document.documentElement.classList.remove('modal-open');
    }
    restoreModalFocus();
  }, delay);
  modalCloseTimers.set(modalEl, timer);
}

function attachSheetSwipe(modalEl, onDismiss) {
  const card = modalEl?.querySelector('.modal-card');
  if (!card) return;
  const handles = [
    modalEl.querySelector('.sheet-grabber'),
    modalEl.querySelector('.modal-header'),
  ].filter(Boolean);

  let activePointerId = null;
  let startY = 0;
  let startTime = 0;
  let lastY = 0;
  let lastTime = 0;
  let prevY = 0;
  let prevTime = 0;
  let currentDy = 0;

  const onPointerMove = (e) => {
    if (e.pointerId !== activePointerId) return;
    const rawDy = e.clientY - startY;
    const now = performance.now();
    prevY = lastY;
    prevTime = lastTime;
    lastY = e.clientY;
    lastTime = now;
    currentDy = rawDy;
    const applied =
      rawDy >= 0 ? rawDy : -Math.pow(Math.abs(rawDy), 0.68) * 1.3;
    card.style.transform = `translate3d(0, ${applied.toFixed(1)}px, 0)`;
  };

  const finishDrag = (e, cancelled = false) => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    card.classList.remove('modal-card--dragging');
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    const elapsed = Math.max(1, performance.now() - startTime);
    const avgVelocity = currentDy / elapsed;
    const sampleDt = Math.max(1, lastTime - prevTime);
    const instVelocity = Math.max(0, (lastY - prevY) / sampleDt);

    if (
      !cancelled &&
      (currentDy >= 96 || instVelocity > 0.45 || (currentDy > 24 && avgVelocity > 0.11))
    ) {
      card.style.transform = 'translate3d(0, 100%, 0)';
      onDismiss(true);
      return;
    }

    card.style.transform = '';
  };

  for (const handle of handles) {
    handle.addEventListener('pointerdown', (e) => {
      if (activePointerId !== null) return;
      if (!window.matchMedia('(max-width: 640px)').matches) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('button, a, input, select')) return;

      activePointerId = e.pointerId;
      startY = e.clientY;
      lastY = e.clientY;
      prevY = e.clientY;
      startTime = performance.now();
      lastTime = startTime;
      prevTime = startTime;
      currentDy = 0;
      card.classList.add('modal-card--dragging');
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {}
    });
    handle.addEventListener('pointermove', onPointerMove);
    handle.addEventListener('pointerup', (e) => finishDrag(e, false));
    handle.addEventListener('pointercancel', (e) => finishDrag(e, true));
  }
}

function openSettingsModal(hintMessage = '') {
  if (els.xBearerTokenInput) {
    els.xBearerTokenInput.value = state.settings.xBearerToken || '';
    els.xBearerTokenInput.type = 'password';
  }
  if (els.toggleXBearerBtn) {
    els.toggleXBearerBtn.textContent = 'Hiện';
  }
  if (els.xRssBridgeUrlInput) {
    els.xRssBridgeUrlInput.value = state.settings.xRssBridgeUrl || '';
  }

  renderCapabilitiesBadge();

  els.settingsStatusMsg.textContent = hintMessage;
  els.settingsStatusMsg.hidden = !hintMessage;
  openDialog(els.settingsModal, els.closeSettingsBtn);
}

function closeSettingsModal(immediateTransformExit = false) {
  closeDialog(els.settingsModal, immediateTransformExit);
}

function openInstallModal() {
  els.installPromptTriggerBtn.hidden = !state.deferredInstallPrompt;
  openDialog(els.installModal, els.closeInstallBtn);
}

function closeInstallModal(immediateTransformExit = false) {
  closeDialog(els.installModal, immediateTransformExit);
}

function updateLoadingProgress({ stage, label, query } = {}) {
  if (!els.loadingTitle) return;
  if (label) {
    els.loadingTitle.textContent = label;
  } else if (query) {
    els.loadingTitle.textContent = `Đang tìm kiếm: ${query}`;
  } else if (stage === 'synthesizing') {
    els.loadingTitle.textContent = 'Antigravity đang tổng hợp bản tin…';
  }
}

function setLoadingState(loading) {
  state.isLoading = loading;
  els.fetchBriefingBtn.disabled = loading;
  if (els.mobileFetchBtn) {
    els.mobileFetchBtn.disabled = loading;
    const labelSpan = els.mobileFetchBtn.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = loading ? 'Đang quét…' : 'Cập nhật tin';
    }
  }
  if (els.emptyFetchBtn) {
    els.emptyFetchBtn.disabled = loading;
  }
  if (els.footerRefreshBtn) {
    els.footerRefreshBtn.disabled = loading;
  }
  els.loadingBanner.hidden = !loading;
  els.cancelFetchBtn.hidden = !loading;
  document.getElementById('resultsRegion')?.setAttribute('aria-busy', String(loading));

  if (loading) {
    state.loadingStreamText = '';
    state.loadingStreamQueries = [];
    const defaultLabel = 'Antigravity đang quét nguồn và tổng hợp…';
    updateLoadingProgress({ stage: 'feeds', label: defaultLabel });
    els.errorBanner.hidden = true;
    if (window.innerWidth >= 1024) {
      if (state.desktopRailCollapsed) {
        state.desktopRailCollapsed = false;
        applyDesktopRailState();
      }
    } else {
      setMobileFiltersOpen(true);
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      els.loadingBanner.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
    state.loadingStartTime = Date.now();
    els.loadingElapsed.textContent = '0s';
    state.loadingTimerId = window.setInterval(() => {
      const sec = Math.floor((Date.now() - state.loadingStartTime) / 1000);
      els.loadingElapsed.textContent = `${sec}s`;
    }, 500);
  } else {
    if (state.loadingTimerId) {
      window.clearInterval(state.loadingTimerId);
      state.loadingTimerId = null;
    }
    if (window.innerWidth < 1024) {
      setMobileFiltersOpen(false);
    }
  }
}

function focusFilter(control) {
  els.errorBanner.hidden = true;
  if (window.innerWidth < 1024) {
    setMobileFiltersOpen(true);
  } else if (state.desktopRailCollapsed) {
    state.desktopRailCollapsed = false;
    applyDesktopRailState();
  }
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: 'center' });
}

async function handleFetchBriefing(options = {}) {
  if (state.isLoading) return;

  const selectedTopics = state.topics.filter((t) =>
    state.selection.selectedTopicIds.includes(t.id)
  );
  if (selectedTopics.length === 0) {
    focusFilter(els.selectAllTopicsBtn);
    showToast('Bạn hãy chọn ít nhất 1 chủ đề trước khi tìm tin.', 'warn');
    return;
  }

  if (validateCustomTimeframe()) {
    const range = state.selection.customTimeframe.mode === 'range';
    const dateInput = els.customTfFromDate.value && !els.customTfToDate.value
      ? els.customTfToDate : els.customTfFromDate;
    focusFilter(range ? dateInput : els.customTfAmount);
    return;
  }

  const agyReady = await ensureAntigravityReady();
  if (!agyReady) {
    els.errorText.textContent =
      'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity để tổng hợp tin.';
    els.errorBanner.hidden = false;
    if (window.innerWidth < 1024) {
      els.errorBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  const pinnedXUrls = els.pinnedXInput
    ? parsePinnedXUrlsFromText(els.pinnedXInput.value)
    : state.selection.pinnedXUrls || [];
  const forceRefresh = Boolean(options?.forceRefresh || els.bypassFeedCacheToggle?.checked);

  const controller = new AbortController();
  state.abortController = controller;
  setLoadingState(true);

  try {
    const briefing = await generateBriefing({
      providerMode: 'agy_cli',
      topics: selectedTopics,
      handles: state.handles,
      includeHandles: state.selection.includeHandles,
      customFocus: state.selection.customFocus,
      timeframeId: state.selection.timeframeId,
      customTimeframe: state.selection.customTimeframe,
      scanDepth: state.selection.scanDepth || 'deep',
      enabledSourcePacks: state.selection.enabledSourcePacks,
      pinnedXUrls,
      xBearerToken: state.settings.xBearerToken || '',
      xRssBridgeUrl: state.settings.xRssBridgeUrl || '',
      forceRefresh,
      onStage: (info) => updateLoadingProgress({ stage: info?.stage, label: info?.label }),
      onQuery: (query) => updateLoadingProgress({ stage: 'synthesizing', query }),
      signal: controller.signal,
    });

    updateLoadingProgress({ stage: 'done', label: 'Hoàn tất tổng hợp bản tin.' });
    state.history = addHistoryItem(briefing);
    openSavedBriefing(briefing);
    showToast(
      briefing.cacheInfo?.hit
        ? 'Đã cập nhật bản tin (nạp nhanh từ cache 10 phút)!'
        : 'Đã cập nhật bản tin mới nhất!',
      'success'
    );
  } catch (err) {
    if (err.name === 'AbortError') {
      showToast('Đã hủy tìm kiếm.');
    } else {
      els.errorText.textContent = err.message || 'Không thể tải tin tức lúc này.';
      els.errorBanner.hidden = false;
      if (window.innerWidth < 1024) {
        els.errorBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  } finally {
    state.abortController = null;
    setLoadingState(false);
  }
}

function handlePreviewDemo() {
  const demoCopy = {
    ...DEMO_BRIEFING,
    id: `demo-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  state.history = addHistoryItem(demoCopy);
  els.errorBanner.hidden = true;
  openSavedBriefing(demoCopy);
  showToast('Đang hiển thị bản tin mẫu (Demo).');
}

function setAddTopicOpen(open) {
  els.addTopicForm.hidden = !open;
  els.toggleAddTopicBtn.parentElement.hidden = open;
  els.toggleAddTopicBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    els.addTopicForm.scrollIntoView({ block: 'nearest' });
    els.newTopicLabel.focus({ preventScroll: true });
  } else {
    els.toggleAddTopicBtn.focus();
  }
}

function handleAddTopic(e) {
  e.preventDefault();
  const label = els.newTopicLabel.value.trim();
  const hint = els.newTopicHint.value.trim();
  if (!label) {
    showToast('Vui lòng nhập tên chủ đề.', 'warn');
    els.newTopicLabel.focus();
    return;
  }

  const id = `custom-${Date.now().toString(36)}`;
  const newTopic = {
    id,
    label,
    description: hint || 'Chủ đề tùy chỉnh',
    queryHint: hint || label,
    defaultSelected: true,
    isCustom: true,
  };

  els.topicsList.innerHTML = '';
  state.topics = saveTopics([...state.topics, newTopic]);
  state.selection = saveSelection({
    selectedTopicIds: [...state.selection.selectedTopicIds, id],
  });

  els.addTopicForm.reset();
  renderTopics(true);
  setAddTopicOpen(false);
  showToast(`Đã thêm chủ đề “${label}”.`, 'success');
}

function handleAddHandle() {
  const raw = els.newHandleInput.value.trim();
  if (!raw) return;
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return;

  state.handles = saveHandles([...state.handles, ...parts]);
  els.newHandleInput.value = '';
  renderHandles();
  showToast('Đã cập nhật danh sách tài khoản X.');
}

function handleSaveSettings(e) {
  e.preventDefault();

  const xBearerToken = (els.xBearerTokenInput?.value || '').trim();
  const rawBridgeUrl = (els.xRssBridgeUrlInput?.value || '').trim();
  let cleanBridgeUrl = '';
  if (rawBridgeUrl) {
    let parsedBridge;
    try {
      parsedBridge = new URL(rawBridgeUrl.replace(/\{handle\}/gi, 'OpenAI'));
    } catch {
      parsedBridge = null;
    }
    if (!parsedBridge || parsedBridge.protocol !== 'https:' || parsedBridge.username || parsedBridge.password) {
      els.settingsStatusMsg.textContent =
        'Custom RSS Bridge URL cho X phải dùng giao thức https:// hợp lệ (ví dụ: https://rsshub.app/twitter/user/{handle}).';
      els.settingsStatusMsg.hidden = false;
      els.xRssBridgeUrlInput?.focus();
      return;
    }
    cleanBridgeUrl = rawBridgeUrl;
  }

  state.settings = saveSettings({
    providerMode: 'agy_cli',
    userSelectedMode: true,
    xBearerToken,
    xRssBridgeUrl: cleanBridgeUrl,
  });

  renderApiStatus();
  closeSettingsModal();
  showToast('Đã lưu cài đặt AI News.', 'success');
}

function fallbackPrintNewspaperPdf(briefing) {
  const baseUrl = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}`;
  const html = buildNewspaperHtml(briefing, { baseUrl });
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.addEventListener('load', async () => {
    try {
      const win = iframe.contentWindow;
      if (win?.document?.fonts) {
        await Promise.race([
          win.document.fonts.ready,
          new Promise((r) => window.setTimeout(r, 1500)),
        ]);
      }
      win?.focus();
      win?.print();
    } finally {
      cleanup();
    }
  });
  iframe.srcdoc = html;
}

async function handleDownloadMarkdown() {
  if (!state.currentBriefing || els.downloadMarkdownBtn.disabled) return;
  const briefing = state.currentBriefing;
  const labelEl = els.downloadMarkdownBtn.querySelector('span');
  const originalLabel = labelEl ? labelEl.textContent : 'Xuất báo PDF';

  els.downloadMarkdownBtn.disabled = true;
  if (labelEl) labelEl.textContent = 'Đang dàn trang PDF…';

  const rawDate = briefing.createdAt ? new Date(briefing.createdAt) : new Date();
  const datePart = Number.isNaN(rawDate.getTime())
    ? new Date().toISOString().slice(0, 10)
    : rawDate.toISOString().slice(0, 10);
  const tfSlug = String(briefing.timeframeId || 'tin').replace(/[^a-z0-9_-]/gi, '');
  const filename = `AI-News-Ban-Tin-${tfSlug}-${datePart}.pdf`;

  try {
    const res = await fetch('./api/export-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ briefing }),
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/pdf')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('Đã xuất ấn phẩm báo PDF thành công!', 'success');
      return;
    }

    fallbackPrintNewspaperPdf(briefing);
    showToast('Đang mở hộp thoại in báo PDF (chọn “Save as PDF”).', 'info');
  } catch {
    fallbackPrintNewspaperPdf(briefing);
    showToast('Đang mở hộp thoại in báo PDF (chọn “Save as PDF”).', 'info');
  } finally {
    els.downloadMarkdownBtn.disabled = !state.currentBriefing;
    if (labelEl) labelEl.textContent = originalLabel;
  }
}

async function handleExportStore() {
  const isoDate = new Date().toISOString().slice(0, 10);
  const filename = `AI-News-Backup-${isoDate}.json`;
  try {
    if (state.localStoreStatus?.connected) {
      const res = await fetch('./api/store/export', { cache: 'no-store' });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast('Đã xuất tệp sao lưu JSON an toàn (không chứa API Key).', 'success');
        return;
      }
    }
    const storyQaMap = {};
    for (const h of state.history) {
      const threads = getStoryQaForBriefing(h.id);
      if (Object.keys(threads).length > 0) {
        storyQaMap[h.id] = { updatedAt: Date.now(), threads };
      }
    }
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      history: state.history,
      bookmarks: getBookmarks(),
      storyQa: storyQaMap,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Đã xuất tệp sao lưu JSON từ bộ nhớ trình duyệt.', 'success');
  } catch (err) {
    showToast(err?.message || 'Không thể xuất tệp sao lưu JSON.', 'error');
  }
}

async function handleImportStoreFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Cấu trúc tệp sao lưu JSON không hợp lệ.');
    }

    let snapshot = parsed;
    if (state.localStoreStatus?.connected) {
      const imported = await importArchiveBackupOnServer(parsed);
      snapshot = imported;
    }
    applyImportedStoreSnapshot(snapshot);
    state.history = getHistory();
    state.bookmarks = getBookmarks();
    if (!state.currentBriefing && state.history.length > 0) {
      state.currentBriefing = state.history[0];
    }
    renderBriefing();
    renderBookmarks();
    renderHistory();
    showToast(
      `Đã nhập sao lưu: ${state.history.length} bản tin, ${state.bookmarks.length} mẩu tin đã lưu.`,
      'success'
    );
  } catch (err) {
    showToast(err?.message || 'Tệp sao lưu JSON không hợp lệ.', 'error');
  } finally {
    if (els.importStoreFileInput) {
      els.importStoreFileInput.value = '';
    }
  }
}

function bindEvents() {
  els.apiStatusBtn?.addEventListener('click', () => openSettingsModal());
  els.openSettingsBtn.addEventListener('click', () => openSettingsModal());
  els.closeSettingsBtn.addEventListener('click', () => closeSettingsModal());
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });
  attachSheetSwipe(els.settingsModal, closeSettingsModal);

  els.installAppBtn.addEventListener('click', openInstallModal);
  els.closeInstallBtn.addEventListener('click', () => closeInstallModal());
  els.installModal.addEventListener('click', (e) => {
    if (e.target === els.installModal) closeInstallModal();
  });
  attachSheetSwipe(els.installModal, closeInstallModal);

  els.installPromptTriggerBtn.addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const result = await state.deferredInstallPrompt.userChoice;
    if (result?.outcome === 'accepted') {
      showToast('Đã gửi yêu cầu cài đặt AI News!', 'success');
      closeInstallModal();
    }
    state.deferredInstallPrompt = null;
    els.installPromptTriggerBtn.hidden = true;
  });

  els.themeToggleBtn.addEventListener('click', () => {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    state.settings = saveSettings({ theme: next });
    applyTheme(next);
  });

  els.selectAiTopicsBtn.addEventListener('click', () => {
    state.selection = saveSelection({
      selectedTopicIds: state.topics
        .filter((t) => t.category === 'ai')
        .map((t) => t.id),
    });
    syncTopicsSelection();
  });

  els.selectAllTopicsBtn.addEventListener('click', () => {
    state.selection = saveSelection({
      selectedTopicIds: state.topics.map((t) => t.id),
    });
    syncTopicsSelection();
  });

  els.clearTopicsBtn.addEventListener('click', () => {
    state.selection = saveSelection({ selectedTopicIds: [] });
    syncTopicsSelection();
  });

  els.toggleAddTopicBtn.addEventListener('click', () => setAddTopicOpen(true));
  els.cancelNewTopicBtn.addEventListener('click', () => setAddTopicOpen(false));
  els.addTopicForm.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.stopPropagation();
    setAddTopicOpen(false);
  });
  els.addTopicForm.addEventListener('submit', handleAddTopic);

  els.resetTopicsBtn.addEventListener('click', () => {
    state.topics = resetTopics();
    state.selection = saveSelection({
      selectedTopicIds: state.topics.filter((t) => t.defaultSelected).map((t) => t.id),
    });
    renderTopics(true);
    showToast('Đã khôi phục danh sách chủ đề mặc định.');
  });

  els.customFocusInput.value = state.selection.customFocus || '';
  els.customFocusInput.addEventListener('input', (e) => {
    state.selection = saveSelection({ customFocus: e.target.value });
  });

  const updateCustomTf = (patch) => {
    // Keep incomplete fields in the form instead of replacing them with storage defaults.
    const amount = Number(els.customTfAmount.value);
    state.selection = saveSelection({
      timeframeId: 'custom',
      customTimeframe: {
        ...state.selection.customTimeframe,
        ...(Number.isInteger(amount) && amount > 0 ? { amount } : {}),
        ...patch,
      },
    });
    renderCustomTimeframePanel({ editing: true });
    updateMobileFilterSummary();
  };

  els.customTfModeRelativeBtn.addEventListener('click', () => {
    updateCustomTf({ mode: 'relative' });
  });
  els.customTfModeRangeBtn.addEventListener('click', () => {
    updateCustomTf({ mode: 'range' });
  });
  const stepAmount = (step) => {
    const input = els.customTfAmount;
    const current = input.valueAsNumber;
    const next = Number.isFinite(current) ? Math.trunc(current) + step : 1;
    input.value = String(Math.max(1, Math.min(Number(input.max), next)));
    updateCustomTf({});
  };
  els.customTfDecrease.addEventListener('click', () => stepAmount(-1));
  els.customTfIncrease.addEventListener('click', () => stepAmount(1));
  els.customTfAmount.addEventListener('input', () => updateCustomTf({}));
  els.customTfUnit.addEventListener('change', (e) => {
    updateCustomTf({ unit: e.target.value });
  });
  els.customTfFromDate.addEventListener('input', (e) => {
    updateCustomTf(e.target.value ? { fromDate: e.target.value } : {});
  });
  els.customTfToDate.addEventListener('input', (e) => {
    updateCustomTf(e.target.value ? { toDate: e.target.value } : {});
  });

  els.includeHandlesToggle.addEventListener('change', (e) => {
    state.selection = saveSelection({ includeHandles: e.target.checked });
    renderHandles();
  });

  els.addHandleBtn.addEventListener('click', handleAddHandle);
  els.resetHandlesBtn.addEventListener('click', () => {
    state.handles = resetHandles();
    renderHandles();
    showToast('Đã khôi phục danh sách tài khoản X mặc định.');
  });
  els.newHandleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddHandle();
    }
  });

  els.fetchBriefingBtn.addEventListener('click', () => handleFetchBriefing());
  els.cancelFetchBtn.addEventListener('click', () => {
    state.abortController?.abort();
  });
  els.previewDemoBtn.addEventListener('click', handlePreviewDemo);

  const selectView = (view) => {
    state.activeView = view;
    renderActiveTab();
    if (view === 'bookmarks') renderBookmarks();
    setMobileFiltersOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  els.tabBriefingBtn.addEventListener('click', () => selectView('briefing'));
  els.tabBookmarksBtn.addEventListener('click', () => selectView('bookmarks'));
  els.tabHistoryBtn.addEventListener('click', () => selectView('history'));

  const viewTabsList = els.tabBriefingBtn.parentElement;
  if (viewTabsList) {
    viewTabsList.addEventListener('keydown', (e) => {
      const order = ['briefing', 'bookmarks', 'history'];
      const tabBtns = [els.tabBriefingBtn, els.tabBookmarksBtn, els.tabHistoryBtn];
      const idx = order.indexOf(state.activeView);
      if (idx < 0) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = order.length - 1;
      if (nextIdx < 0) return;
      e.preventDefault();
      selectView(order[nextIdx]);
      tabBtns[nextIdx]?.focus();
    });
  }

  els.downloadMarkdownBtn.addEventListener('click', handleDownloadMarkdown);

  if (els.briefingPanel) {
    const hideImageWrapper = (imgEl) => {
      const wrapper = imgEl.closest(
        '.story-media, .editorial-figure, .editorial-inline-figure, .gallery-card, .source-thumb, .highlight-card'
      );
      if (wrapper) {
        wrapper.hidden = true;
        if (wrapper.classList.contains('highlight-card') && els.briefingHighlights && els.briefingHighlightsGrid) {
          const visibleHl = els.briefingHighlightsGrid.querySelectorAll('.highlight-card:not([hidden])');
          els.briefingHighlightsCount.textContent = `${visibleHl.length} tin`;
          if (visibleHl.length < 2) {
            els.briefingHighlights.hidden = true;
          }
        }
        if (wrapper.classList.contains('story-media')) {
          wrapper.closest('.story-item')?.classList.remove('story-item--with-media');
        }
        if (wrapper.classList.contains('source-thumb')) {
          wrapper.closest('.source-link')?.classList.remove('source-link--with-thumb');
        }
        if (wrapper.classList.contains('gallery-card') && els.briefingGallery) {
          const visibleCards = els.briefingGallery.querySelectorAll('.gallery-card:not([hidden])');
          if (visibleCards.length === 0) {
            els.briefingGallery.hidden = true;
          } else {
            els.briefingGallery.classList.toggle('briefing-gallery--single', visibleCards.length === 1);
          }
        }
      }
    };

    els.briefingPanel.addEventListener(
      'error',
      (e) => {
        if (e.target && e.target.tagName === 'IMG') {
          hideImageWrapper(e.target);
        }
      },
      true
    );

    els.briefingPanel.addEventListener(
      'load',
      (e) => {
        const img = e.target;
        if (
          img &&
          img.tagName === 'IMG' &&
          img.naturalWidth > 0 &&
          (img.naturalWidth < 64 || img.naturalHeight < 48)
        ) {
          hideImageWrapper(img);
        }
      },
      true
    );
  }

  els.clearHistoryBtn.addEventListener('click', () => handleDeleteHistory());

  if (els.toggleXBearerBtn && els.xBearerTokenInput) {
    els.toggleXBearerBtn.addEventListener('click', () => {
      const isPassword = els.xBearerTokenInput.type === 'password';
      els.xBearerTokenInput.type = isPassword ? 'text' : 'password';
      els.toggleXBearerBtn.textContent = isPassword ? 'Ẩn' : 'Hiện';
    });
  }
  if (els.toggleMobileFiltersBtn) {
    els.toggleMobileFiltersBtn.addEventListener('click', () => {
      setMobileFiltersOpen(!state.mobileFiltersOpen);
    });
  }
  if (els.mobileFetchBtn) {
    els.mobileFetchBtn.addEventListener('click', () => handleFetchBriefing());
  }
  if (els.bookmarksPanel) {
    els.bookmarksPanel.addEventListener(
      'error',
      (e) => {
        if (e.target && e.target.tagName === 'IMG') {
          const thumb = e.target.closest('.bookmark-thumb');
          if (thumb) thumb.hidden = true;
        }
      },
      true
    );
  }
  if (els.clearBookmarksBtn) {
    els.clearBookmarksBtn.addEventListener('click', handleClearBookmarks);
  }
  if (els.bookmarksFilterInput) {
    els.bookmarksFilterInput.addEventListener('input', filterBookmarksList);
  }
  if (els.exportStoreBtn) {
    els.exportStoreBtn.addEventListener('click', handleExportStore);
  }
  if (els.importStoreBtn && els.importStoreFileInput) {
    els.importStoreBtn.addEventListener('click', () => {
      els.importStoreFileInput.click();
    });
    els.importStoreFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleImportStoreFile(file);
    });
  }
  if (els.toggleDesktopRailBtn) {
    els.toggleDesktopRailBtn.addEventListener('click', () => {
      state.desktopRailCollapsed = !state.desktopRailCollapsed;
      try {
        window.localStorage.setItem('ai_radar_v1_rail_collapsed', state.desktopRailCollapsed ? '1' : '0');
      } catch {
        // ignore storage error
      }
      applyDesktopRailState();
    });
  }
  if (els.emptyFetchBtn) {
    els.emptyFetchBtn.addEventListener('click', () => handleFetchBriefing());
  }
  if (els.emptyDemoBtn) {
    els.emptyDemoBtn.addEventListener('click', handlePreviewDemo);
  }
  if (els.footerExportPdfBtn) {
    els.footerExportPdfBtn.addEventListener('click', handleDownloadMarkdown);
  }
  if (els.footerRefreshBtn) {
    els.footerRefreshBtn.addEventListener('click', () => handleFetchBriefing());
  }
  if (els.openQaDrawerBtn) {
    els.openQaDrawerBtn.addEventListener('click', () => {
      if (state.qaDrawerOpen) {
        setQaDrawerOpen(false);
      } else {
        state.qaLastTriggerEl = els.openQaDrawerBtn;
        const hasSaved = getAllStoryQaThreads().length > 0;
        setQaDrawerOpen(true, {
          subTab: state.activeQaThread ? 'chat' : hasSaved ? 'list' : 'chat',
          focusInput: Boolean(state.activeQaThread),
        });
      }
    });
  }
  if (els.closeQaDrawerBtn) {
    els.closeQaDrawerBtn.addEventListener('click', () => setQaDrawerOpen(false));
  }
  if (els.qaDrawerBackdrop) {
    els.qaDrawerBackdrop.addEventListener('click', () => setQaDrawerOpen(false));
  }
  attachPanelResizer(els.leftRailResizer, 'left');
  attachPanelResizer(els.qaDrawerResizer, 'right');
  window.addEventListener('resize', () => applyPanelWidths());
  if (els.qaSubTabChatBtn) {
    els.qaSubTabChatBtn.addEventListener('click', () => setQaSubTab('chat'));
  }
  if (els.qaSubTabListBtn) {
    els.qaSubTabListBtn.addEventListener('click', () => setQaSubTab('list'));
  }
  if (els.qaEmptyOpenListBtn) {
    els.qaEmptyOpenListBtn.addEventListener('click', () => setQaSubTab('list'));
  }
  if (els.qaThreadsSearchInput) {
    els.qaThreadsSearchInput.addEventListener('input', renderQaThreadsList);
  }
  if (els.qaContextBanner) {
    els.qaContextBanner.addEventListener('click', () => {
      const sel = window.getSelection ? window.getSelection().toString() : '';
      if (sel && sel.trim().length > 0) return;
      openActiveQaSource();
    });
  }
  if (els.qaContextStory) {
    els.qaContextStory.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openActiveQaSource();
      }
    });
  }
  if (els.qaContextThumb) {
    els.qaContextThumb.addEventListener('error', () => {
      if (els.qaContextThumbWrap) els.qaContextThumbWrap.hidden = true;
      if (els.qaContextStory) els.qaContextStory.classList.add('qa-context-story--no-thumb');
    });
  }
  if (els.qaSubmitBtn) {
    els.qaSubmitBtn.addEventListener('click', (e) => {
      if (state.qaPendingThreadKey) {
        e.preventDefault();
        abortAllStoryAskControllers();
        syncQaComposerPendingState();
      }
    });
  }
  if (els.qaComposerForm) {
    els.qaComposerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitQaDrawerQuestion(els.qaInput?.value || '');
    });
  }
  if (els.sourcePacksAllBtn) {
    els.sourcePacksAllBtn.addEventListener('click', () => {
      state.selection = saveSelection({
        enabledSourcePacks: DEFAULT_SOURCE_PACKS.map((p) => p.id),
      });
      renderSourcePacks();
    });
  }
  if (els.sourcePacksMinimalBtn) {
    els.sourcePacksMinimalBtn.addEventListener('click', () => {
      state.selection = saveSelection({
        enabledSourcePacks: ['x_social', 'official_labs', 'dev_oss'],
      });
      renderSourcePacks();
    });
  }
  if (els.pinnedXInput) {
    els.pinnedXInput.addEventListener('change', () => {
      const urls = parsePinnedXUrlsFromText(els.pinnedXInput.value);
      state.selection = saveSelection({ pinnedXUrls: urls });
    });
  }
  if (els.sourcesFilterInput) {
    els.sourcesFilterInput.addEventListener('input', filterSourcesList);
  }
  if (els.historyFilterInput) {
    els.historyFilterInput.addEventListener('input', filterHistoryList);
  }
  if (els.briefingIndexTabToc) {
    els.briefingIndexTabToc.addEventListener('click', () => selectBriefingIndexTab('toc'));
    els.briefingIndexTabToc.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && els.briefingIndexTabSources && !els.briefingIndexTabSources.hidden) {
        e.preventDefault();
        state.briefingIndexTab = 'sources';
        syncBriefingIndexUi();
        els.briefingIndexTabSources.focus();
      }
    });
  }
  if (els.briefingIndexTabSources) {
    els.briefingIndexTabSources.addEventListener('click', () => selectBriefingIndexTab('sources'));
    els.briefingIndexTabSources.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && els.briefingIndexTabToc && !els.briefingIndexTabToc.hidden) {
        e.preventDefault();
        state.briefingIndexTab = 'toc';
        syncBriefingIndexUi();
        els.briefingIndexTabToc.focus();
      }
    });
  }
  if (els.briefingIndexToggleBtn) {
    els.briefingIndexToggleBtn.addEventListener('click', () => {
      setBriefingIndexExpanded(!state.briefingIndexExpanded);
    });
  }
  document.getElementById('settingsForm').addEventListener('submit', handleSaveSettings);

  els.errorBanner.addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-error-action]');
    if (!actionBtn) return;
    if (actionBtn.dataset.errorAction === 'settings') {
      openSettingsModal();
    } else if (actionBtn.dataset.errorAction === 'dismiss') {
      els.errorBanner.hidden = true;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.settingsModal.hidden && els.settingsModal.dataset.state !== 'closing') {
        closeSettingsModal();
        return;
      }
      if (!els.installModal.hidden && els.installModal.dataset.state !== 'closing') {
        closeInstallModal();
        return;
      }
      if (state.qaDrawerOpen) {
        setQaDrawerOpen(false);
      }
      return;
    }
    if (e.key === 'Tab') {
      const activeModal = !els.settingsModal.hidden
        ? els.settingsModal
        : !els.installModal.hidden
          ? els.installModal
          : null;
      if (!activeModal) return;
      const focusables = Array.from(
        activeModal.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.hidden && el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    els.installPromptTriggerBtn.hidden = false;
  });
}

function startLocalAutoReload() {
  const host = window.location.hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') return;

  let knownVersion = null;
  let pendingReload = false;
  let notifiedPending = false;

  const isUserBusy = () => {
    if (state.isLoading) return true;
    if (els.settingsModal && !els.settingsModal.hidden) return true;
    if (els.installModal && !els.installModal.hidden) return true;
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return true;
    }
    return false;
  };

  const checkVersion = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const res = await fetch('./api/version', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.version) return;

      if (knownVersion === null) {
        knownVersion = data.version;
        return;
      }

      if (data.version !== knownVersion) {
        knownVersion = data.version;
        pendingReload = true;
      }

      if (pendingReload) {
        if (!isUserBusy()) {
          pendingReload = false;
          showToast('Đang tự động cập nhật bản mới…', 'info');
          window.setTimeout(() => {
            window.location.reload();
          }, 250);
        } else if (!notifiedPending) {
          notifiedPending = true;
          showToast('Có bản cập nhật mới, trang sẽ tự làm mới sau khi hoàn tất.', 'info');
        }
      }
    } catch {
      // Ignore transient errors while node --watch restarts
    }
  };

  checkVersion();
  window.setInterval(checkVersion, 2500);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkVersion();
    }
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

async function init() {
  cacheElements();
  if (els.installAppBtn && isNativeDesktopApp()) {
    els.installAppBtn.hidden = true;
  }
  try {
    state.desktopRailCollapsed = window.localStorage.getItem('ai_radar_v1_rail_collapsed') === '1';
  } catch {
    state.desktopRailCollapsed = false;
  }
  applyDesktopRailState();
  applyTheme(state.settings.theme);
  renderApiStatus();
  renderTopics();
  renderTimeframes();
  renderScanDepths({ instant: true });
  renderSourcePacks();
  renderHandles();
  syncPinnedXInput();
  updateMobileFilterSummary();
  setMobileFiltersOpen(false);

  if (state.history.length > 0) {
    state.currentBriefing = state.history[0];
  }
  renderActiveTab();
  renderBriefing();
  renderBookmarks();
  renderHistory();
  syncQaBadges();
  syncLocalStoreStatusUi();
  bindEvents();
  registerServiceWorker();
  startLocalAutoReload();

  const [caps, storeState] = await Promise.all([
    checkServerCapabilities(),
    hydrateStoreFromServer(),
  ]);
  state.capabilities = caps;
  state.capabilitiesChecked = true;
  state.localStoreStatus = {
    connected: Boolean(storeState?.connected),
    storePath: storeState?.storePath || '',
  };
  if (storeState?.connected) {
    state.history = storeState.history || getHistory();
    state.bookmarks = storeState.bookmarks || getBookmarks();
    if (!state.currentBriefing && state.history.length > 0) {
      state.currentBriefing = state.history[0];
    }
    renderBriefing();
    renderBookmarks();
    renderHistory();
    syncQaBadges();
    if (state.qaDrawerOpen) {
      if (state.qaSubTab === 'list') renderQaThreadsList();
      else renderQaActiveChat();
    }
  }
  syncLocalStoreStatusUi();
  renderApiStatus();
  renderCapabilitiesBadge();
}

init();
