const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ARTICLE_CACHE = new Map();
const ARTICLE_CACHE_TTL_MS = 30 * 60 * 1000;
const ARTICLE_CACHE_MAX_ENTRIES = 400;

function isBlockedPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.localhost') ||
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

function validateArticleUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, status: 400, error: 'Đường dẫn bài viết không hợp lệ.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'Chỉ hỗ trợ đọc bài báo qua HTTP/HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, status: 400, error: 'Đường dẫn không hợp lệ.' };
  }

  const allowLoopback = process.env.ALLOW_LOCAL_ARTICLE_TEST === '1';
  const cleanHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLoopback = cleanHost === '127.0.0.1' || cleanHost === 'localhost' || cleanHost === '::1';

  if (!(allowLoopback && isLoopback) && isBlockedPrivateHost(parsed.hostname)) {
    return {
      ok: false,
      status: 400,
      error: 'Không cho phép truy cập địa chỉ nội bộ hoặc loopback.',
    };
  }

  return { ok: true, href: parsed.href, hostname: cleanHost.replace(/^www\./, '') };
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&#(\d+);/g, (m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&hellip;/g, '…')
    .replace(/&ldquo;/g, '“')
    .replace(/&rdquo;/g, '”')
    .replace(/&lsquo;/g, '‘')
    .replace(/&rsquo;/g, '’');
}

function stripNonContentTags(html = '') {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form[\s\S]*?<\/form>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ');
}

function extractReadableBlocks(htmlFragment = '') {
  const cleaned = stripNonContentTags(htmlFragment);
  const blocks = [];
  const seen = new Set();

  const blockRe = /<(h[1-4]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = blockRe.exec(cleaned)) !== null) {
    const tag = m[1].toLowerCase();
    const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 24 && !tag.startsWith('h')) continue;
    if (text.length < 8) continue;
    const norm = text.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    blocks.push(tag.startsWith('h') ? `\n## ${text}` : text);
  }

  if (blocks.length > 0) {
    return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  return decodeHtmlEntities(cleaned.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeta(html, patterns) {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      const val = decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim();
      if (val) return val;
    }
  }
  return '';
}

function combineSignals(timeoutMs, externalSignal) {
  const t = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return t;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([t, externalSignal]);
  }
  return t;
}

function sanitizeArticleImageUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || !/^https?:\/\//i.test(s)) return '';
  if (/(?:1x1|pixel|spacer|tracking|doubleclick|googlesyndication|gravatar\.com\/avatar|favicon|apple-touch-icon|sprite|blank\.gif|logo[-_.]?(?:white|dark|small)?\.(?:svg|png))/i.test(s)) {
    return '';
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function extractImageFromHtml(html, baseUrl) {
  const metaPatterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
    /<meta[^>]+property=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
    /"image"\s*:\s*"((?:https?:|\/)[^"\\]+)"/i,
    /"image"\s*:\s*\{\s*"@type"\s*:\s*"ImageObject"[^}]*"url"\s*:\s*"(https?:[^"\\]+)"/i,
  ];
  for (const pattern of metaPatterns) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    let resolvedUrl = decodeHtmlEntities(match[1]).trim();
    if (resolvedUrl.startsWith('//')) {
      resolvedUrl = `https:${resolvedUrl}`;
    } else if (resolvedUrl.startsWith('/')) {
      try {
        resolvedUrl = new URL(resolvedUrl, baseUrl).href;
      } catch {
        continue;
      }
    }
    const sanitized = sanitizeArticleImageUrl(resolvedUrl);
    if (sanitized) return sanitized;
  }
  return '';
}

function extractJsonLdArticleBody(html) {
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let longest = '';
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node.articleBody === 'string') {
      const clean = decodeHtmlEntities(node.articleBody).replace(/\s+/g, ' ').trim();
      if (clean.length > longest.length) longest = clean;
    }
    for (const key of Object.keys(node)) {
      if (key === '@graph' || key === 'mainEntity' || key === 'hasPart' || key === 'itemListElement') {
        visit(node[key]);
      }
    }
  };
  let m;
  while ((m = scriptRe.exec(html)) !== null) {
    const raw = (m[1] || '').trim();
    if (!raw || raw.length > 180_000) continue;
    try {
      visit(JSON.parse(raw));
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return longest;
}

function getCachedArticle(cacheKey, maxChars) {
  const entry = ARTICLE_CACHE.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.storedAt >= ARTICLE_CACHE_TTL_MS) {
    ARTICLE_CACHE.delete(cacheKey);
    return null;
  }
  // Touch LRU
  ARTICLE_CACHE.delete(cacheKey);
  ARTICLE_CACHE.set(cacheKey, entry);
  const res = entry.data;
  if (!res?.ok) return res;
  const sliced = res.text.slice(0, maxChars).trim();
  return {
    ...res,
    charCount: sliced.length,
    excerpt: sliced.slice(0, 260),
    text: sliced,
    cached: true,
  };
}

function setCachedArticle(cacheKey, data) {
  ARTICLE_CACHE.delete(cacheKey);
  ARTICLE_CACHE.set(cacheKey, { storedAt: Date.now(), data });
  while (ARTICLE_CACHE.size > ARTICLE_CACHE_MAX_ENTRIES) {
    const oldest = ARTICLE_CACHE.keys().next().value;
    if (oldest === undefined) break;
    ARTICLE_CACHE.delete(oldest);
  }
}

export async function readArticleFromUrl(
  rawUrl,
  { timeoutMs = 8000, maxBytes = 350_000, maxChars = 10_000, signal = null } = {}
) {
  const checked = validateArticleUrl(rawUrl);
  if (!checked.ok) return checked;

  const cached = getCachedArticle(checked.href, maxChars);
  if (cached) return cached;

  try {
    const res = await fetch(checked.href, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: combineSignals(timeoutMs, signal),
    });

    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: `Không tải được bài báo gốc (HTTP ${res.status}).`,
      };
    }

    const finalCheck = validateArticleUrl(res.url || checked.href);
    if (!finalCheck.ok) {
      return finalCheck;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('xhtml') && !contentType.includes('text/plain')) {
      return {
        ok: false,
        status: 400,
        error: 'Liên kết nguồn không phải trang bài viết HTML/văn bản.',
      };
    }

    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytesRead = 0;
      while (bytesRead < maxBytes) {
        const { value, done } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        bytesRead += value.length;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, maxBytes);
    }

    if (contentType.includes('text/plain')) {
      const storeCap = Math.max(maxChars, 10_000);
      const fullPlain = html.replace(/\s+/g, ' ').trim().slice(0, storeCap);
      const cachedPayload = {
        ok: true,
        url: checked.href,
        finalUrl: finalCheck.href,
        title: finalCheck.hostname,
        siteName: finalCheck.hostname,
        publishedAt: '',
        imageUrl: '',
        charCount: fullPlain.length,
        excerpt: fullPlain.slice(0, 260),
        text: fullPlain,
      };
      setCachedArticle(checked.href, cachedPayload);
      const sliced = fullPlain.slice(0, maxChars).trim();
      return { ...cachedPayload, charCount: sliced.length, excerpt: sliced.slice(0, 260), text: sliced };
    }

    const title =
      extractMeta(html, [
        /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
        /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i,
        /<title[^>]*>([\s\S]*?)<\/title>/i,
      ]) || finalCheck.hostname;

    const siteName =
      extractMeta(html, [
        /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i,
      ]) || finalCheck.hostname;

    const publishedAt = extractMeta(html, [
      /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']article:published_time["']/i,
      /"datePublished"\s*:\s*"([^"]+)"/i,
    ]);

    const imageUrl = extractImageFromHtml(html, finalCheck.href);

    const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);

    let text = '';
    if (articleMatch?.[1]) {
      text = extractReadableBlocks(articleMatch[1]);
    }
    if (text.length < 280 && mainMatch?.[1]) {
      const mainText = extractReadableBlocks(mainMatch[1]);
      if (mainText.length > text.length) text = mainText;
    }
    if (text.length < 280) {
      const ldBody = extractJsonLdArticleBody(html);
      if (ldBody.length > text.length) text = ldBody;
    }
    if (text.length < 280) {
      const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
      const bodyText = extractReadableBlocks(bodyMatch?.[1] || html);
      if (bodyText.length > text.length) text = bodyText;
    }

    if (text.length < 120) {
      return {
        ok: false,
        status: 422,
        imageUrl,
        error: 'Trang bài viết chặn trích xuất tự động hoặc quá ngắn (có thể cần JavaScript/đăng nhập).',
      };
    }

    const storeCap = Math.max(maxChars, 10_000);
    const fullText = text.slice(0, storeCap).trim();
    const cachedPayload = {
      ok: true,
      url: checked.href,
      finalUrl: finalCheck.href,
      title,
      siteName,
      publishedAt,
      imageUrl,
      charCount: fullText.length,
      excerpt: fullText.slice(0, 260),
      text: fullText,
    };
    setCachedArticle(checked.href, cachedPayload);

    const capped = fullText.slice(0, maxChars).trim();
    return {
      ...cachedPayload,
      charCount: capped.length,
      excerpt: capped.slice(0, 260),
      text: capped,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err?.name === 'TimeoutError'
        ? 'Quá thời gian tải nội dung bài báo gốc.'
        : `Lỗi tải bài báo gốc: ${err?.message || 'không xác định'}`,
    };
  }
}

export async function readArticlesBatch(
  urls = [],
  {
    concurrency = 14,
    timeoutMs = 4500,
    maxBytes = 280_000,
    maxChars = 1800,
    maxTotalMs = 18_000,
    signal = null,
    onProgress = null,
  } = {}
) {
  const uniqueUrls = [];
  const seen = new Set();
  for (const raw of urls) {
    const u = String(raw || '').trim();
    if (!u || seen.has(u) || !/^https?:\/\//i.test(u)) continue;
    seen.add(u);
    uniqueUrls.push(u);
  }

  const results = new Map();
  if (uniqueUrls.length === 0) return results;

  const deadline = Date.now() + maxTotalMs;
  let nextIdx = 0;
  let completed = 0;
  let succeeded = 0;

  const workerCount = Math.max(1, Math.min(concurrency, uniqueUrls.length));
  const worker = async () => {
    while (true) {
      if (signal?.aborted || Date.now() >= deadline) break;
      const idx = nextIdx++;
      if (idx >= uniqueUrls.length) break;
      const url = uniqueUrls[idx];
      const remaining = Math.max(800, deadline - Date.now());
      const res = await readArticleFromUrl(url, {
        timeoutMs: Math.min(timeoutMs, remaining),
        maxBytes,
        maxChars,
        signal,
      });
      results.set(url, res);
      completed += 1;
      if (res?.ok) succeeded += 1;
      if (typeof onProgress === 'function') {
        try {
          onProgress({ completed, total: uniqueUrls.length, succeeded });
        } catch {
          // ignore progress listener errors
        }
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
