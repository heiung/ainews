import {
  DEFAULT_FOSTA_BASE_URL,
  DEFAULT_FOSTA_MODELS,
  DEFAULT_HANDLES,
  DEFAULT_MODELS,
  DEFAULT_SOURCE_PACKS,
  DEFAULT_TOPICS,
} from './config.js';

const PREFIX = 'ai_radar_v1_';
const KEYS = {
  SETTINGS: `${PREFIX}settings`,
  TOPICS: `${PREFIX}topics`,
  TOPICS_MIGRATED_V2: `${PREFIX}topics_v2_migrated`,
  TOPICS_MIGRATED_V3: `${PREFIX}topics_v3_migrated`,
  HANDLES: `${PREFIX}handles`,
  HANDLES_MIGRATED_V2: `${PREFIX}handles_v2_migrated`,
  SELECTION: `${PREFIX}selection`,
  HISTORY: `${PREFIX}history`,
  STORY_QA: `${PREFIX}story_qa`,
  BOOKMARKS: `${PREFIX}bookmarks`,
  PANEL_WIDTHS: `${PREFIX}panel_widths`,
};

export const DEFAULT_PANEL_WIDTHS = { left: 344, right: 420 };

const MAX_HISTORY = 200;
const MAX_LOCAL_HISTORY_MIRROR = 50;
const MAX_BOOKMARKS = 300;
const MAX_STORY_QA_BRIEFINGS = 60;

const IS_LOCAL_BACKEND =
  typeof window !== 'undefined' &&
  (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');

let memoryHistory = null;
let memoryBookmarks = null;
let memoryStoryQa = null;
let serverStoreConnected = false;
let serverStorePath = '';
let pendingSyncFlags = {
  history: false,
  bookmarks: false,
  storyQa: false,
  replaceHistory: false,
  replaceBookmarks: false,
  replaceStoryQa: false,
};
let syncTimerId = null;

function flushServerStoreSync() {
  syncTimerId = null;
  if (!IS_LOCAL_BACKEND || !serverStoreConnected) return;

  const payload = {};
  if (pendingSyncFlags.history) {
    payload.history = memoryHistory ?? getHistory();
    if (pendingSyncFlags.replaceHistory) payload.replaceHistory = true;
  }
  if (pendingSyncFlags.bookmarks) {
    payload.bookmarks = memoryBookmarks ?? getBookmarks();
    if (pendingSyncFlags.replaceBookmarks) payload.replaceBookmarks = true;
  }
  if (pendingSyncFlags.storyQa) {
    payload.storyQa = memoryStoryQa ?? readJSON(KEYS.STORY_QA, {});
    if (pendingSyncFlags.replaceStoryQa) payload.replaceStoryQa = true;
  }

  pendingSyncFlags = {
    history: false,
    bookmarks: false,
    storyQa: false,
    replaceHistory: false,
    replaceBookmarks: false,
    replaceStoryQa: false,
  };

  if (Object.keys(payload).length === 0) return;

  fetch('./api/store', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

function scheduleServerStoreSync(flags = {}) {
  if (!IS_LOCAL_BACKEND || !serverStoreConnected) return;
  if (flags.history) pendingSyncFlags.history = true;
  if (flags.bookmarks) pendingSyncFlags.bookmarks = true;
  if (flags.storyQa) pendingSyncFlags.storyQa = true;
  if (flags.replaceHistory) pendingSyncFlags.replaceHistory = true;
  if (flags.replaceBookmarks) pendingSyncFlags.replaceBookmarks = true;
  if (flags.replaceStoryQa) pendingSyncFlags.replaceStoryQa = true;

  if (syncTimerId) window.clearTimeout(syncTimerId);
  syncTimerId = window.setTimeout(flushServerStoreSync, 280);
}

function writeHistoryMirror(list) {
  if (!writeJSON(KEYS.HISTORY, list)) {
    writeJSON(KEYS.HISTORY, list.slice(0, MAX_LOCAL_HISTORY_MIRROR));
  }
}

function readJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const VALID_MODES = new Set(['rss_fosta', 'rss_gemini', 'agy_cli', 'gemini_grounding']);

export function getSettings() {
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const saved = readJSON(KEYS.SETTINGS, {});
  const savedKey = typeof saved.apiKey === 'string' ? saved.apiKey : '';
  const userSelectedMode = Boolean(saved.userSelectedMode);
  const keepSavedMode =
    VALID_MODES.has(saved.providerMode) &&
    !(saved.providerMode === 'rss_gemini' && !savedKey.trim() && !userSelectedMode);

  const rawFostaBaseUrl =
    typeof saved.fostaBaseUrl === 'string' && saved.fostaBaseUrl.trim()
      ? saved.fostaBaseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_FOSTA_BASE_URL;

  return {
    apiKey: savedKey,
    providerMode: 'agy_cli',
    userSelectedMode: true,
    model:
      typeof saved.model === 'string' && saved.model.trim()
        ? saved.model.trim()
        : DEFAULT_MODELS[0].id,
    fostaBaseUrl: rawFostaBaseUrl,
    fostaApiKey: typeof saved.fostaApiKey === 'string' ? saved.fostaApiKey : '',
    fostaModel:
      typeof saved.fostaModel === 'string' && saved.fostaModel.trim()
        ? saved.fostaModel.trim()
        : DEFAULT_FOSTA_MODELS[0].id,
    fostaCustomModels: Array.isArray(saved.fostaCustomModels)
      ? saved.fostaCustomModels.filter((m) => typeof m === 'string' && m.trim())
      : [],
    theme: saved.theme === 'dark' || saved.theme === 'light'
      ? saved.theme
      : prefersDark
        ? 'dark'
        : 'light',
    customModels: Array.isArray(saved.customModels)
      ? saved.customModels.filter((m) => typeof m === 'string' && m.trim())
      : [],
    xBearerToken: typeof saved.xBearerToken === 'string' ? saved.xBearerToken.trim() : '',
    xRssBridgeUrl: typeof saved.xRssBridgeUrl === 'string' ? saved.xRssBridgeUrl.trim() : '',
  };
}

export function saveSettings(partial) {
  const current = getSettings();
  const next = { ...current, ...partial };
  writeJSON(KEYS.SETTINGS, next);
  return next;
}

export function getPanelWidths() {
  const saved = readJSON(KEYS.PANEL_WIDTHS, {});
  const left = Number.parseInt(saved?.left, 10);
  const right = Number.parseInt(saved?.right, 10);
  return {
    left: Number.isFinite(left) && left > 0 ? left : DEFAULT_PANEL_WIDTHS.left,
    right: Number.isFinite(right) && right > 0 ? right : DEFAULT_PANEL_WIDTHS.right,
  };
}

export function savePanelWidths(partial = {}) {
  const current = getPanelWidths();
  const nextLeft = Number.parseInt(partial.left, 10);
  const nextRight = Number.parseInt(partial.right, 10);
  const next = {
    left: Number.isFinite(nextLeft) && nextLeft > 0 ? nextLeft : current.left,
    right: Number.isFinite(nextRight) && nextRight > 0 ? nextRight : current.right,
  };
  writeJSON(KEYS.PANEL_WIDTHS, next);
  return next;
}

export function getTopics() {
  const saved = readJSON(KEYS.TOPICS, null);
  if (!Array.isArray(saved) || saved.length === 0) {
    try {
      window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V2, '1');
      window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V3, '1');
    } catch {
      // ignore
    }
    return DEFAULT_TOPICS.map((t) => ({ ...t }));
  }

  const valid = saved.filter(
    (t) => t && typeof t.id === 'string' && typeof t.label === 'string'
  );

  let migratedV2 = false;
  let migratedV3 = false;
  try {
    migratedV2 = window.localStorage.getItem(KEYS.TOPICS_MIGRATED_V2) === '1';
    migratedV3 = window.localStorage.getItem(KEYS.TOPICS_MIGRATED_V3) === '1';
  } catch {
    migratedV2 = false;
    migratedV3 = false;
  }

  if (!migratedV2 || !migratedV3) {
    const defaultById = new Map(DEFAULT_TOPICS.map((t) => [t.id, t]));
    const existingIds = new Set(valid.map((t) => t.id));
    const newlyAddedIds = [];

    const updated = valid.map((t) => {
      const def = defaultById.get(t.id);
      if (def && !t.isCustom) {
        return { ...def };
      }
      return {
        ...t,
        category: t.category || (t.isCustom ? 'tech' : 'ai'),
      };
    });

    for (const def of DEFAULT_TOPICS) {
      if (!existingIds.has(def.id)) {
        updated.push({ ...def });
        newlyAddedIds.push(def.id);
      }
    }

    saveTopics(updated);

    if (newlyAddedIds.length > 0) {
      const savedSel = readJSON(KEYS.SELECTION, null);
      if (savedSel && Array.isArray(savedSel.selectedTopicIds)) {
        const mergedIds = Array.from(
          new Set([...savedSel.selectedTopicIds, ...newlyAddedIds])
        );
        writeJSON(KEYS.SELECTION, { ...savedSel, selectedTopicIds: mergedIds });
      }
    }

    try {
      window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V2, '1');
      window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V3, '1');
    } catch {
      // ignore
    }
    return updated;
  }

  return valid.map((t) => ({
    ...t,
    category: t.category || (t.isCustom ? 'tech' : 'ai'),
  }));
}

export function saveTopics(topics) {
  writeJSON(KEYS.TOPICS, topics);
  return topics;
}

export function resetTopics() {
  const fresh = DEFAULT_TOPICS.map((t) => ({ ...t }));
  writeJSON(KEYS.TOPICS, fresh);
  try {
    window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V2, '1');
    window.localStorage.setItem(KEYS.TOPICS_MIGRATED_V3, '1');
  } catch {
    // ignore
  }
  return fresh;
}

export function getHandles() {
  const saved = readJSON(KEYS.HANDLES, null);
  if (!Array.isArray(saved)) {
    return [...DEFAULT_HANDLES];
  }

  let migratedFlag = false;
  try {
    migratedFlag = window.localStorage.getItem(KEYS.HANDLES_MIGRATED_V2) === '1';
  } catch {
    migratedFlag = false;
  }

  const cleaned = saved.filter((h) => typeof h === 'string' && h.trim().length > 0);
  if (!migratedFlag) {
    const mapped = cleaned.map((h) =>
      h.trim().toLowerCase() === '@wangbanxian' ? '@zhuxufng154415' : h.trim()
    );
    const merged = saveHandles([...DEFAULT_HANDLES, ...mapped]);
    try {
      window.localStorage.setItem(KEYS.HANDLES_MIGRATED_V2, '1');
    } catch {
      // ignore storage error
    }
    return merged;
  }

  return cleaned;
}

export function resetHandles() {
  const fresh = saveHandles([...DEFAULT_HANDLES]);
  try {
    window.localStorage.setItem(KEYS.HANDLES_MIGRATED_V2, '1');
  } catch {
    // ignore storage error
  }
  return fresh;
}

export function saveHandles(handles) {
  const cleaned = [];
  const seen = new Set();
  for (const h of handles) {
    if (typeof h !== 'string') continue;
    let normalized = h.trim();
    if (!normalized) continue;
    if (!normalized.startsWith('@')) {
      normalized = `@${normalized.replace(/^@+/, '')}`;
    }
    const lower = normalized.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      cleaned.push(normalized);
    }
  }
  writeJSON(KEYS.HANDLES, cleaned);
  return cleaned;
}

function formatVnDateIso(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getDefaultCustomTimeframe() {
  const now = new Date();
  const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
  return {
    mode: 'relative',
    amount: 5,
    unit: 'days',
    fromDate: formatVnDateIso(fiveDaysAgo),
    toDate: formatVnDateIso(now),
  };
}

function normalizeCustomTimeframe(raw) {
  const def = getDefaultCustomTimeframe();
  if (!raw || typeof raw !== 'object') return def;

  const mode = raw.mode === 'range' ? 'range' : 'relative';
  const unit = raw.unit === 'hours' ? 'hours' : 'days';
  const maxAmt = unit === 'hours' ? 720 : 365;
  const parsedAmt = Number.parseInt(raw.amount, 10);
  const amount =
    Number.isFinite(parsedAmt) && parsedAmt >= 1
      ? Math.min(maxAmt, parsedAmt)
      : def.amount;

  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const fromDate =
    typeof raw.fromDate === 'string' && isoRe.test(raw.fromDate)
      ? raw.fromDate
      : def.fromDate;
  const toDate =
    typeof raw.toDate === 'string' && isoRe.test(raw.toDate)
      ? raw.toDate
      : def.toDate;

  return { mode, amount, unit, fromDate, toDate };
}

export function getSelection() {
  const topics = getTopics();
  const defaultIds = topics.filter((t) => t.defaultSelected).map((t) => t.id);
  const saved = readJSON(KEYS.SELECTION, {});

  const validIds = new Set(topics.map((t) => t.id));
  const selectedTopicIds = Array.isArray(saved.selectedTopicIds)
    ? saved.selectedTopicIds.filter((id) => validIds.has(id))
    : defaultIds;

  const validPackIds = new Set(DEFAULT_SOURCE_PACKS.map((p) => p.id));
  const enabledSourcePacks = Array.isArray(saved.enabledSourcePacks)
    ? saved.enabledSourcePacks.filter((id) => validPackIds.has(id))
    : DEFAULT_SOURCE_PACKS.map((p) => p.id);

  const pinnedXUrls = Array.isArray(saved.pinnedXUrls)
    ? saved.pinnedXUrls.filter((u) => typeof u === 'string' && u.trim()).slice(0, 20)
    : [];

  return {
    selectedTopicIds,
    timeframeId:
      typeof saved.timeframeId === 'string' && saved.timeframeId
        ? saved.timeframeId
        : '24h',
    customTimeframe: normalizeCustomTimeframe(saved.customTimeframe),
    scanDepth:
      saved.scanDepth === 'standard' || saved.scanDepth === 'deep'
        ? saved.scanDepth
        : 'deep',
    customFocus: typeof saved.customFocus === 'string' ? saved.customFocus : '',
    includeHandles:
      typeof saved.includeHandles === 'boolean' ? saved.includeHandles : true,
    enabledSourcePacks:
      enabledSourcePacks.length > 0 ? enabledSourcePacks : DEFAULT_SOURCE_PACKS.map((p) => p.id),
    pinnedXUrls,
  };
}

export function saveSelection(partial) {
  const current = getSelection();
  const next = {
    ...current,
    ...partial,
    customTimeframe: normalizeCustomTimeframe(
      partial.customTimeframe ?? current.customTimeframe
    ),
  };
  writeJSON(KEYS.SELECTION, next);
  return next;
}

export function getHistory() {
  if (Array.isArray(memoryHistory)) return memoryHistory;
  const saved = readJSON(KEYS.HISTORY, []);
  if (!Array.isArray(saved)) {
    memoryHistory = [];
    return memoryHistory;
  }
  memoryHistory = saved.filter((item) => item && typeof item.id === 'string');
  return memoryHistory;
}

export function addHistoryItem(item) {
  const history = getHistory().filter((entry) => entry.id !== item.id);
  const next = [item, ...history].slice(0, MAX_HISTORY);
  memoryHistory = next;
  writeHistoryMirror(next);
  scheduleServerStoreSync({ history: true });
  return next;
}

export function deleteHistoryItem(id) {
  const next = getHistory().filter((entry) => entry.id !== id);
  memoryHistory = next;
  writeHistoryMirror(next);
  clearStoryQaForBriefing(id);
  scheduleServerStoreSync({ history: true, replaceHistory: true });
  return next;
}

export function clearHistory() {
  memoryHistory = [];
  memoryStoryQa = {};
  writeJSON(KEYS.HISTORY, []);
  writeJSON(KEYS.STORY_QA, {});
  scheduleServerStoreSync({
    history: true,
    replaceHistory: true,
    storyQa: true,
    replaceStoryQa: true,
  });
  return [];
}

// Undo only the deleted records. Keep newer edits and any other deletions.
function restoreMissing(current, removed, key, dateKey, limit) {
  const ids = new Set(current.map((item) => item[key]));
  return [...current, ...removed.filter((item) => !ids.has(item[key]))]
    .sort((a, b) => (Date.parse(b[dateKey]) || 0) - (Date.parse(a[dateKey]) || 0))
    .slice(0, limit);
}

export function removeHistoryWithUndo(id = null) {
  const all = id === null;
  const removed = getHistory().filter((item) => all || item.id === id);
  const qa = getAllStoryQaStore();
  const removedQa = all ? qa : qa[id] ? { [id]: qa[id] } : {};
  const history = all ? clearHistory() : deleteHistoryItem(id);

  return {
    history,
    undo() {
      memoryHistory = restoreMissing(getHistory(), removed, 'id', 'createdAt', MAX_HISTORY);
      writeHistoryMirror(memoryHistory);
      const restoreQa = Object.keys(removedQa).length > 0;
      if (restoreQa) {
        memoryStoryQa = { ...removedQa, ...getAllStoryQaStore() };
        writeJSON(KEYS.STORY_QA, memoryStoryQa);
      }
      scheduleServerStoreSync({ history: true, storyQa: restoreQa });
      return memoryHistory;
    },
  };
}

function getAllStoryQaStore() {
  if (memoryStoryQa && typeof memoryStoryQa === 'object') return memoryStoryQa;
  const store = readJSON(KEYS.STORY_QA, {});
  memoryStoryQa = store && typeof store === 'object' && !Array.isArray(store) ? store : {};
  return memoryStoryQa;
}

export function getStoryQaForBriefing(briefingId) {
  if (!briefingId || typeof briefingId !== 'string') return {};
  const store = getAllStoryQaStore();
  const entry = store[briefingId];
  if (!entry || typeof entry.threads !== 'object' || !entry.threads) return {};
  return entry.threads;
}

export function getStoryQaMetaForBriefing(briefingId) {
  if (!briefingId || typeof briefingId !== 'string') return {};
  const store = getAllStoryQaStore();
  const entry = store[briefingId];
  if (!entry || typeof entry.meta !== 'object' || !entry.meta) return {};
  return entry.meta;
}

export function getAllStoryQaThreads() {
  const store = getAllStoryQaStore();
  const items = [];
  for (const [briefingId, entry] of Object.entries(store)) {
    if (!entry || typeof entry.threads !== 'object' || !entry.threads) continue;
    const metaMap = entry.meta && typeof entry.meta === 'object' ? entry.meta : {};
    for (const [storyKey, turns] of Object.entries(entry.threads)) {
      if (!Array.isArray(turns) || turns.length === 0) continue;
      const m = metaMap[storyKey] && typeof metaMap[storyKey] === 'object' ? metaMap[storyKey] : {};
      const lastTurn = turns[turns.length - 1];
      const updatedAt = m.updatedAt || lastTurn?.createdAt || new Date(entry.updatedAt || Date.now()).toISOString();
      items.push({
        briefingId,
        storyKey,
        turns: [...turns],
        title: typeof m.title === 'string' && m.title.trim() ? m.title.trim() : '',
        storyTitle: typeof m.storyTitle === 'string' ? m.storyTitle : '',
        storyText: typeof m.storyText === 'string' ? m.storyText : '',
        sectionTitle: typeof m.sectionTitle === 'string' ? m.sectionTitle : '',
        storyUrls: Array.isArray(m.storyUrls) ? [...m.storyUrls] : [],
        imageUrl: typeof m.imageUrl === 'string' ? m.imageUrl : '',
        imageAlt: typeof m.imageAlt === 'string' ? m.imageAlt : '',
        briefingTitle: typeof m.briefingTitle === 'string' ? m.briefingTitle : '',
        timeframeLabel: typeof m.timeframeLabel === 'string' ? m.timeframeLabel : '',
        updatedAt,
      });
    }
  }
  items.sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0));
  return items;
}

export function saveStoryQaThread(briefingId, storyKey, turns, meta = null) {
  if (!briefingId || !storyKey) return [];
  const store = getAllStoryQaStore();
  const nextStore = { ...store };
  const existingThreads =
    nextStore[briefingId] && typeof nextStore[briefingId].threads === 'object'
      ? { ...nextStore[briefingId].threads }
      : {};
  const existingMeta =
    nextStore[briefingId] && typeof nextStore[briefingId].meta === 'object'
      ? { ...nextStore[briefingId].meta }
      : {};

  const safeTurns = Array.isArray(turns) ? turns : [];
  if (safeTurns.length === 0) {
    delete existingThreads[storyKey];
    delete existingMeta[storyKey];
  } else {
    existingThreads[storyKey] = safeTurns;
    if (meta && typeof meta === 'object') {
      existingMeta[storyKey] = {
        ...(existingMeta[storyKey] || {}),
        ...meta,
        briefingId,
        updatedAt: new Date().toISOString(),
      };
    } else if (existingMeta[storyKey]) {
      existingMeta[storyKey] = {
        ...existingMeta[storyKey],
        updatedAt: new Date().toISOString(),
      };
    }
  }

  if (Object.keys(existingThreads).length === 0) {
    delete nextStore[briefingId];
  } else {
    nextStore[briefingId] = {
      updatedAt: Date.now(),
      threads: existingThreads,
      meta: existingMeta,
    };
  }

  const keys = Object.keys(nextStore);
  if (keys.length > MAX_STORY_QA_BRIEFINGS) {
    keys.sort((a, b) => (nextStore[a]?.updatedAt || 0) - (nextStore[b]?.updatedAt || 0));
    while (keys.length > MAX_STORY_QA_BRIEFINGS) {
      const oldest = keys.shift();
      if (oldest) delete nextStore[oldest];
    }
  }

  memoryStoryQa = nextStore;
  writeJSON(KEYS.STORY_QA, nextStore);
  scheduleServerStoreSync({ storyQa: true, replaceStoryQa: safeTurns.length === 0 });
  return safeTurns;
}

export function renameStoryQaThread(briefingId, storyKey, nextTitle) {
  if (!briefingId || !storyKey) return '';
  const cleanTitle = String(nextTitle || '').trim().slice(0, 120);
  if (!cleanTitle) return '';
  const store = getAllStoryQaStore();
  const entry = store[briefingId];
  if (!entry?.threads?.[storyKey]) return cleanTitle;
  const nextStore = {
    ...store,
    [briefingId]: {
      ...entry,
      updatedAt: Date.now(),
      meta: {
        ...(entry.meta || {}),
        [storyKey]: {
          ...(entry.meta?.[storyKey] || {}),
          briefingId,
          title: cleanTitle,
          updatedAt: new Date().toISOString(),
        },
      },
    },
  };
  memoryStoryQa = nextStore;
  writeJSON(KEYS.STORY_QA, nextStore);
  scheduleServerStoreSync({ storyQa: true });
  return cleanTitle;
}

export function clearStoryQaForBriefing(briefingId) {
  if (!briefingId) return;
  const store = getAllStoryQaStore();
  if (!(briefingId in store)) return;
  const nextStore = { ...store };
  delete nextStore[briefingId];
  memoryStoryQa = nextStore;
  writeJSON(KEYS.STORY_QA, nextStore);
  scheduleServerStoreSync({ storyQa: true, replaceStoryQa: true });
}

export function getBookmarks() {
  if (Array.isArray(memoryBookmarks)) return memoryBookmarks;
  const saved = readJSON(KEYS.BOOKMARKS, []);
  memoryBookmarks = Array.isArray(saved)
    ? saved.filter((item) => item && typeof item.storyKey === 'string')
    : [];
  return memoryBookmarks;
}

export function isBookmarked(storyKey) {
  if (!storyKey) return false;
  return getBookmarks().some((b) => b.storyKey === storyKey);
}

export function toggleBookmark(item) {
  if (!item || !item.storyKey) return { saved: false, bookmarks: getBookmarks() };
  const current = getBookmarks();
  const exists = current.some((b) => b.storyKey === item.storyKey);
  if (exists) {
    const next = current.filter((b) => b.storyKey !== item.storyKey);
    memoryBookmarks = next;
    writeJSON(KEYS.BOOKMARKS, next);
    scheduleServerStoreSync({ bookmarks: true, replaceBookmarks: true });
    return { saved: false, bookmarks: next };
  }
  const entry = {
    ...item,
    savedAt: item.savedAt || new Date().toISOString(),
  };
  const next = [entry, ...current].slice(0, MAX_BOOKMARKS);
  memoryBookmarks = next;
  writeJSON(KEYS.BOOKMARKS, next);
  scheduleServerStoreSync({ bookmarks: true });
  return { saved: true, bookmarks: next };
}

export function removeBookmark(storyKey) {
  const next = getBookmarks().filter((b) => b.storyKey !== storyKey);
  memoryBookmarks = next;
  writeJSON(KEYS.BOOKMARKS, next);
  scheduleServerStoreSync({ bookmarks: true, replaceBookmarks: true });
  return next;
}

export function clearBookmarks() {
  memoryBookmarks = [];
  writeJSON(KEYS.BOOKMARKS, []);
  scheduleServerStoreSync({ bookmarks: true, replaceBookmarks: true });
  return [];
}

export function restoreBookmarks(removed) {
  memoryBookmarks = restoreMissing(getBookmarks(), removed, 'storyKey', 'savedAt', MAX_BOOKMARKS);
  writeJSON(KEYS.BOOKMARKS, memoryBookmarks);
  scheduleServerStoreSync({ bookmarks: true });
  return memoryBookmarks;
}

export function getLocalStoreStatus() {
  return { connected: serverStoreConnected, storePath: serverStorePath };
}

export function applyImportedStoreSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  if (Array.isArray(snapshot.history)) {
    memoryHistory = snapshot.history.slice(0, MAX_HISTORY);
    writeHistoryMirror(memoryHistory);
  }
  if (Array.isArray(snapshot.bookmarks)) {
    memoryBookmarks = snapshot.bookmarks.slice(0, MAX_BOOKMARKS);
    writeJSON(KEYS.BOOKMARKS, memoryBookmarks);
  }
  if (snapshot.storyQa && typeof snapshot.storyQa === 'object') {
    memoryStoryQa = snapshot.storyQa;
    writeJSON(KEYS.STORY_QA, memoryStoryQa);
  }
}

export async function hydrateStoreFromServer() {
  if (!IS_LOCAL_BACKEND) {
    return {
      connected: false,
      storePath: '',
      history: getHistory(),
      bookmarks: getBookmarks(),
      storyQa: getAllStoryQaStore(),
    };
  }

  try {
    const res = await fetch('./api/store', { cache: 'no-store' });
    if (!res.ok) throw new Error('store unavailable');
    const serverData = await res.json();
    serverStoreConnected = true;
    serverStorePath = serverData.storePath || '';

    const localHistory = getHistory();
    const localBookmarks = getBookmarks();
    const localQa = getAllStoryQaStore();

    const serverHistory = Array.isArray(serverData.history) ? serverData.history : [];
    const serverBookmarks = Array.isArray(serverData.bookmarks) ? serverData.bookmarks : [];
    const serverQa = serverData.storyQa && typeof serverData.storyQa === 'object' ? serverData.storyQa : {};

    const hasLocalOnly =
      localHistory.some((l) => !serverHistory.some((s) => s.id === l.id)) ||
      localBookmarks.some((l) => !serverBookmarks.some((s) => s.storyKey === l.storyKey)) ||
      Object.keys(localQa).some((k) => !(k in serverQa));

    let finalData = {
      history: serverHistory,
      bookmarks: serverBookmarks,
      storyQa: serverQa,
    };

    if (hasLocalOnly) {
      const mergeRes = await fetch('./api/store', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: localHistory,
          bookmarks: localBookmarks,
          storyQa: localQa,
        }),
      });
      if (mergeRes.ok) {
        finalData = await mergeRes.json();
      }
    }

    applyImportedStoreSnapshot(finalData);

    return {
      connected: true,
      storePath: serverStorePath,
      history: getHistory(),
      bookmarks: getBookmarks(),
      storyQa: getAllStoryQaStore(),
    };
  } catch {
    serverStoreConnected = false;
    return {
      connected: false,
      storePath: '',
      history: getHistory(),
      bookmarks: getBookmarks(),
      storyQa: getAllStoryQaStore(),
    };
  }
}
