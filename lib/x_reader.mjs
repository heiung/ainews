const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TWITTER_SNOWFLAKE_EPOCH_MS = 1288834974657n;
const POST_CACHE_TTL_MS = 15 * 60 * 1000;
const POST_CACHE_MAX_ITEMS = 400;
const DDG_COOLDOWN_MS = 10 * 60 * 1000;

const X_HOST_SET = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
  'fxtwitter.com',
  'www.fxtwitter.com',
  'vxtwitter.com',
  'www.vxtwitter.com',
  'fixupx.com',
  'www.fixupx.com',
  'fixvx.com',
]);

const postCache = new Map();
let ddgCooldownUntil = 0;

function makeStatusError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function sanitizeSecretError(message, secret = '') {
  let clean = String(message || '').trim().slice(0, 500);
  const trimmed = String(secret || '').trim();
  if (trimmed && clean.includes(trimmed)) {
    clean = clean.split(trimmed).join('[REDACTED]');
  }
  return clean;
}

function isBlockedPrivateHost(hostname) {
  let host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host.startsWith('::ffff:')) {
    host = host.slice(7);
  }
  if (
    !host ||
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  if (/^(fc|fd|fe80)/i.test(host)) {
    return true;
  }

  return false;
}

/**
 * Validate optional custom RSS Bridge URL against SSRF / private network targets.
 */
export function validateRssBridgeUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';

  const probeTarget = trimmed.replace(/\{handle\}/gi, 'OpenAI');
  let parsed;
  try {
    parsed = new URL(probeTarget);
  } catch {
    throw makeStatusError(
      'URL RSS Bridge cho X không đúng định dạng (ví dụ: https://rsshub.app/twitter/user/{handle}).',
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw makeStatusError('URL RSS Bridge không được chứa thông tin đăng nhập.', 400);
  }

  if (parsed.protocol !== 'https:') {
    throw makeStatusError('URL RSS Bridge bắt buộc phải dùng giao thức https://.', 400);
  }

  if (isBlockedPrivateHost(parsed.hostname)) {
    throw makeStatusError('URL RSS Bridge không được trỏ tới địa chỉ nội bộ hoặc loopback.', 400);
  }

  return trimmed;
}

/**
 * Compute UTC timestamp in milliseconds from a Twitter Snowflake ID.
 */
export function snowflakeToTimestampMs(id) {
  const cleanId = String(id || '').trim();
  if (!/^\d{15,22}$/.test(cleanId)) return null;
  try {
    const ms = Number((BigInt(cleanId) >> 22n) + TWITTER_SNOWFLAKE_EPOCH_MS);
    if (!Number.isFinite(ms) || ms < Number(TWITTER_SNOWFLAKE_EPOCH_MS)) {
      return null;
    }
    if (ms > Date.now() + 24 * 60 * 60 * 1000) {
      return null;
    }
    return ms;
  } catch {
    return null;
  }
}

/**
 * Parse a single X / Twitter status URL into canonical { handle, id, url }.
 */
export function parseXStatusUrl(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  let candidate = raw;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!X_HOST_SET.has(host)) return null;

  const parts = parsed.pathname.split('/').filter(Boolean);
  // Supported shapes:
  // /<handle>/status/<id>
  // /i/web/status/<id>
  // /i/status/<id>
  let handle = '';
  let id = '';

  if (parts.length >= 4 && parts[0].toLowerCase() === 'i' && parts[1].toLowerCase() === 'web' && /^status(?:es)?$/i.test(parts[2])) {
    handle = 'i';
    id = parts[3];
  } else if (parts.length >= 3 && /^status(?:es)?$/i.test(parts[1])) {
    handle = parts[0].replace(/^@/, '');
    id = parts[2];
  } else {
    return null;
  }

  if (!/^\d{8,24}$/.test(id)) return null;
  if (handle !== 'i' && !/^[A-Za-z0-9_]{1,30}$/.test(handle)) return null;

  const url = handle === 'i'
    ? `https://x.com/i/status/${id}`
    : `https://x.com/${handle}/status/${id}`;

  return { handle, id, url };
}

function decodeEncodedUrls(text) {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#x2F;/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/https%3A%2F%2F/gi, 'https://')
    .replace(/http%3A%2F%2F/gi, 'http://')
    .replace(/%2F/gi, '/');
}

/**
 * Extract all unique X/Twitter status references from HTML, XML, or plain text.
 */
export function extractXStatusRefs(text) {
  const normalized = decodeEncodedUrls(text);
  const regex = /(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/(?:i\/web|[A-Za-z0-9_]{1,30})\/status(?:es)?\/\d{8,24}/gi;
  const matches = normalized.match(regex) || [];
  const seenIds = new Set();
  const refs = [];

  for (const rawMatch of matches) {
    const ref = parseXStatusUrl(rawMatch);
    if (!ref || seenIds.has(ref.id)) continue;
    seenIds.add(ref.id);
    refs.push(ref);
  }

  return refs;
}

function safeInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function isSafeHttpUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function combineAbortSignals(timeoutMs, externalSignal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, externalSignal]);
  }
  return timeoutSignal;
}

async function fetchTextSafe(url, { timeoutMs = 8000, headers = {}, signal = null } = {}) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, text/html, application/xml, text/xml;q=0.9, */*;q=0.8',
      ...headers,
    },
    redirect: 'follow',
    signal: combineAbortSignals(timeoutMs, signal),
  });
  return response;
}

function normalizeFxTweet(tweet, fallbackRef) {
  if (!tweet || !tweet.id) return null;

  const id = String(tweet.id);
  const handle = tweet.author?.screen_name || (fallbackRef?.handle !== 'i' ? fallbackRef?.handle : '') || 'x_user';
  const canonicalUrl = handle && handle !== 'x_user'
    ? `https://x.com/${handle}/status/${id}`
    : tweet.url || fallbackRef?.url || `https://x.com/i/status/${id}`;

  const photos = Array.isArray(tweet.media?.photos)
    ? tweet.media.photos.map((p) => p?.url).filter(isSafeHttpUrl)
    : [];
  const videoThumbs = Array.isArray(tweet.media?.videos)
    ? tweet.media.videos.map((v) => v?.thumbnail_url).filter(isSafeHttpUrl)
    : [];

  let article = null;
  if (tweet.article && (tweet.article.title || tweet.article.preview_text)) {
    const coverUrl = tweet.article.cover_media?.media_info?.original_img_url || '';
    article = {
      title: String(tweet.article.title || '').trim(),
      previewText: String(tweet.article.preview_text || '').trim(),
      coverUrl: isSafeHttpUrl(coverUrl) ? coverUrl : '',
    };
  }

  let quote = null;
  if (tweet.quote && tweet.quote.id) {
    const qHandle = tweet.quote.author?.screen_name || 'x_user';
    const qPhotos = Array.isArray(tweet.quote.media?.photos)
      ? tweet.quote.media.photos.map((p) => p?.url).filter(isSafeHttpUrl)
      : [];
    const qVideoThumbs = Array.isArray(tweet.quote.media?.videos)
      ? tweet.quote.media.videos.map((v) => v?.thumbnail_url).filter(isSafeHttpUrl)
      : [];
    const qTimeMs =
      (Number(tweet.quote.created_timestamp) > 0 ? Number(tweet.quote.created_timestamp) * 1000 : null) ||
      (tweet.quote.created_at ? Date.parse(tweet.quote.created_at) : null) ||
      snowflakeToTimestampMs(tweet.quote.id);

    quote = {
      id: String(tweet.quote.id),
      url: tweet.quote.url || `https://x.com/${qHandle}/status/${tweet.quote.id}`,
      handle: qHandle,
      authorName: String(tweet.quote.author?.name || qHandle).trim(),
      text: String(tweet.quote.raw_text?.text || tweet.quote.text || '').trim(),
      imageUrl: qPhotos[0] || qVideoThumbs[0] || '',
      createdAt: qTimeMs && !Number.isNaN(qTimeMs) ? new Date(qTimeMs).toISOString() : null,
    };
  }

  const publishedMs =
    (Number(tweet.created_timestamp) > 0 ? Number(tweet.created_timestamp) * 1000 : null) ||
    (tweet.created_at ? Date.parse(tweet.created_at) : null) ||
    snowflakeToTimestampMs(id) ||
    Date.now();

  const text = String(tweet.raw_text?.text || tweet.text || '').trim();
  const cardImg =
    tweet.media?.external?.thumbnail_url ||
    tweet.card?.image?.url ||
    '';
  const imageUrl =
    article?.coverUrl ||
    photos[0] ||
    videoThumbs[0] ||
    (isSafeHttpUrl(cardImg) ? cardImg : '') ||
    quote?.imageUrl ||
    '';

  return {
    id,
    url: canonicalUrl,
    handle,
    authorName: String(tweet.author?.name || handle).trim(),
    avatarUrl: isSafeHttpUrl(tweet.author?.avatar_url) ? tweet.author.avatar_url : '',
    verified: Boolean(tweet.author?.verified),
    text,
    article,
    quote,
    media: {
      photos,
      videoThumbs,
    },
    imageUrl,
    metrics: {
      likes: safeInt(tweet.likes),
      retweets: safeInt(tweet.retweets),
      replies: safeInt(tweet.replies),
      views: safeInt(tweet.views),
      bookmarks: safeInt(tweet.bookmarks),
    },
    publishedMs,
    createdAt: new Date(publishedMs).toISOString(),
    replyingTo: tweet.replying_to ? String(tweet.replying_to) : null,
    replyingToStatus: tweet.replying_to_status ? String(tweet.replying_to_status) : null,
    threadParents: [],
    sourceProvider: 'fxtwitter',
  };
}

function normalizeVxTweet(data, fallbackRef) {
  if (!data || !data.tweetID) return null;

  const id = String(data.tweetID);
  const handle = data.user_screen_name || (fallbackRef?.handle !== 'i' ? fallbackRef?.handle : '') || 'x_user';
  const canonicalUrl = `https://x.com/${handle}/status/${id}`;

  const photos = [];
  const videoThumbs = [];
  if (Array.isArray(data.media_extended)) {
    for (const item of data.media_extended) {
      if (!item) continue;
      if (item.type === 'image' && isSafeHttpUrl(item.url)) {
        photos.push(item.url);
      } else if (isSafeHttpUrl(item.thumbnail_url)) {
        videoThumbs.push(item.thumbnail_url);
      }
    }
  } else if (Array.isArray(data.mediaURLs)) {
    for (const mUrl of data.mediaURLs) {
      if (isSafeHttpUrl(mUrl) && !/\.mp4(\?|$)/i.test(mUrl)) {
        photos.push(mUrl);
      }
    }
  }

  let quote = null;
  if (data.qrt && data.qrt.tweetID) {
    const qHandle = data.qrt.user_screen_name || 'x_user';
    quote = {
      id: String(data.qrt.tweetID),
      url: data.qrt.tweetURL || `https://x.com/${qHandle}/status/${data.qrt.tweetID}`,
      handle: qHandle,
      authorName: String(data.qrt.user_name || qHandle).trim(),
      text: String(data.qrt.text || '').trim(),
      imageUrl: '',
      createdAt: Number(data.qrt.date_epoch) > 0 ? new Date(Number(data.qrt.date_epoch) * 1000).toISOString() : null,
    };
  }

  const publishedMs =
    (Number(data.date_epoch) > 0 ? Number(data.date_epoch) * 1000 : null) ||
    (data.date ? Date.parse(data.date) : null) ||
    snowflakeToTimestampMs(id) ||
    Date.now();

  return {
    id,
    url: canonicalUrl,
    handle,
    authorName: String(data.user_name || handle).trim(),
    avatarUrl: isSafeHttpUrl(data.user_profile_image_url) ? data.user_profile_image_url : '',
    verified: false,
    text: String(data.text || '').trim(),
    article: null,
    quote,
    media: {
      photos,
      videoThumbs,
    },
    imageUrl: photos[0] || videoThumbs[0] || '',
    metrics: {
      likes: safeInt(data.likes),
      retweets: safeInt(data.retweets),
      replies: safeInt(data.replies),
      views: 0,
      bookmarks: 0,
    },
    publishedMs,
    createdAt: new Date(publishedMs).toISOString(),
    replyingTo: data.replyingTo ? String(data.replyingTo) : null,
    replyingToStatus: data.replyingToID ? String(data.replyingToID) : null,
    threadParents: [],
    sourceProvider: 'vxtwitter',
  };
}

function normalizeXApiV2Tweet(tweet, usersById, mediaByKey, tweetsById) {
  if (!tweet || !tweet.id) return null;
  const user = usersById.get(tweet.author_id) || {};
  const handle = user.username || 'x_user';
  const id = String(tweet.id);
  const canonicalUrl = `https://x.com/${handle}/status/${id}`;

  const photos = [];
  const videoThumbs = [];
  const mediaKeys = tweet.attachments?.media_keys || [];
  for (const key of mediaKeys) {
    const m = mediaByKey.get(key);
    if (!m) continue;
    if (m.type === 'photo' && isSafeHttpUrl(m.url)) {
      photos.push(m.url);
    } else if (isSafeHttpUrl(m.preview_image_url)) {
      videoThumbs.push(m.preview_image_url);
    }
  }

  let quote = null;
  let replyingToStatus = null;
  for (const ref of tweet.referenced_tweets || []) {
    if (ref.type === 'replied_to') {
      replyingToStatus = String(ref.id);
    } else if (ref.type === 'quoted' && tweetsById.has(ref.id)) {
      const qt = tweetsById.get(ref.id);
      const qUser = usersById.get(qt.author_id) || {};
      const qHandle = qUser.username || 'x_user';
      quote = {
        id: String(qt.id),
        url: `https://x.com/${qHandle}/status/${qt.id}`,
        handle: qHandle,
        authorName: String(qUser.name || qHandle).trim(),
        text: String(qt.note_tweet?.text || qt.text || '').trim(),
        imageUrl: '',
        createdAt: qt.created_at || null,
      };
    }
  }

  const publishedMs = tweet.created_at ? Date.parse(tweet.created_at) : snowflakeToTimestampMs(id) || Date.now();
  const pm = tweet.public_metrics || {};

  return {
    id,
    url: canonicalUrl,
    handle,
    authorName: String(user.name || handle).trim(),
    avatarUrl: isSafeHttpUrl(user.profile_image_url) ? user.profile_image_url : '',
    verified: Boolean(user.verified),
    text: String(tweet.note_tweet?.text || tweet.text || '').trim(),
    article: null,
    quote,
    media: {
      photos,
      videoThumbs,
    },
    imageUrl: photos[0] || videoThumbs[0] || '',
    metrics: {
      likes: safeInt(pm.like_count),
      retweets: safeInt(pm.retweet_count),
      replies: safeInt(pm.reply_count),
      views: safeInt(pm.impression_count),
      bookmarks: safeInt(pm.bookmark_count),
    },
    publishedMs,
    createdAt: new Date(publishedMs).toISOString(),
    replyingTo: null,
    replyingToStatus,
    threadParents: [],
    sourceProvider: 'x_api_v2',
  };
}

function getCachedPost(id) {
  const entry = postCache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > POST_CACHE_TTL_MS) {
    postCache.delete(id);
    return null;
  }
  return entry.post;
}

function setCachedPost(post) {
  if (!post?.id) return;
  if (postCache.size >= POST_CACHE_MAX_ITEMS) {
    const oldestKey = postCache.keys().next().value;
    if (oldestKey) postCache.delete(oldestKey);
  }
  postCache.set(post.id, { cachedAt: Date.now(), post });
}

async function fetchSinglePostUncached(ref, { xBearerToken = '', signal = null } = {}) {
  const handle = ref.handle || 'i';
  const id = ref.id;

  // Optional X API v2 direct lookup when token is configured
  const cleanToken = String(xBearerToken || '').trim();
  if (cleanToken) {
    try {
      const apiUrl = `https://api.x.com/2/tweets/${id}?expansions=author_id,attachments.media_keys,referenced_tweets.id&tweet.fields=created_at,public_metrics,note_tweet,referenced_tweets&user.fields=name,username,profile_image_url,verified&media.fields=url,preview_image_url,type`;
      const res = await fetchTextSafe(apiUrl, {
        timeoutMs: 7000,
        headers: { Authorization: `Bearer ${cleanToken}` },
        signal,
      });
      if (res.ok) {
        const json = await res.json();
        const usersById = new Map((json.includes?.users || []).map((u) => [u.id, u]));
        const mediaByKey = new Map((json.includes?.media || []).map((m) => [m.media_key, m]));
        const tweetsById = new Map((json.includes?.tweets || []).map((t) => [t.id, t]));
        const post = normalizeXApiV2Tweet(json.data, usersById, mediaByKey, tweetsById);
        if (post && (post.text || post.article)) {
          return post;
        }
      }
    } catch {
      // Fallback silently to public fxtwitter / vxtwitter mirrors
    }
  }

  // Primary public JSON endpoint: fxtwitter
  try {
    const fxUrl = `https://api.fxtwitter.com/${encodeURIComponent(handle)}/status/${encodeURIComponent(id)}`;
    const fxRes = await fetchTextSafe(fxUrl, { timeoutMs: 7500, signal });
    if (fxRes.ok) {
      const fxJson = await fxRes.json();
      if (fxJson?.tweet) {
        const normalized = normalizeFxTweet(fxJson.tweet, ref);
        if (normalized) return normalized;
      }
    }
  } catch {
    // Fallback to vxtwitter
  }

  // Secondary public JSON endpoint: vxtwitter
  try {
    const vxUrl = `https://api.vxtwitter.com/${encodeURIComponent(handle)}/status/${encodeURIComponent(id)}`;
    const vxRes = await fetchTextSafe(vxUrl, { timeoutMs: 7500, signal });
    if (vxRes.ok) {
      const vxJson = await vxRes.json();
      const normalized = normalizeVxTweet(vxJson, ref);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore transient fallback error
  }

  return null;
}

/**
 * Read a full X post by URL, including optional parent thread reconstruction (up to 3 hops).
 */
export async function readXPost(
  rawUrlOrRef,
  { includeThread = true, maxThreadHops = 3, xBearerToken = '', signal = null } = {}
) {
  const ref = typeof rawUrlOrRef === 'string'
    ? parseXStatusUrl(rawUrlOrRef)
    : parseXStatusUrl(rawUrlOrRef?.url) || rawUrlOrRef;
  if (!ref?.id) return null;

  let rootPost = getCachedPost(ref.id);
  if (!rootPost) {
    rootPost = await fetchSinglePostUncached(ref, { xBearerToken, signal });
    if (!rootPost) return null;
    setCachedPost(rootPost);
  }

  if (!includeThread || !rootPost.replyingToStatus || maxThreadHops <= 0) {
    return rootPost;
  }

  const clonePost = { ...rootPost, threadParents: [...(rootPost.threadParents || [])] };
  if (clonePost.threadParents.length > 0) {
    return clonePost;
  }

  const visited = new Set([clonePost.id]);
  const parents = [];
  let cursorParentId = clonePost.replyingToStatus;
  let cursorParentHandle = clonePost.replyingTo || clonePost.handle || 'i';

  for (let hop = 0; hop < maxThreadHops && cursorParentId; hop++) {
    if (visited.has(cursorParentId)) break;
    visited.add(cursorParentId);

    const parentPost = await readXPost(
      `https://x.com/${cursorParentHandle || 'i'}/status/${cursorParentId}`,
      { includeThread: false, xBearerToken, signal }
    );
    if (!parentPost) break;

    const isSameAuthor = parentPost.handle.toLowerCase() === clonePost.handle.toLowerCase();
    // Include either the direct context tweet (hop 0) or continuing self-thread by same author
    if (hop === 0 || isSameAuthor) {
      parents.unshift({
        id: parentPost.id,
        url: parentPost.url,
        handle: parentPost.handle,
        authorName: parentPost.authorName,
        text: parentPost.text,
        createdAt: parentPost.createdAt,
        imageUrl: parentPost.imageUrl || '',
      });
    }

    if (!isSameAuthor) break;
    cursorParentId = parentPost.replyingToStatus;
    cursorParentHandle = parentPost.replyingTo || parentPost.handle || 'i';
  }

  clonePost.threadParents = parents;
  setCachedPost(clonePost);
  return clonePost;
}

/**
 * Hydrate an array of X URLs or raw strings containing X links concurrently.
 */
export async function readMultipleXPosts(inputs = [], options = {}) {
  const { includeThread = true, xBearerToken = '', signal = null, concurrency = 4 } = options;
  const refs = [];
  const seenIds = new Set();

  for (const item of inputs) {
    const extracted = typeof item === 'string'
      ? extractXStatusRefs(item)
      : item?.id && item?.url
        ? [item]
        : [];
    for (const ref of extracted) {
      if (!seenIds.has(ref.id)) {
        seenIds.add(ref.id);
        refs.push(ref);
      }
    }
  }

  const posts = [];
  const errors = [];

  for (let i = 0; i < refs.length; i += concurrency) {
    if (signal?.aborted) break;
    const chunk = refs.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      chunk.map((ref) => readXPost(ref, { includeThread, xBearerToken, signal }))
    );

    settled.forEach((res, idx) => {
      const target = chunk[idx];
      if (res.status === 'fulfilled' && res.value) {
        posts.push(res.value);
      } else {
        errors.push({
          url: target.url,
          reason: sanitizeSecretError(
            res.status === 'rejected'
              ? res.reason?.message || 'Lỗi đọc bài viết X.'
              : 'Không lấy được nội dung bài viết (có thể bài bị xóa hoặc tài khoản riêng tư).',
            xBearerToken
          ),
        });
      }
    });
  }

  return {
    posts,
    errors,
    requestedCount: refs.length,
  };
}

function normalizeHandleName(handle) {
  return String(handle || '')
    .trim()
    .replace(/^@/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
}

async function discoverViaXApiV2(handles, { xBearerToken, cutoffMs, signal }) {
  const cleanToken = String(xBearerToken || '').trim();
  const cleanHandles = handles.map(normalizeHandleName).filter(Boolean).slice(0, 14);
  if (!cleanToken || cleanHandles.length === 0) return [];

  const chunks = [];
  for (let i = 0; i < cleanHandles.length; i += 7) {
    chunks.push(cleanHandles.slice(i, i + 7));
  }

  const hydratedPosts = [];
  const startTimeIso = cutoffMs > 0
    ? new Date(Math.max(cutoffMs, Date.now() - 7 * 24 * 60 * 60 * 1000)).toISOString()
    : '';

  for (const group of chunks) {
    if (signal?.aborted) break;
    const query = `(${group.map((h) => `from:${h}`).join(' OR ')}) -is:retweet`;
    const params = new URLSearchParams({
      query,
      max_results: '15',
      expansions: 'author_id,attachments.media_keys,referenced_tweets.id',
      'tweet.fields': 'created_at,public_metrics,note_tweet,referenced_tweets',
      'user.fields': 'name,username,profile_image_url,verified',
      'media.fields': 'url,preview_image_url,type',
    });
    if (startTimeIso) {
      params.set('start_time', startTimeIso);
    }

    try {
      const res = await fetchTextSafe(`https://api.x.com/2/tweets/search/recent?${params.toString()}`, {
        timeoutMs: 8000,
        headers: { Authorization: `Bearer ${cleanToken}` },
        signal,
      });
      if (!res.ok) continue;
      const json = await res.json();
      const usersById = new Map((json.includes?.users || []).map((u) => [u.id, u]));
      const mediaByKey = new Map((json.includes?.media || []).map((m) => [m.media_key, m]));
      const tweetsById = new Map((json.includes?.tweets || []).map((t) => [t.id, t]));
      for (const tweet of json.data || []) {
        const normalized = normalizeXApiV2Tweet(tweet, usersById, mediaByKey, tweetsById);
        if (normalized) {
          normalized.discoverySource = 'X API v2';
          setCachedPost(normalized);
          hydratedPosts.push(normalized);
        }
      }
    } catch {
      // Fallback gracefully to public discovery layers
    }
  }

  return hydratedPosts;
}

async function discoverViaCustomBridge(handles, { bridgeTemplate, signal }) {
  if (!bridgeTemplate) return [];
  const cleanHandles = handles.map(normalizeHandleName).filter(Boolean).slice(0, 6);
  const candidateMap = new Map();

  const tasks = cleanHandles.map(async (handle) => {
    const url = /\{handle\}/i.test(bridgeTemplate)
      ? bridgeTemplate.replace(/\{handle\}/gi, encodeURIComponent(handle))
      : `${bridgeTemplate.replace(/\/+$/, '')}/${encodeURIComponent(handle)}`;
    try {
      const res = await fetchTextSafe(url, { timeoutMs: 7000, signal });
      if (!res.ok) return;
      const xml = await res.text();
      for (const ref of extractXStatusRefs(xml)) {
        if (!candidateMap.has(ref.id)) {
          candidateMap.set(ref.id, {
            ...ref,
            discoverySource: 'RSS Bridge',
            priorityBoost: 25,
          });
        }
      }
    } catch {
      // Ignore failing custom bridge fetch
    }
  });

  await Promise.allSettled(tasks);
  return Array.from(candidateMap.values());
}

async function discoverViaHnAlgolia({ cutoffMs, signal }) {
  const effectiveCutoffSec = cutoffMs > 0
    ? Math.floor(cutoffMs / 1000)
    : Math.floor((Date.now() - 5 * 24 * 60 * 60 * 1000) / 1000);

  const queries = ['x.com', 'twitter.com'];
  const candidateMap = new Map();

  const settled = await Promise.allSettled(
    queries.map(async (q) => {
      const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(q)}&tags=story&numericFilters=created_at_i>${effectiveCutoffSec}&hitsPerPage=15`;
      const res = await fetchTextSafe(url, { timeoutMs: 6000, signal });
      if (!res.ok) return [];
      const json = await res.json();
      return json?.hits || [];
    })
  );

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const hit of res.value) {
      const ref = parseXStatusUrl(hit?.url || '');
      if (!ref) continue;
      if (!candidateMap.has(ref.id)) {
        candidateMap.set(ref.id, {
          ...ref,
          discoverySource: 'HN Viral X',
          hnPoints: safeInt(hit.points),
          hnTitle: String(hit.title || '').trim(),
          priorityBoost: 40 + Math.min(40, safeInt(hit.points)),
        });
      }
    }
  }

  return Array.from(candidateMap.values());
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractBingRssLinks(xmlText) {
  const links = [];
  const itemMatches = String(xmlText || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches) {
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    if (!linkMatch) continue;
    const rawLink = decodeXmlEntities(linkMatch[1]).trim();
    const ref = parseXStatusUrl(rawLink);
    if (ref) links.push(ref);
  }
  return links;
}

async function discoverViaBingRss(handles, { cutoffMs, signal }) {
  const cleanHandles = handles.map(normalizeHandleName).filter(Boolean);
  const candidateMap = new Map();
  const hitHandles = new Set();

  for (let i = 0; i < cleanHandles.length; i += 3) {
    if (signal?.aborted) break;
    const batch = cleanHandles.slice(i, i + 3);
    const settled = await Promise.allSettled(
      batch.map(async (handle) => {
        const query = `site:x.com/${handle}/status`;
        const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`;
        const res = await fetchTextSafe(url, { timeoutMs: 5500, signal });
        if (!res.ok) return { handle, refs: [] };
        const xml = await res.text();
        const rawRefs = extractBingRssLinks(xml);
        // Filter strictly for statuses belonging to the queried handle (avoids Bing profile links)
        const matched = rawRefs.filter(
          (r) => r.handle.toLowerCase() === handle.toLowerCase()
        );
        return { handle, refs: matched };
      })
    );

    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      const { handle, refs } = res.value;
      if (refs.length > 0) hitHandles.add(handle.toLowerCase());
      for (const ref of refs) {
        const approxMs = snowflakeToTimestampMs(ref.id);
        if (cutoffMs > 0 && approxMs && approxMs < cutoffMs) continue;
        if (!candidateMap.has(ref.id)) {
          candidateMap.set(ref.id, {
            ...ref,
            discoverySource: `@${handle} on X`,
            priorityBoost: 20,
          });
        }
      }
    }
  }

  return {
    candidates: Array.from(candidateMap.values()),
    hitHandles,
  };
}

async function discoverViaPoliteDdg(handles, { cutoffMs, signal }) {
  if (Date.now() < ddgCooldownUntil || handles.length === 0) {
    return { candidates: [], cooldownActive: Date.now() < ddgCooldownUntil };
  }

  const candidateMap = new Map();
  let cooldownActive = false;

  // Polite sequential lookup on at most 3 uncovered handles (never use &df= which triggers 202)
  for (const handle of handles.slice(0, 3)) {
    if (signal?.aborted) break;
    try {
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`site:x.com/${handle}/status`)}`;
      const res = await fetchTextSafe(url, {
        timeoutMs: 6000,
        headers: { Referer: 'https://html.duckduckgo.com/' },
        signal,
      });
      if (res.status === 202 || res.status === 429 || res.status === 403) {
        ddgCooldownUntil = Date.now() + DDG_COOLDOWN_MS;
        cooldownActive = true;
        break;
      }
      if (!res.ok) continue;
      const html = await res.text();
      for (const ref of extractXStatusRefs(html)) {
        if (ref.handle.toLowerCase() !== handle.toLowerCase()) continue;
        const approxMs = snowflakeToTimestampMs(ref.id);
        if (cutoffMs > 0 && approxMs && approxMs < cutoffMs) continue;
        if (!candidateMap.has(ref.id)) {
          candidateMap.set(ref.id, {
            ...ref,
            discoverySource: `@${handle} on X`,
            priorityBoost: 15,
          });
        }
      }
    } catch {
      // Ignore network hiccup
    }
  }

  return {
    candidates: Array.from(candidateMap.values()),
    cooldownActive,
  };
}

/**
 * Discover and hydrate real X posts from pinned URLs, tracked handles, embedded RSS links,
 * HN viral X posts, optional X API v2 / custom RSS bridge, and public index discovery.
 */
export async function discoverXPosts({
  handles = [],
  pinnedUrls = [],
  cutoffMs = 0,
  scanDepth = 'deep',
  maxPosts = 14,
  xBearerToken = '',
  xRssBridgeUrl = '',
  rssEmbeddedRefs = [],
  strictCutoff = true,
  disableDdg = false,
  signal = null,
} = {}) {
  const cleanBridgeUrl = xRssBridgeUrl ? validateRssBridgeUrl(xRssBridgeUrl) : '';
  const handleLimit = scanDepth === 'deep' ? 9 : 5;
  const normalizedHandles = handles.map(normalizeHandleName).filter(Boolean);
  const queriedHandles = normalizedHandles.slice(0, handleLimit);
  const trackedSet = new Set(normalizedHandles.map((h) => h.toLowerCase()));

  const diagnostics = {
    pinnedCount: 0,
    xApiCount: 0,
    bridgeCount: 0,
    hnCount: 0,
    bingCount: 0,
    ddgCount: 0,
    rssEmbeddedCount: 0,
    ddgCooldownActive: Date.now() < ddgCooldownUntil,
  };

  // 1. Hydrate pinned X URLs + X API v2 directly in parallel with HN + Bing discovery
  const candidateMap = new Map();
  const hydratedMap = new Map();

  for (const rawPinned of pinnedUrls) {
    const ref = typeof rawPinned === 'string' ? parseXStatusUrl(rawPinned) : parseXStatusUrl(rawPinned?.url);
    if (!ref) continue;
    candidateMap.set(ref.id, {
      ...ref,
      isPinned: true,
      discoverySource: 'Ghim trực tiếp',
      priorityBoost: 1000,
    });
    diagnostics.pinnedCount++;
  }

  for (const ref of rssEmbeddedRefs) {
    if (!ref?.id) continue;
    const approxMs = snowflakeToTimestampMs(ref.id);
    if (strictCutoff && cutoffMs > 0 && approxMs && approxMs < cutoffMs) continue;
    if (!candidateMap.has(ref.id)) {
      candidateMap.set(ref.id, {
        ...ref,
        discoverySource: ref.sourceLabel ? `RSS (${ref.sourceLabel})` : 'Nhúng trong RSS',
        priorityBoost: 30,
      });
      diagnostics.rssEmbeddedCount++;
    }
  }

  const [xApiRes, bridgeRes, hnRes, bingRes] = await Promise.allSettled([
    discoverViaXApiV2(queriedHandles, { xBearerToken, cutoffMs, signal }),
    discoverViaCustomBridge(queriedHandles, { bridgeTemplate: cleanBridgeUrl, signal }),
    discoverViaHnAlgolia({ cutoffMs, signal }),
    discoverViaBingRss(queriedHandles, { cutoffMs: strictCutoff ? cutoffMs : 0, signal }),
  ]);

  if (xApiRes.status === 'fulfilled') {
    for (const post of xApiRes.value) {
      hydratedMap.set(post.id, {
        ...post,
        isPinned: candidateMap.get(post.id)?.isPinned || false,
        discoverySource: 'X API v2',
      });
      diagnostics.xApiCount++;
    }
  }

  if (bridgeRes.status === 'fulfilled') {
    for (const ref of bridgeRes.value) {
      const approxMs = snowflakeToTimestampMs(ref.id);
      if (strictCutoff && cutoffMs > 0 && approxMs && approxMs < cutoffMs) continue;
      if (!candidateMap.has(ref.id) && !hydratedMap.has(ref.id)) {
        candidateMap.set(ref.id, ref);
        diagnostics.bridgeCount++;
      }
    }
  }

  if (hnRes.status === 'fulfilled') {
    for (const ref of hnRes.value) {
      if (!candidateMap.has(ref.id) && !hydratedMap.has(ref.id)) {
        candidateMap.set(ref.id, ref);
        diagnostics.hnCount++;
      }
    }
  }

  const bingHitHandles = bingRes.status === 'fulfilled' ? bingRes.value.hitHandles : new Set();
  if (bingRes.status === 'fulfilled') {
    for (const ref of bingRes.value.candidates) {
      if (!candidateMap.has(ref.id) && !hydratedMap.has(ref.id)) {
        candidateMap.set(ref.id, ref);
        diagnostics.bingCount++;
      }
    }
  }

  // 2. Polite DDG HTML fallback if candidate pool is thin and handles are uncovered
  const nonPinnedCount = Array.from(candidateMap.values()).filter((c) => !c.isPinned).length + hydratedMap.size;
  if (!disableDdg && nonPinnedCount < Math.min(8, maxPosts)) {
    const uncoveredHandles = queriedHandles.filter((h) => !bingHitHandles.has(h.toLowerCase()));
    if (uncoveredHandles.length > 0) {
      const ddgRes = await discoverViaPoliteDdg(uncoveredHandles, {
        cutoffMs: strictCutoff ? cutoffMs : 0,
        signal,
      });
      diagnostics.ddgCooldownActive = ddgRes.cooldownActive;
      for (const ref of ddgRes.candidates) {
        if (!candidateMap.has(ref.id) && !hydratedMap.has(ref.id)) {
          candidateMap.set(ref.id, ref);
          diagnostics.ddgCount++;
        }
      }
    }
  }

  // 3. Rank candidates to pick top pool for hydration
  const pendingCandidates = Array.from(candidateMap.values())
    .filter((ref) => !hydratedMap.has(ref.id))
    .sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      const trackA = trackedSet.has(a.handle.toLowerCase()) ? 1 : 0;
      const trackB = trackedSet.has(b.handle.toLowerCase()) ? 1 : 0;
      if (trackA !== trackB) return trackB - trackA;
      const tsA = snowflakeToTimestampMs(a.id) || 0;
      const tsB = snowflakeToTimestampMs(b.id) || 0;
      if (tsB !== tsA) return tsB - tsA;
      return (b.priorityBoost || 0) - (a.priorityBoost || 0);
    })
    .slice(0, Math.max(maxPosts + 6, 18));

  // Hydrate pinned + top posts concurrently
  const hydrationRes = await readMultipleXPosts(pendingCandidates, {
    includeThread: true,
    xBearerToken,
    signal,
    concurrency: 4,
  });

  const hydratedLookup = new Map(pendingCandidates.map((c) => [c.id, c]));
  for (const post of hydrationRes.posts) {
    const meta = hydratedLookup.get(post.id) || {};
    hydratedMap.set(post.id, {
      ...post,
      isPinned: Boolean(meta.isPinned),
      discoverySource: meta.discoverySource || post.sourceProvider,
      hnPoints: meta.hnPoints || 0,
      hnTitle: meta.hnTitle || '',
    });
  }

  // 4. Filter, deduplicate and sort hydrated posts
  const finalPosts = Array.from(hydratedMap.values())
    .filter((post) => {
      if (!post.text && !post.article?.title && !post.article?.previewText && !post.quote?.text) {
        return false;
      }
      if (post.isPinned) return true;
      if (strictCutoff && cutoffMs > 0 && post.publishedMs < cutoffMs) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      const scoreA = (a.metrics?.likes || 0) + (a.hnPoints || 0) * 5;
      const scoreB = (b.metrics?.likes || 0) + (b.hnPoints || 0) * 5;
      if (b.publishedMs !== a.publishedMs) return b.publishedMs - a.publishedMs;
      return scoreB - scoreA;
    })
    .slice(0, maxPosts);

  return {
    posts: finalPosts,
    diagnostics,
  };
}
