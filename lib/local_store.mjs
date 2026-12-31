import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_HISTORY = 200;
const MAX_BOOKMARKS = 300;
const MAX_STORY_QA_BRIEFINGS = 60;

export function getStorePath() {
  const dir = process.env.AINEWS_DATA_DIR
    ? path.resolve(process.env.AINEWS_DATA_DIR)
    : path.join(__dirname, '..', 'data');
  return path.join(dir, 'store.json');
}

export function normalizeForSearch(str = '') {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function emptyStore() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    history: [],
    bookmarks: [],
    storyQa: {},
  };
}

function sanitizeHistoryItem(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim()) {
    return null;
  }
  return {
    id: item.id.trim().slice(0, 120),
    isDemo: Boolean(item.isDemo),
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    timeframeId: typeof item.timeframeId === 'string' ? item.timeframeId : '24h',
    timeframeLabel: typeof item.timeframeLabel === 'string' ? item.timeframeLabel : '',
    scanDepth: item.scanDepth === 'standard' ? 'standard' : 'deep',
    model: typeof item.model === 'string' ? item.model.slice(0, 120) : '',
    topicLabels: Array.isArray(item.topicLabels)
      ? item.topicLabels.filter((t) => typeof t === 'string').slice(0, 30)
      : [],
    handlesUsed: Array.isArray(item.handlesUsed)
      ? item.handlesUsed.filter((h) => typeof h === 'string').slice(0, 60)
      : [],
    customFocus: typeof item.customFocus === 'string' ? item.customFocus.slice(0, 300) : '',
    searchQueries: Array.isArray(item.searchQueries)
      ? item.searchQueries.filter((q) => typeof q === 'string').slice(0, 80)
      : [],
    sourceStats:
      item.sourceStats && typeof item.sourceStats === 'object' && !Array.isArray(item.sourceStats)
        ? item.sourceStats
        : {},
    xPosts: Array.isArray(item.xPosts) ? item.xPosts.slice(0, 30) : [],
    sources: Array.isArray(item.sources)
      ? item.sources
          .filter((s) => s && typeof s.uri === 'string')
          .slice(0, 120)
          .map((s) => {
            const out = {
              title: typeof s.title === 'string' ? s.title.slice(0, 280) : '',
              uri: s.uri.slice(0, 1000),
            };
            if (typeof s.pack === 'string') out.pack = s.pack.slice(0, 40);
            if (typeof s.imageUrl === 'string' && s.imageUrl.trim()) {
              out.imageUrl = s.imageUrl.trim().slice(0, 1000);
            }
            return out;
          })
      : [],
    markdown: typeof item.markdown === 'string' ? item.markdown : '',
  };
}

function sanitizeBookmarkItem(item) {
  if (!item || typeof item !== 'object' || typeof item.storyKey !== 'string' || !item.storyKey.trim()) {
    return null;
  }
  return {
    storyKey: item.storyKey.trim().slice(0, 200),
    briefingId: typeof item.briefingId === 'string' ? item.briefingId.slice(0, 120) : '',
    briefingTitle: typeof item.briefingTitle === 'string' ? item.briefingTitle.slice(0, 220) : '',
    timeframeLabel: typeof item.timeframeLabel === 'string' ? item.timeframeLabel.slice(0, 80) : '',
    sectionTitle: typeof item.sectionTitle === 'string' ? item.sectionTitle.slice(0, 180) : '',
    storyTitle: typeof item.storyTitle === 'string' ? item.storyTitle.slice(0, 280) : '',
    storyText: typeof item.storyText === 'string' ? item.storyText.slice(0, 1500) : '',
    storyUrl: typeof item.storyUrl === 'string' ? item.storyUrl.slice(0, 1000) : '',
    imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl.slice(0, 1000) : '',
    savedAt: typeof item.savedAt === 'string' ? item.savedAt : new Date().toISOString(),
  };
}

function sanitizeStoryQaMetaEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const urls = Array.isArray(raw.storyUrls)
    ? raw.storyUrls
        .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
        .map((u) => u.trim().slice(0, 1000))
        .slice(0, 5)
    : [];
  const rawImg = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim().slice(0, 1000) : '';
  const safeImageUrl =
    /^https?:\/\//i.test(rawImg) || /^\.\/icons\/[a-z0-9._-]+\.(?:svg|png|jpe?g|webp)$/i.test(rawImg)
      ? rawImg
      : '';
  return {
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '',
    storyTitle: typeof raw.storyTitle === 'string' ? raw.storyTitle.trim().slice(0, 280) : '',
    storyText: typeof raw.storyText === 'string' ? raw.storyText.trim().slice(0, 1800) : '',
    sectionTitle: typeof raw.sectionTitle === 'string' ? raw.sectionTitle.trim().slice(0, 180) : '',
    storyUrls: urls,
    imageUrl: safeImageUrl,
    imageAlt: typeof raw.imageAlt === 'string' ? raw.imageAlt.trim().slice(0, 220) : '',
    briefingId: typeof raw.briefingId === 'string' ? raw.briefingId.slice(0, 120) : '',
    briefingTitle: typeof raw.briefingTitle === 'string' ? raw.briefingTitle.slice(0, 220) : '',
    timeframeLabel: typeof raw.timeframeLabel === 'string' ? raw.timeframeLabel.slice(0, 80) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function sanitizeStoryQaMap(rawMap) {
  const clean = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return clean;

  for (const [briefingId, entry] of Object.entries(rawMap)) {
    if (!briefingId || !entry || typeof entry !== 'object') continue;
    const rawThreads =
      entry.threads && typeof entry.threads === 'object' && !Array.isArray(entry.threads)
        ? entry.threads
        : !Array.isArray(entry)
          ? entry
          : null;
    if (!rawThreads) continue;

    const rawMeta =
      entry.meta && typeof entry.meta === 'object' && !Array.isArray(entry.meta)
        ? entry.meta
        : {};

    const cleanThreads = {};
    const cleanMeta = {};
    for (const [storyKey, turns] of Object.entries(rawThreads)) {
      if (!Array.isArray(turns) || turns.length === 0) continue;
      const validTurns = turns
        .filter((t) => t && typeof t.question === 'string' && typeof t.answer === 'string')
        .slice(-20)
        .map((t) => ({
          id: typeof t.id === 'string' ? t.id.slice(0, 80) : `qa-${Date.now()}`,
          question: t.question.slice(0, 1200),
          answer: t.answer.slice(0, 12000),
          model: typeof t.model === 'string' ? t.model.slice(0, 100) : '',
          engine: typeof t.engine === 'string' ? t.engine.slice(0, 40) : '',
          usedFullArticle: Boolean(t.usedFullArticle),
          createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
        }));
      if (validTurns.length > 0) {
        cleanThreads[storyKey] = validTurns;
        const m = sanitizeStoryQaMetaEntry(rawMeta[storyKey]);
        if (m) cleanMeta[storyKey] = m;
      }
    }

    if (Object.keys(cleanThreads).length > 0) {
      clean[briefingId] = {
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
        threads: cleanThreads,
        meta: cleanMeta,
      };
    }
  }

  const keys = Object.keys(clean);
  if (keys.length > MAX_STORY_QA_BRIEFINGS) {
    keys.sort((a, b) => (clean[a]?.updatedAt || 0) - (clean[b]?.updatedAt || 0));
    while (keys.length > MAX_STORY_QA_BRIEFINGS) {
      const oldest = keys.shift();
      if (oldest) delete clean[oldest];
    }
  }
  return clean;
}

export function loadLocalStore() {
  const storePath = getStorePath();
  try {
    if (!fs.existsSync(storePath)) {
      return emptyStore();
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyStore();
    return {
      schemaVersion: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      history: Array.isArray(parsed.history)
        ? parsed.history.map(sanitizeHistoryItem).filter(Boolean).slice(0, MAX_HISTORY)
        : [],
      bookmarks: Array.isArray(parsed.bookmarks)
        ? parsed.bookmarks.map(sanitizeBookmarkItem).filter(Boolean).slice(0, MAX_BOOKMARKS)
        : [],
      storyQa: sanitizeStoryQaMap(parsed.storyQa),
    };
  } catch {
    return emptyStore();
  }
}

export function saveLocalStore(data) {
  const storePath = getStorePath();
  const dir = path.dirname(storePath);
  fs.mkdirSync(dir, { recursive: true });

  const payload = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    history: Array.isArray(data?.history)
      ? data.history.map(sanitizeHistoryItem).filter(Boolean).slice(0, MAX_HISTORY)
      : [],
    bookmarks: Array.isArray(data?.bookmarks)
      ? data.bookmarks.map(sanitizeBookmarkItem).filter(Boolean).slice(0, MAX_BOOKMARKS)
      : [],
    storyQa: sanitizeStoryQaMap(data?.storyQa),
  };

  const tmpPath = `${storePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
  return payload;
}

function mergeHistoryLists(existing, incoming) {
  const byId = new Map();
  for (const item of [...incoming, ...existing]) {
    const clean = sanitizeHistoryItem(item);
    if (!clean) continue;
    if (!byId.has(clean.id)) {
      byId.set(clean.id, clean);
    }
  }
  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    const tb = Date.parse(b.createdAt || '') || 0;
    const ta = Date.parse(a.createdAt || '') || 0;
    return tb - ta;
  });
  return merged.slice(0, MAX_HISTORY);
}

function mergeBookmarkLists(existing, incoming) {
  const byKey = new Map();
  for (const item of [...incoming, ...existing]) {
    const clean = sanitizeBookmarkItem(item);
    if (!clean) continue;
    if (!byKey.has(clean.storyKey)) {
      byKey.set(clean.storyKey, clean);
    }
  }
  const merged = Array.from(byKey.values());
  merged.sort((a, b) => {
    const tb = Date.parse(b.savedAt || '') || 0;
    const ta = Date.parse(a.savedAt || '') || 0;
    return tb - ta;
  });
  return merged.slice(0, MAX_BOOKMARKS);
}

function mergeStoryQaMaps(existing, incoming) {
  const base = sanitizeStoryQaMap(existing);
  const inc = sanitizeStoryQaMap(incoming);
  const result = { ...base };

  for (const [bId, incEntry] of Object.entries(inc)) {
    const baseEntry = result[bId];
    if (!baseEntry || (incEntry.updatedAt || 0) >= (baseEntry.updatedAt || 0)) {
      result[bId] = {
        updatedAt: Math.max(incEntry.updatedAt || 0, baseEntry?.updatedAt || 0),
        threads: {
          ...(baseEntry?.threads || {}),
          ...incEntry.threads,
        },
        meta: {
          ...(baseEntry?.meta || {}),
          ...(incEntry.meta || {}),
        },
      };
    } else {
      result[bId] = {
        updatedAt: baseEntry.updatedAt,
        threads: {
          ...incEntry.threads,
          ...baseEntry.threads,
        },
        meta: {
          ...(incEntry.meta || {}),
          ...(baseEntry.meta || {}),
        },
      };
    }
  }
  return sanitizeStoryQaMap(result);
}

export function mergeIntoLocalStore(partial = {}) {
  const current = loadLocalStore();

  const nextHistory = partial.replaceHistory
    ? Array.isArray(partial.history)
      ? partial.history.map(sanitizeHistoryItem).filter(Boolean).slice(0, MAX_HISTORY)
      : []
    : Array.isArray(partial.history)
      ? mergeHistoryLists(current.history, partial.history)
      : current.history;

  const nextBookmarks = partial.replaceBookmarks
    ? Array.isArray(partial.bookmarks)
      ? partial.bookmarks.map(sanitizeBookmarkItem).filter(Boolean).slice(0, MAX_BOOKMARKS)
      : []
    : Array.isArray(partial.bookmarks)
      ? mergeBookmarkLists(current.bookmarks, partial.bookmarks)
      : current.bookmarks;

  const nextStoryQa = partial.replaceStoryQa
    ? sanitizeStoryQaMap(partial.storyQa)
    : partial.storyQa && typeof partial.storyQa === 'object'
      ? mergeStoryQaMaps(current.storyQa, partial.storyQa)
      : current.storyQa;

  return saveLocalStore({
    history: nextHistory,
    bookmarks: nextBookmarks,
    storyQa: nextStoryQa,
  });
}

function buildMatchSnippet(plainText, normQuery) {
  const raw = String(plainText || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const norm = normalizeForSearch(raw);
  const idx = norm.indexOf(normQuery);
  if (idx === -1) return raw.slice(0, 180) + (raw.length > 180 ? '…' : '');
  const start = Math.max(0, idx - 60);
  const end = Math.min(raw.length, idx + normQuery.length + 110);
  return `${start > 0 ? '…' : ''}${raw.slice(start, end)}${end < raw.length ? '…' : ''}`;
}

export function searchLocalStore(query, limit = 30) {
  const qRaw = String(query || '').trim();
  const qNorm = normalizeForSearch(qRaw);
  const store = loadLocalStore();

  if (!qNorm) {
    return {
      query: qRaw,
      totalMatches: 0,
      briefings: [],
      bookmarks: [],
      qaMatches: [],
    };
  }

  const briefings = [];
  for (const b of store.history) {
    const matchedIn = [];
    const plainMd = String(b.markdown || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*_`>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const metaNorm = normalizeForSearch(
      `${b.timeframeLabel || ''} ${b.model || ''} ${(b.topicLabels || []).join(' ')}`
    );
    const mdNorm = normalizeForSearch(plainMd);
    const srcNorm = normalizeForSearch(
      (b.sources || []).map((s) => `${s.title || ''} ${s.uri || ''}`).join(' ')
    );

    let qaNorm = '';
    let qaSnippetSource = '';
    const qaEntry = store.storyQa[b.id];
    if (qaEntry?.threads) {
      const qaJoined = Object.values(qaEntry.threads)
        .flat()
        .map((t) => `${t.question} ${t.answer}`)
        .join(' · ');
      qaNorm = normalizeForSearch(qaJoined);
      qaSnippetSource = qaJoined;
    }

    if (metaNorm.includes(qNorm)) matchedIn.push('tiêu đề/chủ đề');
    if (mdNorm.includes(qNorm)) matchedIn.push('nội dung');
    if (srcNorm.includes(qNorm)) matchedIn.push('nguồn');
    if (qaNorm.includes(qNorm)) matchedIn.push('hỏi đáp Antigravity');

    if (matchedIn.length > 0) {
      const matchCount =
        mdNorm.split(qNorm).length -
        1 +
        (metaNorm.includes(qNorm) ? 1 : 0) +
        (srcNorm.includes(qNorm) ? 1 : 0) +
        (qaNorm.includes(qNorm) ? 1 : 0);
      const snippetBase = mdNorm.includes(qNorm)
        ? plainMd
        : qaNorm.includes(qNorm)
          ? qaSnippetSource
          : plainMd;
      briefings.push({
        id: b.id,
        createdAt: b.createdAt,
        timeframeLabel: b.timeframeLabel || b.timeframeId,
        topicLabels: b.topicLabels || [],
        snippet: buildMatchSnippet(snippetBase, qNorm),
        matchCount,
        matchedIn,
      });
    }
  }

  const bookmarks = store.bookmarks
    .filter((bm) => {
      const hay = normalizeForSearch(
        `${bm.storyTitle || ''} ${bm.storyText || ''} ${bm.sectionTitle || ''} ${bm.storyUrl || ''}`
      );
      return hay.includes(qNorm);
    })
    .slice(0, limit);

  const qaMatches = [];
  for (const [briefingId, entry] of Object.entries(store.storyQa)) {
    for (const [storyKey, turns] of Object.entries(entry.threads || {})) {
      const m = entry.meta?.[storyKey] || null;
      const metaText = m ? `${m.title || ''} ${m.sectionTitle || ''} ${m.storyTitle || ''}` : '';
      for (const t of turns) {
        const hay = normalizeForSearch(`${metaText} ${t.question} ${t.answer}`);
        if (hay.includes(qNorm)) {
          qaMatches.push({
            briefingId,
            storyKey,
            title: m?.title || m?.storyTitle || t.question,
            question: t.question,
            snippet: buildMatchSnippet(t.answer, qNorm),
            createdAt: t.createdAt,
          });
        }
      }
    }
  }

  const limitedBriefings = briefings.slice(0, limit);
  const limitedQa = qaMatches.slice(0, limit);
  return {
    query: qRaw,
    totalMatches: limitedBriefings.length + bookmarks.length + limitedQa.length,
    briefings: limitedBriefings,
    bookmarks,
    qaMatches: limitedQa,
  };
}

export function exportBackupPayload() {
  const store = loadLocalStore();
  return {
    app: 'AI News',
    version: 3,
    exportedAt: new Date().toISOString(),
    history: store.history,
    bookmarks: store.bookmarks,
    storyQa: store.storyQa,
  };
}

export function importBackupPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Tệp sao lưu JSON không hợp lệ.');
  }
  const hasAny =
    Array.isArray(raw.history) ||
    Array.isArray(raw.bookmarks) ||
    (raw.storyQa && typeof raw.storyQa === 'object' && !Array.isArray(raw.storyQa));
  if (!hasAny) {
    throw new Error('Tệp sao lưu không chứa dữ liệu history, bookmarks hoặc storyQa hợp lệ.');
  }
  return mergeIntoLocalStore({
    history: Array.isArray(raw.history) ? raw.history : undefined,
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : undefined,
    storyQa: raw.storyQa && typeof raw.storyQa === 'object' ? raw.storyQa : undefined,
  });
}
