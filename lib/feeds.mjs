import { readArticlesBatch } from './article_reader.mjs';
import { discoverXPosts, extractXStatusRefs } from './x_reader.mjs';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const SOURCE_PACK_IDS = [
  'x_social',
  'official_labs',
  'research_papers',
  'dev_oss',
  'tech_press',
  'newsletters',
  'vn_global',
];

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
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
    .replace(/&nbsp;/g, ' ');
}

function stripHtml(html = '') {
  return decodeHtmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveTimeRange(timeframeId, customTimeframe) {
  const presets = {
    '24h': { days: 1, label: '24 giờ qua' },
    '48h': { days: 2, label: '48 giờ qua' },
    '3d': { days: 3, label: '3 ngày qua' },
    '7d': { days: 7, label: '7 ngày qua' },
    '14d': { days: 14, label: '2 tuần qua' },
    '30d': { days: 30, label: '1 tháng qua' },
  };
  const now = Date.now();

  if (timeframeId === 'custom' && customTimeframe && typeof customTimeframe === 'object') {
    const mode = customTimeframe.mode === 'range' || customTimeframe.startDate ? 'range' : 'relative';
    if (mode === 'relative') {
      const unit = customTimeframe.unit === 'hours' ? 'hours' : 'days';
      const maxAmt = unit === 'hours' ? 720 : 365;
      const parsedAmt = Number.parseInt(customTimeframe.amount, 10);
      const amount = Number.isFinite(parsedAmt) && parsedAmt >= 1 ? Math.min(maxAmt, parsedAmt) : 5;
      const spanMs = amount * (unit === 'hours' ? 3_600_000 : 86_400_000);
      const startMs = now - spanMs;
      const endMs = now;
      const days = Math.max(1, Math.min(90, Math.ceil(spanMs / 86_400_000)));
      const label = unit === 'hours' ? `${amount} giờ qua` : `${amount} ngày qua`;
      return {
        days,
        startMs,
        cutoffMs: startMs,
        endMs,
        label,
        afterExpr: new Date(startMs).toISOString().slice(0, 10),
      };
    }

    const fromIso = customTimeframe.fromDate || customTimeframe.startDate || '';
    const toIso = customTimeframe.toDate || customTimeframe.endDate || '';
    if (fromIso && toIso) {
      const startMs = new Date(`${fromIso}T00:00:00+07:00`).getTime();
      const rawEndMs = new Date(`${toIso}T23:59:59+07:00`).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(rawEndMs) && rawEndMs >= startMs) {
        const endMs = rawEndMs > now ? now : rawEndMs;
        const days = Math.max(1, Math.min(90, Math.ceil((rawEndMs - startMs) / 86_400_000)));
        return {
          days,
          startMs,
          cutoffMs: startMs,
          endMs,
          label: fromIso === toIso ? `ngày ${fromIso}` : `từ ${fromIso} đến ${toIso}`,
          afterExpr: fromIso,
        };
      }
    }
  }

  const preset = presets[timeframeId] || presets['24h'];
  const startMs = now - preset.days * 86_400_000;
  const afterDate = new Date(startMs).toISOString().slice(0, 10);
  return {
    days: preset.days,
    startMs,
    cutoffMs: startMs,
    endMs: now,
    label: preset.label,
    afterExpr: afterDate,
  };
}

const TOPIC_FEEDS = {
  claude: {
    label: 'Claude / Anthropic',
    googleQueries: [
      'Anthropic OR "Claude" OR "Claude Code" OR "Boris Cherny" OR "Alex Albert"',
      'Anthropic Sonnet Opus MCP release pricing',
    ],
    bingQueries: ['Anthropic Claude AI', 'Claude Code Anthropic'],
    hnQueries: ['Anthropic Claude', 'Claude Code', 'MCP'],
    keywords: [
      'anthropic', 'claude', 'claude code', 'sonnet', 'opus', 'haiku',
      'bcherny', 'boris cherny', 'alexalbert', 'mikeyk', 'askell', 'mcp', 'model context protocol',
    ],
  },
  codex: {
    label: 'OpenAI & Codex',
    googleQueries: [
      'OpenAI OR "Codex" OR ChatGPT OR "OpenAI API" OR Sora',
      'OpenAIDevs OR "Greg Brockman" OR "Thibault Sottiaux" Codex update',
    ],
    bingQueries: ['OpenAI Codex ChatGPT', 'OpenAI API GPT update'],
    hnQueries: ['OpenAI', 'OpenAI Codex', 'ChatGPT'],
    keywords: [
      'openai', 'codex', 'chatgpt', 'gpt-', 'o3', 'o4', 'sora', 'openaidevs',
      'sottiaux', 'brockman', 'sam altman', 'responses api',
    ],
  },
  antigravity: {
    label: 'Google Antigravity & Gemini',
    googleQueries: [
      '"Google Antigravity" OR "Google Gemini" OR DeepMind OR "Google AI Studio"',
      '"Logan Kilpatrick" OR "Jeff Dean" OR "Oriol Vinyals" Gemini API CLI',
    ],
    bingQueries: ['Google Gemini DeepMind', 'Google AI Studio Gemini'],
    hnQueries: ['Google Gemini', 'DeepMind', 'Gemini CLI'],
    keywords: [
      'antigravity', 'gemini', 'deepmind', 'aistudio', 'ai studio', 'logan kilpatrick',
      'vinyals', 'jeff dean', 'paige bailey', 'gemma', 'veo', 'imagen', 'tpu', 'vertex',
    ],
  },
  banxian_tricks: {
    label: 'BanXian / AI Tools & Tricks',
    googleQueries: [
      '"AI coding agent" OR "vibe coding" OR "MCP server" OR "BanXian" OR "Simon Willison"',
      '"Dan Shipper" OR Every AI workflow tricks agent',
    ],
    bingQueries: ['AI coding agent workflow', 'MCP AI developer tools'],
    hnQueries: ['AI agent workflow', 'Simon Willison', 'coding agent'],
    keywords: [
      'banxian', 'zhuxufng', 'dan shipper', 'every.to', 'afaa_him', 'simon willison',
      'simonwillison', 'vibe coding', 'prompt engineering', 'agent workflow', 'trick',
      'subagent', 'coding agent', 'skills',
    ],
  },
  ai_general: {
    label: 'AI & Công nghệ nổi bật',
    googleQueries: [
      'DeepSeek OR Cursor OR xAI OR Grok OR Mistral OR Perplexity AI news',
      '"Hugging Face" OR Qwen OR Llama "open weights" OR LLM benchmark',
    ],
    bingQueries: ['DeepSeek Cursor AI', 'xAI Grok Mistral LLM'],
    hnQueries: ['LLM', 'DeepSeek', 'Cursor', 'xAI Grok'],
    keywords: [
      'deepseek', 'cursor', 'windsurf', 'xai', 'grok', 'mistral', 'llama', 'qwen',
      'perplexity', 'hugging face', 'llm', 'foundation model', 'reasoning', 'benchmark',
      'meta ai', 'multimodal', 'synthetic', 'ai ',
    ],
  },
  chips_hardware: {
    label: 'Chip, Bán dẫn & Phần cứng',
    googleQueries: [
      'NVIDIA OR AMD OR TSMC OR Broadcom AI GPU semiconductor chip HBM',
    ],
    bingQueries: ['NVIDIA AI GPU chip', 'TSMC Apple Silicon AMD'],
    hnQueries: ['NVIDIA GPU', 'TSMC', 'Apple Silicon'],
    keywords: [
      'nvidia', 'blackwell', 'rubin', 'cuda', 'amd', 'tsmc', 'intel', 'qualcomm',
      'snapdragon', 'apple silicon', 'm4', 'm5', 'hbm', 'semiconductor', 'gpu', 'npu',
      'wafer', 'data center', 'chip',
    ],
  },
  robotics_space: {
    label: 'Robotics, Xe tự hành & Vũ trụ',
    googleQueries: [
      '"humanoid robot" OR "Physical AI" OR Waymo OR "Figure AI" OR "Tesla Optimus"',
      'SpaceX OR Starship OR NASA satellite orbit aerospace',
    ],
    bingQueries: ['humanoid robot Waymo', 'SpaceX Starship NASA'],
    hnQueries: ['humanoid robot', 'Waymo', 'SpaceX Starship'],
    keywords: [
      'robot', 'humanoid', 'waymo', 'optimus', 'figure', 'unitree', 'boston dynamics',
      'autonomous', 'self-driving', 'fsd', 'physical ai', 'embodied', 'spacex',
      'starship', 'nasa', 'rocket', 'orbit', 'satellite', 'aerospace',
    ],
  },
  science_biotech: {
    label: 'Khoa học, Y sinh & Năng lượng',
    googleQueries: [
      '"quantum computing" OR "fusion energy" OR AlphaFold OR CRISPR OR "solid-state battery"',
    ],
    bingQueries: ['quantum computing fusion energy', 'AlphaFold CRISPR biotech AI'],
    hnQueries: ['quantum computing', 'fusion energy', 'biotech AI'],
    keywords: [
      'quantum', 'fusion', 'alphafold', 'crispr', 'biotech', 'protein', 'battery',
      'solid-state', 'superconductor', 'quanta', 'sciencedaily', 'physics', 'neuro',
      'drug discovery', 'energy',
    ],
  },
  devtools_oss: {
    label: 'Open-Source, GitHub & Phần mềm',
    googleQueries: [
      '"open source" OR GitHub trending AI OR TypeScript OR Rust OR Windows macOS browser security update',
    ],
    bingQueries: ['GitHub open source AI', 'TypeScript Rust developer tools'],
    hnQueries: ['GitHub', 'Show HN', 'TypeScript Rust'],
    keywords: [
      'open source', 'open-source', 'open weight', 'github', 'release', 'cli', 'sdk',
      'typescript', 'rust', 'python', 'javascript', 'postgres', 'sqlite', 'browser',
      'chrome', 'firefox', 'windows', 'macos', 'linux', 'security', 'cve', 'gguf', 'vllm',
    ],
  },
  vietnam_tech: {
    label: 'Công nghệ tại Việt Nam',
    googleQueries: [
      '"công nghệ Việt Nam" OR "AI Việt Nam" OR "bán dẫn Việt Nam" OR "Make in Viet Nam" OR "trung tâm dữ liệu Việt Nam"',
      'FPT OR Viettel OR VNG OR VNPT OR CMC OR VinAI OR "Zalo AI" công nghệ OR chip OR AI',
    ],
    bingQueries: [
      'công nghệ Việt Nam AI bán dẫn 5G',
      'FPT Viettel VNG VNPT startup công nghệ Việt Nam',
    ],
    hnQueries: [],
    keywords: [
      'việt nam', 'viet nam', 'vietnam', 'make in viet nam', 'fpt', 'viettel', 'vng',
      'vnpt', 'mobifone', 'cmc', 'vinai', 'vinbigdata', 'vinfast', 'zalo', 'momo',
      'vnpay', 'bkav', 'misa', 'xanh sm', 'hòa lạc', 'khu công nghệ cao', 'hà nội',
      'tp.hcm', 'đà nẵng', 'nghị quyết 57', 'công nghiệp công nghệ số', 'công nghệ số',
      'startup việt', 'kỹ sư việt', 'bán dẫn việt', 'trung tâm dữ liệu', '5g việt nam',
    ],
  },
};

const OFFICIAL_LAB_FEEDS = [
  { name: 'OpenAI News', url: 'https://openai.com/news/rss.xml', pack: 'official_labs' },
  { name: 'Anthropic News', url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_news.xml', pack: 'official_labs' },
  { name: 'Anthropic Engineering', url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_engineering.xml', pack: 'official_labs' },
  { name: 'Cursor Blog', url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_cursor.xml', pack: 'official_labs' },
  { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml', pack: 'official_labs' },
  { name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/', pack: 'official_labs' },
  { name: 'Hugging Face Blog', url: 'https://huggingface.co/blog/feed.xml', pack: 'official_labs' },
  { name: 'NVIDIA Blog', url: 'https://blogs.nvidia.com/feed/', pack: 'official_labs' },
  { name: 'Meta AI Engineering', url: 'https://engineering.fb.com/category/ai-research/feed/', pack: 'official_labs' },
  { name: 'AWS ML Blog', url: 'https://aws.amazon.com/blogs/machine-learning/feed/', pack: 'official_labs' },
];

const RESEARCH_PAPER_FEEDS = [
  { name: 'arXiv cs.AI', url: 'https://export.arxiv.org/rss/cs.AI', pack: 'research_papers' },
  { name: 'Quanta Magazine', url: 'https://api.quantamagazine.org/feed/', pack: 'research_papers' },
  { name: 'ScienceDaily Tech', url: 'https://www.sciencedaily.com/rss/matter_energy/technology.xml', pack: 'research_papers' },
];

const DEV_OSS_FEEDS = [
  { name: 'GitHub openai/codex', url: 'https://github.com/openai/codex/releases.atom', prefix: '[Codex Release] ', pack: 'dev_oss' },
  { name: 'GitHub anthropics/claude-code', url: 'https://github.com/anthropics/claude-code/releases.atom', prefix: '[Claude Code Release] ', pack: 'dev_oss' },
  { name: 'GitHub google-gemini/gemini-cli', url: 'https://github.com/google-gemini/gemini-cli/releases.atom', prefix: '[Gemini CLI Release] ', pack: 'dev_oss' },
  { name: 'Lobste.rs AI', url: 'https://lobste.rs/t/ai.rss', pack: 'dev_oss' },
  { name: 'Dev.to AI', url: 'https://dev.to/feed/tag/ai', pack: 'dev_oss' },
  { name: 'Product Hunt', url: 'https://www.producthunt.com/feed', pack: 'dev_oss' },
];

const TECH_PRESS_FEEDS = [
  { name: 'TestingCatalog', url: 'https://www.testingcatalog.com/rss/', pack: 'tech_press' },
  { name: 'The Decoder', url: 'https://the-decoder.com/feed/', pack: 'tech_press' },
  { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab', pack: 'tech_press' },
  { name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/', pack: 'tech_press' },
  { name: 'TechCrunch', url: 'https://techcrunch.com/feed/', pack: 'tech_press' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', pack: 'tech_press' },
  { name: 'VentureBeat AI', url: 'https://venturebeat.com/category/ai/feed/', pack: 'tech_press' },
  { name: 'Wired AI', url: 'https://www.wired.com/feed/tag/ai/latest/rss', pack: 'tech_press' },
  { name: 'IEEE Spectrum AI', url: 'https://spectrum.ieee.org/feeds/topic/artificial-intelligence.rss', pack: 'tech_press' },
  { name: "Tom's Hardware", url: 'https://www.tomshardware.com/feeds/all', pack: 'tech_press' },
  { name: 'Space.com', url: 'https://www.space.com/feeds/all', pack: 'tech_press' },
];

const NEWSLETTER_FEEDS = [
  { name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', pack: 'newsletters' },
  { name: 'Import AI', url: 'https://importai.substack.com/feed', pack: 'newsletters' },
  { name: 'Ahead of AI (Raschka)', url: 'https://magazine.sebastianraschka.com/feed', pack: 'newsletters' },
  { name: 'Interconnects', url: 'https://www.interconnects.ai/feed', pack: 'newsletters' },
  { name: 'One Useful Thing', url: 'https://www.oneusefulthing.org/feed', pack: 'newsletters' },
];

const VN_DIRECT_FEEDS = [
  { name: 'VnExpress Số Hóa', url: 'https://vnexpress.net/rss/so-hoa.rss', pack: 'vn_global' },
  { name: 'Dân Trí Công nghệ', url: 'https://dantri.com.vn/rss/cong-nghe.rss', pack: 'vn_global' },
  { name: 'Tuổi Trẻ Nhịp sống số', url: 'https://tuoitre.vn/rss/nhip-song-so.rss', pack: 'vn_global' },
  { name: 'Tinh tế', url: 'https://tinhte.vn/rss', pack: 'vn_global' },
];

const BLUESKY_AI_ACTORS = [
  { actor: 'simonwillison.net', label: 'Bluesky @simonwillison.net' },
  { actor: 'emollick.bsky.social', label: 'Bluesky @emollick' },
  { actor: 'techcrunch.com', label: 'Bluesky @techcrunch' },
  { actor: 'theverge.com', label: 'Bluesky @theverge' },
  { actor: 'arstechnica.com', label: 'Bluesky @arstechnica' },
  { actor: 'wired.com', label: 'Bluesky @wired' },
];

const JUNK_IMAGE_PATTERNS = [
  /googleusercontent\.com\/.*(?:=s\d{1,2}\b|J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc)/i,
  /news\.google\.com/i,
  /gstatic\.com/i,
  /1x1|pixel|spacer|blank\.(gif|png)/i,
  /favicon\.ico|apple-touch-icon/i,
  /doubleclick\.net|googlesyndication/i,
  /logo[-_]?(small|icon|mini)/i,
  /\/ads?\//i,
];

function isJunkImageUrl(url) {
  if (!url || typeof url !== 'string') return true;
  if (!/^https?:\/\//i.test(url)) return true;
  return JUNK_IMAGE_PATTERNS.some((re) => re.test(url));
}

function sanitizeArticleImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const clean = decodeHtmlEntities(url).trim().replace(/^http:\/\//i, 'https://');
  if (isJunkImageUrl(clean)) return '';
  return clean;
}

function extractImageFromFeedBlock(block) {
  const candidates = [];

  const mediaContentRe = /<media:content\b([^>]+)>/gi;
  let m;
  while ((m = mediaContentRe.exec(block)) !== null) {
    const attrs = m[1];
    const urlMatch = attrs.match(/\burl=["']([^"']+)["']/i);
    if (urlMatch) candidates.push(urlMatch[1]);
  }

  const mediaThumbRe = /<media:thumbnail\b([^>]+)>/gi;
  while ((m = mediaThumbRe.exec(block)) !== null) {
    const urlMatch = m[1].match(/\burl=["']([^"']+)["']/i);
    if (urlMatch) candidates.push(urlMatch[1]);
  }

  const enclosureRe = /<enclosure\b([^>]+)>/gi;
  while ((m = enclosureRe.exec(block)) !== null) {
    const attrs = m[1];
    const typeMatch = attrs.match(/\btype=["']([^"']+)["']/i);
    const urlMatch = attrs.match(/\burl=["']([^"']+)["']/i);
    if (urlMatch && (!typeMatch || /image/i.test(typeMatch[1]))) {
      candidates.push(urlMatch[1]);
    }
  }

  const decoded = decodeHtmlEntities(block);
  const imgTagRe = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  while ((m = imgTagRe.exec(decoded)) !== null) {
    candidates.push(m[1]);
  }

  for (const raw of candidates) {
    const clean = sanitizeArticleImageUrl(raw);
    if (clean) return clean;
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

async function fetchOgImageForUrl(articleUrl, { timeoutMs = 3500, signal = null } = {}) {
  if (!articleUrl || !/^https?:\/\//i.test(articleUrl)) return '';
  if (articleUrl.includes('news.google.com') || /\/(?:x|twitter)\.com\//i.test(articleUrl)) {
    return '';
  }

  try {
    const res = await fetch(articleUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: combineSignals(timeoutMs, signal),
    });

    if (!res.ok) return '';
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('xhtml')) return '';

    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytesRead = 0;
      while (bytesRead < 140_000) {
        const { value, done } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        bytesRead += value.length;
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 140_000);
    }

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
      if (match?.[1]) {
        let resolvedUrl = decodeHtmlEntities(match[1]).trim();
        if (resolvedUrl.startsWith('//')) {
          resolvedUrl = `https:${resolvedUrl}`;
        } else if (resolvedUrl.startsWith('/')) {
          try {
            resolvedUrl = new URL(resolvedUrl, res.url || articleUrl).href;
          } catch {
            continue;
          }
        }
        const sanitized = sanitizeArticleImageUrl(resolvedUrl);
        if (sanitized) return sanitized;
      }
    }
    return '';
  } catch {
    return '';
  }
}

export async function enrichSourcesWithImages(sources = [], options = {}) {
  const { maxFetch = 24, concurrency = 8, timeoutMs = 3500, signal = null } = options;
  const candidates = sources
    .map((src, idx) => ({ src, idx }))
    .filter(
      ({ src }) =>
        src?.uri &&
        !src.imageUrl &&
        !src.uri.includes('news.google.com') &&
        !/(?:x|twitter)\.com/i.test(src.uri)
    )
    .slice(0, maxFetch);

  if (candidates.length === 0) return sources;

  const results = [...sources];
  for (let i = 0; i < candidates.length; i += concurrency) {
    if (signal?.aborted) break;
    const batch = candidates.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map(async ({ src, idx }) => {
        const img = await fetchOgImageForUrl(src.uri, { timeoutMs, signal });
        return { idx, img };
      })
    );
    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value.img) {
        results[res.value.idx] = {
          ...results[res.value.idx],
          imageUrl: res.value.img,
        };
      }
    }
  }
  return results;
}

async function enrichPerTopicArticlesWithFullContent(
  perTopicResults,
  {
    maxFetch = 120,
    concurrency = 14,
    timeoutMs = 4500,
    maxChars = 1800,
    maxTotalMs = 20_000,
    signal = null,
    onProgress = null,
  } = {}
) {
  const targetsByUrl = new Map();
  let preFullCount = 0;

  for (const section of perTopicResults) {
    for (const art of section.articles || []) {
      if (!art?.url || art.isXPost) continue;
      if (art.feedContent && art.feedContent.length >= 900 && art.imageUrl) {
        art.fullText = art.feedContent;
        art.readFull = true;
        preFullCount += 1;
        continue;
      }
      if (art.url.includes('news.google.com') || /(?:x|twitter)\.com/i.test(art.url)) {
        continue;
      }
      if (!targetsByUrl.has(art.url)) {
        if (targetsByUrl.size >= maxFetch) continue;
        targetsByUrl.set(art.url, []);
      }
      targetsByUrl.get(art.url).push(art);
    }
  }

  const uniqueUrls = Array.from(targetsByUrl.keys());
  if (uniqueUrls.length === 0) {
    return { fullReadCount: preFullCount, fullReadAttempted: 0 };
  }

  const batchResults = await readArticlesBatch(uniqueUrls, {
    concurrency,
    timeoutMs,
    maxBytes: 280_000,
    maxChars,
    maxTotalMs,
    signal,
    onProgress: typeof onProgress === 'function'
      ? (info) => onProgress({ stage: 'reading_articles', ...info })
      : null,
  });

  let fetchedOkUrls = 0;
  for (const [url, res] of batchResults.entries()) {
    const articles = targetsByUrl.get(url) || [];
    if (res?.ok && res.text) {
      fetchedOkUrls += 1;
      for (const art of articles) {
        if (!art.imageUrl && res.imageUrl) {
          art.imageUrl = res.imageUrl;
        }
        if (res.text.length >= (art.feedContent?.length || 0)) {
          art.fullText = res.text;
        } else {
          art.fullText = art.feedContent;
        }
        art.readFull = true;
      }
    } else if (res?.imageUrl) {
      for (const art of articles) {
        if (!art.imageUrl) art.imageUrl = res.imageUrl;
      }
    }
  }

  // Mark articles whose RSS feedContent was already rich enough as readFull
  for (const section of perTopicResults) {
    for (const art of section.articles || []) {
      if (!art.readFull && art.feedContent && art.feedContent.length >= 500) {
        art.fullText = art.feedContent;
        art.readFull = true;
      }
    }
  }

  return {
    fullReadCount: preFullCount + fetchedOkUrls,
    fullReadAttempted: uniqueUrls.length,
  };
}

function parseGoogleNewsRss(xml, maxItems = 12) {
  const items = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const embeddedRefs = [];

  for (const block of itemMatches) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);

    const rawTitle = decodeHtmlEntities(titleMatch?.[1] || '').trim();
    const url = decodeHtmlEntities(linkMatch?.[1] || '').trim();
    const pubDateStr = decodeHtmlEntities(dateMatch?.[1] || '').trim();
    const publishedMs = pubDateStr ? Date.parse(pubDateStr) : NaN;
    const rawDesc = descMatch?.[1] || '';
    const snippet = stripHtml(rawDesc).slice(0, 360);
    const imageUrl = extractImageFromFeedBlock(block);

    for (const ref of extractXStatusRefs(`${url} ${rawDesc}`)) {
      embeddedRefs.push({ ...ref, sourceLabel: decodeHtmlEntities(sourceMatch?.[1] || 'Google News') });
    }

    let title = rawTitle;
    let source = decodeHtmlEntities(sourceMatch?.[1] || '').trim();
    if (!source && rawTitle.includes(' - ')) {
      const lastDash = rawTitle.lastIndexOf(' - ');
      source = rawTitle.slice(lastDash + 3).trim();
      title = rawTitle.slice(0, lastDash).trim();
    }

    if (title && url) {
      items.push({
        title,
        url,
        source: source || 'Google News',
        pack: 'vn_global',
        publishedAt: !Number.isNaN(publishedMs) ? new Date(publishedMs).toISOString() : null,
        publishedMs: !Number.isNaN(publishedMs) ? publishedMs : 0,
        snippet,
        imageUrl,
      });
    }
    if (items.length >= maxItems) break;
  }

  return { items, embeddedRefs };
}

function parseDirectFeedXml(xml, feedMeta, cutoffMs, maxItems = 14) {
  const items = [];
  const embeddedRefs = [];
  const rssMatches = xml.match(/<item\b[\s\S]*?<\/item>/g) || [];
  const atomMatches = rssMatches.length === 0 ? xml.match(/<entry\b[\s\S]*?<\/entry>/g) || [] : [];
  const blocks = rssMatches.length > 0 ? rssMatches : atomMatches;

  for (const block of blocks) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    let url = '';
    const rssLink = block.match(/<link>([\s\S]*?)<\/link>/);
    if (rssLink) {
      url = decodeHtmlEntities(rssLink[1]).trim();
    } else {
      const atomAltLink =
        block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
        block.match(/<link[^>]*href=["']([^"']+)["']/i);
      if (atomAltLink) url = decodeHtmlEntities(atomAltLink[1]).trim();
    }

    const dateMatch = block.match(/<(?:pubDate|published|updated)>([\s\S]*?)<\/(?:pubDate|published|updated)>/);
    const pubDateStr = decodeHtmlEntities(dateMatch?.[1] || '').trim();
    const publishedMs = pubDateStr ? Date.parse(pubDateStr) : NaN;

    if (!Number.isNaN(publishedMs) && publishedMs < cutoffMs) {
      continue;
    }

    const descMatch = block.match(/<(?:description|summary|content|content:encoded)[^>]*>([\s\S]*?)<\/(?:description|summary|content|content:encoded)>/);
    const contentEncodedMatch = block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i);
    const rawDesc = contentEncodedMatch?.[1] || descMatch?.[1] || '';
    const strippedBody = stripHtml(rawDesc);
    const snippet = strippedBody.slice(0, 360);
    const feedContent = strippedBody.length >= 200 ? strippedBody.slice(0, 1800) : '';
    const imageUrl = extractImageFromFeedBlock(block);

    for (const ref of extractXStatusRefs(`${url} ${rawDesc}`)) {
      embeddedRefs.push({ ...ref, sourceLabel: feedMeta.name });
    }

    const rawTitle = stripHtml(titleMatch?.[1] || '');
    const title = feedMeta.prefix ? `${feedMeta.prefix}${rawTitle}` : rawTitle;

    if (title && url) {
      items.push({
        title,
        url,
        source: feedMeta.name,
        pack: feedMeta.pack || 'tech_press',
        publishedAt: !Number.isNaN(publishedMs) ? new Date(publishedMs).toISOString() : null,
        publishedMs: !Number.isNaN(publishedMs) ? publishedMs : Date.now(),
        snippet,
        ...(feedContent ? { feedContent } : {}),
        imageUrl,
      });
    }
    if (items.length >= maxItems) break;
  }

  return { items, embeddedRefs };
}

async function fetchDirectEditorialFeed(feedMeta, cutoffMs, maxItems = 12, signal = null) {
  try {
    const res = await fetch(feedMeta.url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      redirect: 'follow',
      signal: combineSignals(6500, signal),
    });
    if (!res.ok) return { items: [], embeddedRefs: [] };
    const xml = await res.text();
    return parseDirectFeedXml(xml, feedMeta, cutoffMs, maxItems);
  } catch {
    return { items: [], embeddedRefs: [] };
  }
}

async function fetchHfDailyPapers(cutoffMs, limit = 15, signal = null) {
  try {
    const url = `https://huggingface.co/api/daily_papers?limit=${limit}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: combineSignals(6500, signal),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    const items = [];
    for (const row of list) {
      const paper = row?.paper || row;
      const id = paper?.id;
      const title = String(paper?.title || row?.title || '').trim();
      if (!id || !title) continue;
      const pubMs = paper?.publishedAt ? Date.parse(paper.publishedAt) : Date.now();
      if (!Number.isNaN(pubMs) && pubMs < cutoffMs) continue;
      const upvotes = Number(paper?.upvotes || 0);
      const summaryFull = String(paper?.summary || '').replace(/\s+/g, ' ').trim();
      const summary = summaryFull.slice(0, 360);
      const feedContent = summaryFull.length >= 200 ? summaryFull.slice(0, 1200) : '';
      items.push({
        title: upvotes > 0 ? `${title} (▲${upvotes})` : title,
        url: `https://huggingface.co/papers/${id}`,
        source: 'HF Daily Papers',
        pack: 'research_papers',
        publishedAt: new Date(!Number.isNaN(pubMs) ? pubMs : Date.now()).toISOString(),
        publishedMs: !Number.isNaN(pubMs) ? pubMs : Date.now(),
        snippet: summary,
        ...(feedContent ? { feedContent } : {}),
        imageUrl: sanitizeArticleImageUrl(row?.thumbnail || ''),
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchGithubTrendingAiRepos(days = 7, signal = null) {
  const windowDays = Math.max(7, Math.min(30, days));
  const sinceDate = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10);
  const query = `topic:ai OR topic:llm OR topic:agents pushed:>=${sinceDate}`;
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=10`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/vnd.github+json',
      },
      signal: combineSignals(6000, signal),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const repos = Array.isArray(data?.items) ? data.items : [];
    return repos
      .filter((r) => r?.full_name && r?.html_url)
      .map((r) => {
        const pubMs = r.pushed_at ? Date.parse(r.pushed_at) : Date.now();
        return {
          title: `${r.full_name} (★${Number(r.stargazers_count || 0).toLocaleString('en-US')})`,
          url: r.html_url,
          source: 'GitHub Trending AI',
          pack: 'dev_oss',
          publishedAt: new Date(!Number.isNaN(pubMs) ? pubMs : Date.now()).toISOString(),
          publishedMs: !Number.isNaN(pubMs) ? pubMs : Date.now(),
          snippet: String(r.description || '').slice(0, 240),
          imageUrl: '',
        };
      });
  } catch {
    return [];
  }
}

async function fetchBlueskyAiFeed(cutoffMs, signal = null) {
  const settled = await Promise.allSettled(
    BLUESKY_AI_ACTORS.map(async ({ actor, label }) => {
      const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actor)}&limit=5`;
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: combineSignals(5500, signal),
      });
      if (!res.ok) return [];
      const json = await res.json();
      const feed = Array.isArray(json?.feed) ? json.feed : [];
      const results = [];
      for (const entry of feed) {
        const post = entry?.post;
        const record = post?.record;
        const text = String(record?.text || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const pubMs = record?.createdAt ? Date.parse(record.createdAt) : Date.now();
        if (!Number.isNaN(pubMs) && pubMs < cutoffMs) continue;
        const rkey = String(post?.uri || '').split('/').pop();
        const postUrl = rkey ? `https://bsky.app/profile/${actor}/post/${rkey}` : `https://bsky.app/profile/${actor}`;
        const thumb = sanitizeArticleImageUrl(
          post?.embed?.images?.[0]?.thumb || post?.embed?.external?.thumb || ''
        );
        results.push({
          title: text.length > 105 ? `${text.slice(0, 102)}…` : text,
          url: postUrl,
          source: label,
          pack: 'x_social',
          publishedAt: new Date(!Number.isNaN(pubMs) ? pubMs : Date.now()).toISOString(),
          publishedMs: !Number.isNaN(pubMs) ? pubMs : Date.now(),
          snippet: text.slice(0, 260),
          imageUrl: thumb,
        });
      }
      return results;
    })
  );

  const items = [];
  for (const res of settled) {
    if (res.status === 'fulfilled') items.push(...res.value);
  }
  return items;
}

function normalizeBingThumbUrl(rawImg) {
  let clean = decodeHtmlEntities(rawImg || '').trim().replace(/^http:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(clean)) return '';
  if (clean.includes('bing.com/th') && !/[?&]w=/.test(clean)) {
    clean += (clean.includes('?') ? '&' : '?') + 'w=800&c=7&rs=1';
  }
  return isJunkImageUrl(clean) ? '' : clean;
}

function parseBingNewsRss(xml, cutoffMs = 0, maxItems = 10) {
  const items = [];
  const itemMatches = String(xml || '').match(/<item>[\s\S]*?<\/item>/g) || [];
  const embeddedRefs = [];

  for (const block of itemMatches) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);
    const sourceMatch = block.match(/<News:Source[^>]*>([\s\S]*?)<\/News:Source>/i);
    const imgMatch = block.match(/<News:Image[^>]*>([\s\S]*?)<\/News:Image>/i);

    const title = stripHtml(titleMatch?.[1] || '');
    const rawLink = decodeHtmlEntities(linkMatch?.[1] || '').trim();
    let url = rawLink;
    try {
      const parsedLink = new URL(rawLink);
      const targetUrl = parsedLink.searchParams.get('url');
      if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
        url = targetUrl;
      }
    } catch {
      // keep rawLink
    }

    const pubDateStr = decodeHtmlEntities(dateMatch?.[1] || '').trim();
    const publishedMs = pubDateStr ? Date.parse(pubDateStr) : NaN;
    if (cutoffMs > 0 && !Number.isNaN(publishedMs) && publishedMs < cutoffMs) {
      continue;
    }

    const rawDesc = descMatch?.[1] || '';
    const snippet = stripHtml(rawDesc).slice(0, 360);
    const imageUrl = normalizeBingThumbUrl(imgMatch?.[1] || '');
    let source = decodeHtmlEntities(sourceMatch?.[1] || '').trim();
    if (!source) {
      try {
        source = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        source = 'Bing News';
      }
    }

    for (const ref of extractXStatusRefs(`${url} ${rawDesc}`)) {
      embeddedRefs.push({ ...ref, sourceLabel: source });
    }

    if (title && url && !url.includes('bing.com/news/apiclick')) {
      items.push({
        title,
        url,
        source,
        pack: 'vn_global',
        publishedAt: !Number.isNaN(publishedMs) ? new Date(publishedMs).toISOString() : null,
        publishedMs: !Number.isNaN(publishedMs) ? publishedMs : 0,
        snippet,
        imageUrl,
      });
    }
    if (items.length >= maxItems) break;
  }

  return { items, embeddedRefs };
}

async function fetchBingNewsQuery(query, range, maxItems = 10, signal = null) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return { items: [], embeddedRefs: [] };
  const isVnQuery = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(cleanQ);
  const mkt = isVnQuery ? 'vi-VN' : 'en-US';
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(cleanQ)}&mkt=${mkt}&format=rss`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: combineSignals(6500, signal),
    });
    if (!res.ok) return { items: [], embeddedRefs: [] };
    const xml = await res.text();
    return parseBingNewsRss(xml, range.cutoffMs, maxItems);
  } catch {
    return { items: [], embeddedRefs: [] };
  }
}

async function fetchGoogleNewsQuery(query, range, maxItems = 10, signal = null) {
  const isRecentHour = range.days <= 2;
  const fullQuery = isRecentHour ? `${query} when:${range.days * 24}h` : `${query} after:${range.afterExpr}`;
  const isVnQuery = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(query);
  const langParams = isVnQuery ? 'hl=vi&gl=VN&ceid=VN:vi' : 'hl=en-US&gl=US&ceid=US:en';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(fullQuery)}&${langParams}`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: combineSignals(7000, signal),
    });
    if (!res.ok) return { items: [], embeddedRefs: [] };
    const xml = await res.text();
    return parseGoogleNewsRss(xml, maxItems);
  } catch {
    return { items: [], embeddedRefs: [] };
  }
}

async function fetchHnQuery(query, cutoffMs, hitsPerPage = 8, signal = null) {
  const cutoffSec = Math.floor(cutoffMs / 1000);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&numericFilters=created_at_i>${cutoffSec}&hitsPerPage=${hitsPerPage}`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: combineSignals(6000, signal),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.hits || [])
      .filter((hit) => hit.title && (hit.url || hit.objectID))
      .map((hit) => ({
        title: hit.title,
        url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
        source: `Hacker News (${hit.points || 0}★)`,
        pack: 'dev_oss',
        publishedAt: hit.created_at || null,
        publishedMs: hit.created_at_i ? hit.created_at_i * 1000 : 0,
        snippet: `${hit.num_comments || 0} bình luận tại Hacker News.`,
        imageUrl: '',
      }));
  } catch {
    return [];
  }
}

async function runBatchedFeeds(feedList, cutoffMs, maxPerFeed, concurrency = 6, signal = null) {
  const items = [];
  const embeddedRefs = [];
  for (let i = 0; i < feedList.length; i += concurrency) {
    if (signal?.aborted) break;
    const batch = feedList.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map((f) => fetchDirectEditorialFeed(f, cutoffMs, maxPerFeed, signal))
    );
    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      items.push(...res.value.items);
      embeddedRefs.push(...res.value.embeddedRefs);
    }
  }
  return { items, embeddedRefs };
}

function matchesTopicKeywords(article, keywords) {
  if (!Array.isArray(keywords) || keywords.length === 0) return false;
  const haystack = `${article.title || ''} ${article.snippet || ''} ${article.source || ''}`.toLowerCase();
  return keywords.some((kw) => haystack.includes(kw));
}

function normalizeTitleTokens(title = '') {
  const clean = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  return new Set(clean.split(/\s+/).filter((t) => t.length > 1));
}

function titleJaccard(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let intersect = 0;
  for (const tok of aSet) {
    if (bSet.has(tok)) intersect += 1;
  }
  const union = aSet.size + bSet.size - intersect;
  return union > 0 ? intersect / union : 0;
}

function articleQualityScore(art) {
  let score = 0;
  if (art?.url && !art.url.includes('news.google.com')) score += 1000;
  if (art?.imageUrl) score += 400;
  if (art?.isXPost) score += 300;
  score += Math.min(300, Math.round((art?.feedContent?.length || art?.snippet?.length || 0) / 4));
  if (art?.publishedMs) score += Math.min(50, Math.max(0, Math.round((art.publishedMs - (Date.now() - 30 * 86_400_000)) / 86_400_000)));
  return score;
}

function deduplicateByTitleSimilarity(articles, threshold = 0.72) {
  const kept = [];
  for (const art of articles) {
    const tokens = normalizeTitleTokens(art?.title || '');
    const score = articleQualityScore(art);
    if (tokens.size < 3) {
      kept.push({ art, tokens, score });
      continue;
    }
    let dupIdx = -1;
    for (let i = 0; i < kept.length; i += 1) {
      if (kept[i].tokens.size < 3) continue;
      if (titleJaccard(tokens, kept[i].tokens) >= threshold) {
        dupIdx = i;
        break;
      }
    }
    if (dupIdx === -1) {
      kept.push({ art, tokens, score });
    } else if (score > kept[dupIdx].score) {
      kept[dupIdx] = { art, tokens, score };
    }
  }
  return kept.map((k) => k.art);
}

function pickBalancedArticles(articles, limit) {
  const bySource = new Map();
  for (const art of articles) {
    const src = (art.source || 'Unknown').toLowerCase();
    if (!bySource.has(src)) bySource.set(src, []);
    bySource.get(src).push(art);
  }

  for (const list of bySource.values()) {
    list.sort((a, b) => {
      const tb = b.publishedMs || 0;
      const ta = a.publishedMs || 0;
      // Within a 12-hour window, prefer illustrated or direct-link items
      if (Math.abs(tb - ta) <= 43_200_000) {
        const imgDiff = (b.imageUrl ? 1 : 0) - (a.imageUrl ? 1 : 0);
        if (imgDiff !== 0) return imgDiff;
        const gDiff = (a.url?.includes('news.google.com') ? 1 : 0) - (b.url?.includes('news.google.com') ? 1 : 0);
        if (gDiff !== 0) return gDiff;
      }
      return tb - ta;
    });
  }

  const picked = [];
  const sourceKeys = Array.from(bySource.keys());
  let round = 0;

  while (picked.length < limit) {
    let addedInRound = false;
    for (const src of sourceKeys) {
      const list = bySource.get(src);
      if (round < list.length) {
        picked.push(list[round]);
        addedInRound = true;
        if (picked.length >= limit) break;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return picked;
}

function formatXPostAsArticle(post) {
  const headline = post.article?.title
    ? `[X Article] @${post.handle}: ${post.article.title}`
    : `@${post.handle}: ${String(post.text || '').replace(/\s+/g, ' ').slice(0, 120)}${(post.text || '').length > 120 ? '…' : ''}`;

  const threadIntro = Array.isArray(post.threadParents) && post.threadParents.length > 0
    ? `[Thread ${post.threadParents.length + 1} bài] ${post.threadParents.map((p) => `@${p.handle}: ${p.text.slice(0, 140)}`).join(' → ')} → `
    : '';
  const body = post.article?.previewText || post.text || post.quote?.text || '';
  const quoteNote = post.quote?.text ? ` [Quote @${post.quote.handle}: ${post.quote.text.slice(0, 160)}]` : '';
  const stats = `♥${post.metrics?.likes || 0} ↻${post.metrics?.retweets || 0}${post.metrics?.views ? ` 👁${post.metrics.views}` : ''}`;

  return {
    title: headline,
    url: post.url,
    source: `X (@${post.handle})`,
    pack: 'x_social',
    publishedAt: post.createdAt || null,
    publishedMs: post.publishedMs || Date.now(),
    snippet: `${stats} · ${threadIntro}${body.replace(/\s+/g, ' ').slice(0, 320)}${quoteNote}`.trim(),
    imageUrl: post.imageUrl || '',
    isXPost: true,
    isPinned: Boolean(post.isPinned),
  };
}

const FEED_RESULT_CACHE = new Map();
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;
const FEED_CACHE_MAX_ENTRIES = 24;

export function clearFeedCache() {
  FEED_RESULT_CACHE.clear();
}

function buildFeedCacheKey({
  topics,
  handles,
  includeHandles,
  customFocus,
  timeframeId,
  customTimeframe,
  scanDepth,
  enabledSourcePacks,
  pinnedXUrls,
}) {
  const normTopics = (Array.isArray(topics) ? topics : [])
    .map((t) => (typeof t === 'string' ? t : `${t?.id || ''}:${t?.label || ''}`))
    .sort()
    .join(',');
  const normPacks = Array.isArray(enabledSourcePacks)
    ? [...enabledSourcePacks].sort().join(',')
    : 'ALL';
  const normHandles = includeHandles && Array.isArray(handles)
    ? [...handles].map((h) => String(h || '').toLowerCase()).sort().join(',')
    : '';
  const normPinned = Array.isArray(pinnedXUrls)
    ? [...pinnedXUrls].filter(Boolean).sort().join(',')
    : '';
  const tfCustom = timeframeId === 'custom' && customTimeframe
    ? JSON.stringify(customTimeframe)
    : '';
  return [
    normTopics,
    normPacks,
    timeframeId,
    tfCustom,
    scanDepth,
    String(customFocus || '').trim().toLowerCase(),
    normHandles,
    normPinned,
  ].join('||');
}

export async function fetchNewsFeeds({
  topics = [],
  handles = [],
  includeHandles = false,
  customFocus = '',
  timeframeId = '24h',
  customTimeframe = null,
  scanDepth = 'deep',
  enabledSourcePacks = null,
  pinnedXUrls = [],
  xBearerToken = '',
  xRssBridgeUrl = '',
  forceRefresh = false,
  signal = null,
  onProgress = null,
} = {}) {
  const cacheKey = buildFeedCacheKey({
    topics,
    handles,
    includeHandles,
    customFocus,
    timeframeId,
    customTimeframe,
    scanDepth,
    enabledSourcePacks,
    pinnedXUrls,
  });

  if (!forceRefresh) {
    const cached = FEED_RESULT_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.storedAt < FEED_CACHE_TTL_MS) {
      const ageSeconds = Math.max(0, Math.round((Date.now() - cached.storedAt) / 1000));
      return {
        ...cached.payload,
        cacheInfo: {
          hit: true,
          ageSeconds,
          ttlSeconds: Math.round(FEED_CACHE_TTL_MS / 1000),
          cachedAt: new Date(cached.storedAt).toISOString(),
        },
      };
    }
  }

  const range = resolveTimeRange(timeframeId, customTimeframe);
  const isDeep = scanDepth !== 'standard';
  const maxPerTopic = isDeep ? 18 : 12;

  const activePackSet = new Set(
    Array.isArray(enabledSourcePacks) && enabledSourcePacks.length > 0
      ? enabledSourcePacks.filter((id) => SOURCE_PACK_IDS.includes(id))
      : SOURCE_PACK_IDS
  );
  if (activePackSet.size === 0) {
    activePackSet.add('vn_global');
  }

  const normalizedTopics = (Array.isArray(topics) && topics.length > 0
    ? topics
    : [TOPIC_FEEDS.ai_general]
  ).map((t) => {
    const id = typeof t === 'string' ? t : t.id;
    const preset = TOPIC_FEEDS[id];
    const customLabel = typeof t === 'object' ? t.label : null;
    const customHint = typeof t === 'object' ? t.queryHint : null;
    if (preset) {
      return { id, label: customLabel || preset.label, ...preset };
    }
    const label = customLabel || id;
    const hintText = String(customHint || label).trim();
    const cleanedSearch = hintText.replace(/[\/|]+/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      id,
      label,
      googleQueries: [cleanedSearch],
      bingQueries: [cleanedSearch.split(' ').slice(0, 5).join(' ')],
      hnQueries: [cleanedSearch.split(' ').slice(0, 2).join(' ')],
      keywords: cleanedSearch.toLowerCase().split(/\s+/).filter((w) => w.length > 2),
    };
  });

  const hasVnTopic = normalizedTopics.some((t) => t.id === 'vietnam_tech');
  const directFeedQueue = [];
  if (activePackSet.has('official_labs')) directFeedQueue.push(...OFFICIAL_LAB_FEEDS);
  if (activePackSet.has('research_papers')) directFeedQueue.push(...RESEARCH_PAPER_FEEDS);
  if (activePackSet.has('dev_oss')) directFeedQueue.push(...DEV_OSS_FEEDS);
  if (activePackSet.has('tech_press')) directFeedQueue.push(...TECH_PRESS_FEEDS);
  if (activePackSet.has('newsletters')) directFeedQueue.push(...NEWSLETTER_FEEDS);
  if (activePackSet.has('vn_global') || hasVnTopic) directFeedQueue.push(...VN_DIRECT_FEEDS);

  const queriesUsed = new Set();
  const embeddedXRefs = [];

  // Phase 1: Parallel direct RSS/Atom + JSON APIs + Bluesky + Google News/HN per topic
  const directPromise = runBatchedFeeds(directFeedQueue, range.cutoffMs, isDeep ? 14 : 9, 8, signal);
  const hfPapersPromise = activePackSet.has('research_papers')
    ? fetchHfDailyPapers(range.cutoffMs, isDeep ? 20 : 12, signal)
    : Promise.resolve([]);
  const githubReposPromise = activePackSet.has('dev_oss')
    ? fetchGithubTrendingAiRepos(range.days, signal)
    : Promise.resolve([]);
  const blueskyPromise = activePackSet.has('x_social')
    ? fetchBlueskyAiFeed(range.cutoffMs, signal)
    : Promise.resolve([]);

  const topicBucketsPromise = Promise.all(
    normalizedTopics.map(async (topic) => {
      const seenUrls = new Set();
      const bucket = [];

      if (activePackSet.has('vn_global') || topic.id === 'vietnam_tech') {
        const bQueries = (isDeep ? topic.bingQueries : topic.bingQueries?.slice(0, 1)) || [];
        const gQueries = isDeep ? topic.googleQueries : topic.googleQueries.slice(0, 1);
        for (const q of [...bQueries, ...gQueries]) queriesUsed.add(q);

        const [bSettled, gSettled] = await Promise.all([
          Promise.allSettled(bQueries.map((q) => fetchBingNewsQuery(q, range, 12, signal))),
          Promise.allSettled(gQueries.map((q) => fetchGoogleNewsQuery(q, range, 10, signal))),
        ]);

        // Add Bing items first so publisher URL + <News:Image> thumbnails take priority
        for (const res of [...bSettled, ...gSettled]) {
          if (res.status !== 'fulfilled') continue;
          embeddedXRefs.push(...res.value.embeddedRefs);
          for (const art of res.value.items) {
            if (!seenUrls.has(art.url)) {
              seenUrls.add(art.url);
              bucket.push(art);
            }
          }
        }
      }

      if (activePackSet.has('dev_oss') && topic.hnQueries?.length) {
        const hQueries = isDeep ? topic.hnQueries.slice(0, 2) : topic.hnQueries.slice(0, 1);
        for (const q of hQueries) queriesUsed.add(`HN:${q}`);
        const hnSettled = await Promise.allSettled(
          hQueries.map((q) => fetchHnQuery(q, range.cutoffMs, 8, signal))
        );
        for (const res of hnSettled) {
          if (res.status !== 'fulfilled') continue;
          for (const art of res.value) {
            if (!seenUrls.has(art.url)) {
              seenUrls.add(art.url);
              bucket.push(art);
            }
          }
        }
      }

      return { topic, seenUrls, bucket };
    })
  );

  // Custom focus Bing + Google News lookup
  const cleanFocus = typeof customFocus === 'string' ? customFocus.trim() : '';
  const focusPromise =
    cleanFocus && activePackSet.has('vn_global')
      ? (async () => {
          queriesUsed.add(cleanFocus);
          const [bf, gf] = await Promise.allSettled([
            fetchBingNewsQuery(cleanFocus, range, 8, signal),
            fetchGoogleNewsQuery(cleanFocus, range, 6, signal),
          ]);
          const seenFocus = new Set();
          const items = [];
          const embeddedRefs = [];
          for (const r of [bf, gf]) {
            if (r.status !== 'fulfilled') continue;
            embeddedRefs.push(...r.value.embeddedRefs);
            for (const art of r.value.items) {
              if (!seenFocus.has(art.url)) {
                seenFocus.add(art.url);
                items.push(art);
              }
            }
          }
          return { items, embeddedRefs };
        })()
      : Promise.resolve({ items: [], embeddedRefs: [] });

  const [directRes, hfPapers, githubRepos, blueskyItems, topicBuckets, focusRes] = await Promise.all([
    directPromise,
    hfPapersPromise,
    githubReposPromise,
    blueskyPromise,
    topicBucketsPromise,
    focusPromise,
  ]);

  embeddedXRefs.push(...directRes.embeddedRefs, ...focusRes.embeddedRefs);

  // Phase 2: Real X (Twitter) Reading & Discovery when x_social pack is enabled or URLs are pinned
  const cleanPinned = Array.isArray(pinnedXUrls) ? pinnedXUrls.filter(Boolean) : [];
  let xResult = { posts: [], diagnostics: { pinnedCount: 0 } };
  if (activePackSet.has('x_social') || cleanPinned.length > 0) {
    xResult = await discoverXPosts({
      handles: includeHandles || activePackSet.has('x_social') ? handles : [],
      pinnedUrls: cleanPinned,
      cutoffMs: range.cutoffMs,
      scanDepth,
      maxPosts: isDeep ? 20 : 12,
      xBearerToken,
      xRssBridgeUrl,
      rssEmbeddedRefs: embeddedXRefs,
      strictCutoff: true,
      signal,
    });
    if (xResult.posts.length > 0) {
      queriesUsed.add(`X Reader (${xResult.posts.length} bài)`);
    }
  }

  // Merge all pool items from direct editorial feeds, papers, GitHub trending, Bluesky
  const poolItems = [
    ...directRes.items,
    ...hfPapers,
    ...githubRepos,
    ...blueskyItems,
  ];
  const consumedPoolUrls = new Set();

  const perTopicResults = topicBuckets.map(({ topic, seenUrls, bucket }) => {
    for (const art of poolItems) {
      if (seenUrls.has(art.url)) continue;
      if (matchesTopicKeywords(art, topic.keywords)) {
        seenUrls.add(art.url);
        consumedPoolUrls.add(art.url);
        bucket.push(art);
      }
    }
    return {
      topicId: topic.id,
      topicLabel: topic.label,
      articles: pickBalancedArticles(deduplicateByTitleSimilarity(bucket), maxPerTopic),
    };
  });

  // Dedicated Research & Official Labs showcase for top high-signal unconsumed items
  const leftoverResearchOrLabs = poolItems.filter(
    (art) =>
      !consumedPoolUrls.has(art.url) &&
      (art.pack === 'official_labs' || art.pack === 'research_papers' || art.pack === 'newsletters' || art.pack === 'dev_oss')
  );
  if (leftoverResearchOrLabs.length > 0) {
    perTopicResults.push({
      topicId: 'direct_labs_research',
      topicLabel: 'Phòng lab AI, Paper & Mã nguồn mở',
      articles: pickBalancedArticles(deduplicateByTitleSimilarity(leftoverResearchOrLabs), isDeep ? 16 : 10),
    });
  }

  // Dedicated X & Bluesky direct stream section so LLM highlights X posts explicitly
  const unconsumedBluesky = blueskyItems.filter((b) => !consumedPoolUrls.has(b.url));
  const xAsArticles = xResult.posts.map(formatXPostAsArticle);
  if (xAsArticles.length > 0 || unconsumedBluesky.length > 0) {
    const socialCombined = [...xAsArticles, ...unconsumedBluesky.slice(0, 6)];
    perTopicResults.push({
      topicId: 'x_social_stream',
      topicLabel: 'Luồng X (Twitter) & Thảo luận trực tiếp',
      articles: socialCombined.slice(0, isDeep ? 20 : 12),
    });
  }

  // Dedicated Focus section if customFocus returned articles
  if (cleanFocus && focusRes.items.length > 0) {
    perTopicResults.push({
      topicId: 'custom_focus',
      topicLabel: `Trọng tâm: ${cleanFocus}`,
      articles: pickBalancedArticles(deduplicateByTitleSimilarity(focusRes.items), 12),
    });
  }

  // Fetch full readable article body + verified og:image in ONE parallel pass per URL
  const { fullReadCount, fullReadAttempted } = await enrichPerTopicArticlesWithFullContent(perTopicResults, {
    maxFetch: isDeep ? 120 : 65,
    concurrency: 14,
    timeoutMs: 4500,
    maxChars: isDeep ? 1800 : 1100,
    maxTotalMs: isDeep ? 20_000 : 12_000,
    signal,
    onProgress,
  });

  // Build deduplicated allSources + per-pack counts
  const allSources = [];
  const seenSourceUrls = new Set();
  const sourceStats = Object.fromEntries(SOURCE_PACK_IDS.map((id) => [id, 0]));
  let totalArticles = 0;

  for (const section of perTopicResults) {
    totalArticles += section.articles.length;
    for (const art of section.articles) {
      if (seenSourceUrls.has(art.url)) continue;
      seenSourceUrls.add(art.url);
      if (art.pack && Object.hasOwn(sourceStats, art.pack)) {
        sourceStats[art.pack] += 1;
      }
      const srcEntry = {
        title: art.isXPost ? art.title : `${art.title} (${art.source})`,
        uri: art.url,
        pack: art.pack || 'vn_global',
      };
      if (art.imageUrl) {
        srcEntry.imageUrl = art.imageUrl;
      }
      allSources.push(srcEntry);
    }
  }

  // Record source pack names in queriesUsed transparency pill list
  for (const feed of directFeedQueue) {
    if (poolItems.some((item) => item.source === feed.name)) {
      queriesUsed.add(feed.name);
    }
  }
  if (hfPapers.length > 0) queriesUsed.add('HF Daily Papers');
  if (githubRepos.length > 0) queriesUsed.add('GitHub Trending AI');
  if (blueskyItems.length > 0) queriesUsed.add('Bluesky AI');

  const storedAt = Date.now();
  const payload = {
    fetchedAt: new Date(storedAt).toISOString(),
    timeframeId,
    timeframeDays: range.days,
    timeframeLabel: range.label,
    totalArticles,
    fullReadCount,
    fullReadAttempted,
    sourceStats,
    xPosts: xResult.posts,
    xDiagnostics: xResult.diagnostics,
    byTopic: perTopicResults,
    allSources,
    queriesUsed: Array.from(queriesUsed),
  };

  if (totalArticles > 0) {
    FEED_RESULT_CACHE.delete(cacheKey);
    FEED_RESULT_CACHE.set(cacheKey, { storedAt, payload });
    while (FEED_RESULT_CACHE.size > FEED_CACHE_MAX_ENTRIES) {
      const oldestKey = FEED_RESULT_CACHE.keys().next().value;
      if (oldestKey === undefined) break;
      FEED_RESULT_CACHE.delete(oldestKey);
    }
  }

  return {
    ...payload,
    cacheInfo: {
      hit: false,
      ageSeconds: 0,
      ttlSeconds: Math.round(FEED_CACHE_TTL_MS / 1000),
      cachedAt: payload.fetchedAt,
    },
  };
}
