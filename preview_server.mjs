import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fetchNewsFeeds, resolveTimeRange, enrichSourcesWithImages } from './lib/feeds.mjs';
import { callFostaChat, fetchFostaModels, fetchFostaUsage } from './lib/fosta.mjs';
import { discoverXPosts, readMultipleXPosts, sanitizeSecretError } from './lib/x_reader.mjs';
import { readArticleFromUrl } from './lib/article_reader.mjs';
import {
  exportBackupPayload,
  getStorePath,
  importBackupPayload,
  loadLocalStore,
  mergeIntoLocalStore,
  searchLocalStore,
} from './lib/local_store.mjs';
import { buildNewspaperHtml } from './js/newspaper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const BASE_PORT = Number(process.env.PORT) || 3077;
const SERVER_STARTED_AT = Date.now();

function getAppVersion() {
  const staticTargets = [
    'index.html',
    'styles.css',
    'manifest.webmanifest',
    'sw.js',
    'preview_server.mjs',
    'lib/feeds.mjs',
    'lib/fosta.mjs',
    'lib/x_reader.mjs',
    'lib/article_reader.mjs',
    'lib/local_store.mjs',
  ];

  let jsFiles = [];
  try {
    jsFiles = fs
      .readdirSync(path.join(__dirname, 'js'))
      .filter((f) => f.endsWith('.js'))
      .sort()
      .map((f) => path.join('js', f));
  } catch {
    // ignore missing dir
  }

  const mtimes = [...staticTargets, ...jsFiles].map((relPath) => {
    try {
      return Math.trunc(fs.statSync(path.join(__dirname, relPath)).mtimeMs);
    } catch {
      return 0;
    }
  });

  return `${SERVER_STARTED_AT}:${mtimes.join(',')}`;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

const TIMEFRAME_LABELS = {
  '24h': { label: '24 giờ qua', days: 1 },
  '3d': { label: '3 ngày qua', days: 3 },
  '7d': { label: '7 ngày qua', days: 7 },
  '14d': { label: '14 ngày qua', days: 14 },
  '30d': { label: '30 ngày qua', days: 30 },
};

function resolveAgyExecutable() {
  const candidates = [
    process.env.AGY_BIN,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe')
      : null,
    process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, 'AppData', 'Local', 'agy', 'bin', 'agy.exe')
      : null,
    process.env.HOME
      ? path.join(process.env.HOME, '.local', 'bin', 'agy')
      : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // continue
    }
  }

  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['agy'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const first = out.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    // not found on PATH
  }
  return null;
}

const AGY_EXECUTABLE = resolveAgyExecutable();

function findChromiumExecutable() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    localAppData ? path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

const CHROMIUM_EXECUTABLE = findChromiumExecutable();

function getFreeTcpPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, HOST, () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function renderHtmlToPdfBuffer(html, { footerDate = '' } = {}) {
  if (!CHROMIUM_EXECUTABLE) {
    throw new Error('Không tìm thấy Chrome hoặc Edge trên máy để xuất PDF.');
  }

  const debugPort = await getFreeTcpPort();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ainews-pdf-'));
  const proc = spawn(
    CHROMIUM_EXECUTABLE,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${tmpDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true }
  );

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ws = null;

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://${HOST}:${debugPort}/json/list`, {
          signal: AbortSignal.timeout(500),
        });
        if (r.ok) {
          const list = await r.json();
          if (Array.isArray(list) && list.length > 0) {
            targets = list;
            break;
          }
        }
      } catch {
        // retry while chromium starts
      }
      await sleep(100);
    }

    const pageTarget = targets?.find((t) => t.type === 'page') || targets?.[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Không thể kết nối bộ xuất PDF của trình duyệt.');
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 0;
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        const onMsg = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id === id) {
            ws.removeEventListener('message', onMsg);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        };
        ws.addEventListener('message', onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    const frameTree = await send('Page.getFrameTree');
    const frameId = frameTree.frameTree.frame.id;
    await send('Page.setDocumentContent', { frameId, html });

    // Wait for web fonts (including Vietnamese unicode-range subsets) & images (bounded to 4.5s)
    await send('Runtime.evaluate', {
      awaitPromise: true,
      expression: `(async () => {
        const waitFonts = (async () => {
          const styleLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
          await Promise.all(styleLinks.map((lnk) => {
            if (lnk.sheet) return Promise.resolve();
            return new Promise((res) => {
              const done = () => res();
              lnk.addEventListener('load', done, { once: true });
              lnk.addEventListener('error', done, { once: true });
            });
          }));
          if (!document.fonts) return;
          await document.fonts.ready.catch(() => {});
          const sample = 'Bản tin mẫu: Hạ tầng nguồn đối chiếu AI & Công nghệ';
          await Promise.all([
            document.fonts.load('700 24px "Noto Serif"', sample).catch(() => {}),
            document.fonts.load('600 16px "Noto Serif"', sample).catch(() => {}),
            document.fonts.load('400 13px "Be Vietnam Pro"', sample).catch(() => {}),
            document.fonts.load('600 13px "Be Vietnam Pro"', sample).catch(() => {}),
            document.fonts.load('700 13px "Be Vietnam Pro"', sample).catch(() => {}),
          ]);
          const loads = [];
          for (const f of document.fonts) {
            if (f.status !== 'loaded') loads.push(f.load().catch(() => {}));
          }
          if (loads.length) await Promise.all(loads);
          await document.fonts.ready.catch(() => {});
        })();
        const imgs = Array.from(document.querySelectorAll('img'));
        const waitImgs = Promise.all(imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((res) => {
            const done = () => res();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          });
        }));
        await Promise.race([
          Promise.all([waitFonts, waitImgs]),
          new Promise((res) => setTimeout(res, 5500))
        ]);
        for (const img of imgs) {
          if (img.classList.contains('np-logo')) continue;
          const bad = !img.complete || img.naturalWidth < 64 || img.naturalHeight < 48;
          if (bad) {
            const wrap = img.closest('.np-story-media, .np-figure, .np-inline-figure, .np-lead-item');
            if (wrap) {
              wrap.style.display = 'none';
              if (wrap.classList.contains('np-story-media')) {
                wrap.closest('.np-story')?.classList.remove('np-story--with-media');
              }
            } else {
              img.style.display = 'none';
            }
          }
        }
        const gallery = document.querySelector('.np-lead-gallery');
        if (gallery) {
          const visibleItems = Array.from(gallery.querySelectorAll('.np-lead-item')).filter((el) => el.style.display !== 'none');
          if (visibleItems.length === 0) gallery.style.display = 'none';
          else if (visibleItems.length === 1) gallery.classList.add('np-lead-gallery--single');
        }
        await new Promise((res) => setTimeout(res, 80));
      })()`,
    });

    const safeFooterDate = String(footerDate || '').replace(/[<>&"]/g, '');
    const footerTemplate = `
      <div style="width:100%;padding:5pt 0 0;margin:0 15mm;font-family:'Be Vietnam Pro',Segoe UI,sans-serif;font-size:7.2pt;color:#5c6a64;display:flex;align-items:center;justify-content:space-between;border-top:0.6pt solid #d8e0dc;">
        <span style="display:inline-flex;align-items:center;gap:4pt;"><span style="display:inline-block;width:4.5pt;height:4.5pt;border-radius:999px;background:#047857;"></span><strong style="color:#0b1511;letter-spacing:0.04em;">AI NEWS</strong> · Bản tin AI &amp; Công nghệ</span>
        <span style="font-variant-numeric:tabular-nums;">${safeFooterDate}</span>
        <span style="font-variant-numeric:tabular-nums;">Trang <span class="pageNumber"></span> / <span class="totalPages"></span></span>
      </div>`;

    const pdfRes = await send('Page.printToPDF', {
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate,
    });

    return Buffer.from(pdfRes.data, 'base64');
  } finally {
    if (ws) {
      try { ws.close(); } catch {}
    }
    try { proc.kill(); } catch {}
    await sleep(160);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

function sendJson(res, status, payload) {
  const json = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(json);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function formatFeedsForAgy(feedData, opts = {}) {
  const isDeep = typeof opts === 'object' ? opts.isDeep !== false : true;
  const maxChars = typeof opts === 'number' ? opts : opts.maxChars || (isDeep ? 115_000 : 55_000);
  if (!feedData || !Array.isArray(feedData.byTopic) || feedData.byTopic.length === 0) {
    return '(Không thu thập được bài viết sẵn từ RSS/HN; hãy dùng search_web để tìm trực tiếp.)';
  }

  const dtFmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
  });

  const totalCount = feedData.byTopic.reduce((sum, s) => sum + (s.articles?.length || 0), 0);
  const dynamicPerArticle = Math.max(
    420,
    Math.min(
      isDeep ? 1400 : 850,
      Math.floor((maxChars - totalCount * 180) / Math.max(1, totalCount))
    )
  );
  const perArticleChars =
    typeof opts === 'object' && Number.isFinite(opts.perArticleChars)
      ? opts.perArticleChars
      : dynamicPerArticle;

  const sections = feedData.byTopic.map((sec) => ({
    label: sec.topicLabel,
    lines: (sec.articles || []).map((a) => {
      let dt = '';
      if (a.publishedAt) {
        const parsedDate = new Date(a.publishedAt);
        if (!Number.isNaN(parsedDate.getTime())) {
          dt = dtFmt.format(parsedDate);
        }
      }
      const cleanTitle = String(a.title || '').replace(/\s+/g, ' ').trim();
      const cleanSrc = String(a.source || '').replace(/\s+/g, ' ').trim();
      const imgPart = a.imageUrl ? ` | Ảnh: ${a.imageUrl}` : '';
      const rawBody = String(a.fullText || a.feedContent || a.snippet || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, perArticleChars);
      const bodyLine = rawBody ? `\n  Nội dung bài báo: ${rawBody}` : '';
      return `- [${dt}] ${cleanTitle} (${cleanSrc}) | URL: ${a.url}${imgPart}${bodyLine}`;
    }),
  }));

  // Phase 1: Reserve up to 10 articles per section so no topic or micro-update gets clipped
  const picked = sections.map(() => []);
  let usedChars = 0;

  for (let i = 0; i < sections.length; i++) {
    const headerCost = `### ${sections[i].label}\n`.length + 2;
    if (usedChars + headerCost > maxChars) break;
    usedChars += headerCost;

    for (let j = 0; j < Math.min(10, sections[i].lines.length); j++) {
      const line = sections[i].lines[j];
      if (usedChars + line.length + 1 > maxChars) break;
      picked[i].push(line);
      usedChars += line.length + 1;
    }
  }

  // Phase 2: Fill ALL remaining articles round-robin across sections until maxChars
  const maxLines = Math.max(0, ...sections.map((s) => s.lines.length));
  outerLoop: for (let j = 10; j < maxLines; j++) {
    for (let i = 0; i < sections.length; i++) {
      if (j >= sections[i].lines.length) continue;
      const line = sections[i].lines[j];
      if (usedChars + line.length + 1 > maxChars) break outerLoop;
      picked[i].push(line);
      usedChars += line.length + 1;
    }
  }

  return sections
    .map((sec, idx) =>
      picked[idx].length > 0
        ? `### ${sec.label} (${picked[idx].length} bài)\n${picked[idx].join('\n')}`
        : `### ${sec.label}\n(Chưa có bài mới trong RSS/HN)`
    )
    .join('\n\n');
}

function buildAgyPrompt({ topics, handles, includeHandles, customFocus, timeframeId, customTimeframe, scanDepth, feedData }) {
  const range = resolveTimeRange(timeframeId, customTimeframe);
  const isDeep = scanDepth !== 'standard';
  const startMs = Number.isFinite(range.startMs)
    ? range.startMs
    : Number.isFinite(range.cutoffMs)
      ? range.cutoffMs
      : Date.now() - 86_400_000;
  const endMs = Number.isFinite(range.endMs) ? range.endMs : Date.now();
  const start = new Date(startMs);
  const end = new Date(endMs);
  const fmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const topicLines = topics
    .map((t, i) => `${i + 1}. **${t.label}** — ${t.queryHint || t.description || t.label}`)
    .join('\n');

  const handleText =
    includeHandles && handles.length > 0
      ? `\nTài khoản X & creator ưu tiên: ${handles.slice(0, 22).join(', ')}.`
      : '';
  const focusText = customFocus?.trim()
    ? `\nTừ khóa trọng tâm bổ sung: "${customFocus.trim()}".`
    : '';

  const preFetchedBlock = formatFeedsForAgy(feedData, {
    maxChars: isDeep ? 115_000 : 55_000,
    isDeep,
  });

  return [
    `Nhiệm vụ: Đọc toàn bộ nội dung bài báo đã thu thập sẵn và tổng hợp bản tin AI & tiến bộ công nghệ chuẩn xác, đa dạng nhất bằng tiếng Việt trong **${range.label}** (từ ${fmt.format(start)} đến ${fmt.format(end)}, giờ Việt Nam UTC+7).`,
    'Nguyên tắc kỹ thuật BẮT BUỘC:',
    '1. ĐỌC KỸ TOÀN BỘ `Nội dung bài báo:` đã được hệ thống tải trực tiếp từ từng bài gốc ở bên dưới. Hãy rút trích số liệu chính xác, benchmark, phiên bản phát hành, giá/hạn mức, tính năng kỹ thuật và tác động thực tế từ thân bài — TUYỆT ĐỐI không tóm tắt hời hợt chỉ dựa vào tiêu đề.',
    '2. KHÔNG GIỚI HẠN CỨNG SỐ TIN MỖI PHẦN (tuyệt đối KHÔNG tự cắt còn 3–4 tin/mục): Với mỗi mục `## Tên chủ đề`, hãy trình bày ĐẦY ĐỦ tất cả các sự kiện/cập nhật khác biệt có giá trị trong dữ liệu (nếu mục có 8–15 tin độc lập thì liệt kê đủ; chỉ gộp các bài trùng lặp cùng 1 sự kiện thành 1 mục tổng hợp giàu dữ kiện kèm dẫn nhiều nguồn).',
    '3. Đảm bảo tính ĐA DẠNG tối đa: cân bằng giữa phòng lab AI chính thức, paper nghiên cứu (arXiv / HF Daily Papers), GitHub/open-source, thảo luận kỹ sư trên X/Bluesky, báo công nghệ quốc tế và báo công nghệ Việt Nam; không để 1 nguồn lặp lại áp đảo.',
    '4. Bổ sung tra cứu & đọc bài khi cần: với các tin quan trọng mới chỉ có tiêu đề/tóm tắt ngắn (ví dụ trang chặn tải hoặc link Google News) hoặc chủ đề còn ít bài trong danh sách, bạn được phép gọi song song `search_web` và/hoặc `read_url_content` (tối đa 1–2 lượt nhanh) để đọc trực tiếp và kiểm chứng số liệu. KHÔNG chạy lệnh shell, KHÔNG đọc/ghi file cục bộ.',
    '',
    'Các chủ đề người dùng đã chọn:',
    topicLines,
    handleText,
    focusText,
    '',
    `DỮ LIỆU ĐÃ QUÉT & ĐỌC TOÀN VĂN (${feedData?.totalArticles || 0} bài, đọc toàn văn ${feedData?.fullReadCount || 0} bài):`,
    preFetchedBlock,
    '',
    'Yêu cầu trình bày:',
    '- Trả lời hoàn toàn bằng tiếng Việt tự nhiên, giữ nguyên tên riêng/thuật ngữ kỹ thuật tiếng Anh, chỉ đưa tin thật trong đúng khoảng thời gian trên và ghi rõ ngày (DD/MM).',
    isDeep
      ? '- KHÔNG bỏ qua chi tiết nhỏ hay tin ngách giá trị! Bao gồm đầy đủ release GitHub CLI (`codex`, `claude-code`, `gemini-cli`), reset quota, rate-limit, billing, feature leak TestingCatalog, giá/ToS, chip/phần cứng, robotics, khoa học, tin công nghệ Việt Nam. Trình bày dưới từng mục `## Tên chủ đề` dạng `* **Tiêu đề ngắn:** Chi tiết đầy đủ từ thân bài + Tại sao quan trọng + [Tên nguồn](URL)`. Cuối bản tin thêm `## Chi tiết nhỏ, Bản vá CLI & Leak đáng chú ý` và `## Đột phá công nghệ & Xu hướng mới nổi`.'
      : '- Chế độ Nhanh và gọn: KHÔNG cắt bớt giới hạn 4 tin/mục — vẫn liệt kê đầy đủ mọi tin độc lập đáng chú ý của từng mục `## Tên chủ đề`, nhưng viết mỗi tin cô đọng 1–2 câu sắc nét kèm số liệu chính từ bài gốc: `* **Tiêu đề ngắn:** Tóm tắt súc tích + [Tên nguồn](URL)`. Cuối bản tin thêm `## Điểm đáng chú ý nhanh`.',
    '- Hình ảnh minh họa RIÊNG cho từng thông tin cập nhật (QUAN TRỌNG): Với MỖI gạch đầu dòng tin tức, nếu bài nguồn tương ứng trong dữ liệu có trường `Ảnh: https://...`, hãy chèn ảnh minh họa riêng ngay dòng kế tiếp dưới gạch đầu dòng đó bằng cú pháp `![Mô tả ngắn tiếng Việt đúng nội dung tin này](URL_ẢNH)`. TUYỆT ĐỐI chỉ dùng nguyên văn URL `Ảnh:` của chính bài nguồn được trích dẫn trong tin đó, KHÔNG dùng lặp 1 URL ảnh cho 2 tin khác nhau, KHÔNG lấy ảnh khác gắn chéo và KHÔNG tự đoán URL ảnh. Luôn giữ đúng link gốc `[Tên nguồn](URL)` ở cuối mỗi tin.',
    '- Không bịa tin; nếu chủ đề nào thật sự không có cập nhật mới trong khoảng thời gian này thì ghi chú ngắn gọn.',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildAgyAskPrompt({
  question,
  storyText,
  storyTitle = '',
  sectionTitle = '',
  storyUrls = [],
  briefingTitle = '',
  timeframeLabel = '',
  history = [],
  fullArticle = null,
}) {
  const safeUrls = Array.isArray(storyUrls) ? storyUrls.slice(0, 5) : [];
  const priorTurns = Array.isArray(history) ? history.slice(-4) : [];

  const contextLines = [
    briefingTitle ? `- Bản tin: ${briefingTitle}` : '',
    timeframeLabel ? `- Khung thời gian bản tin: ${timeframeLabel}` : '',
    sectionTitle ? `- Chuyên mục: ${sectionTitle}` : '',
    storyTitle ? `- Tiêu đề tin: ${storyTitle}` : '',
    `- Nội dung tin gốc: ${storyText}`,
    safeUrls.length > 0 ? `- Nguồn tham chiếu: ${safeUrls.join(' | ')}` : '',
  ].filter(Boolean);

  const articleBlock =
    fullArticle && fullArticle.ok && fullArticle.text
      ? [
          '',
          `NỘI DUNG BÀI BÁO GỐC ĐÃ TRÍCH XUẤT (${fullArticle.siteName || fullArticle.finalUrl}):`,
          fullArticle.title ? `Tiêu đề gốc: ${fullArticle.title}` : '',
          fullArticle.text.slice(0, 8500),
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const historyBlock =
    priorTurns.length > 0
      ? [
          '',
          'Lịch sử hỏi đáp trước đó cho cùng mẩu tin này:',
          ...priorTurns.map(
            (t, idx) =>
              `Hỏi ${idx + 1}: ${t.question}\nĐáp ${idx + 1}: ${t.answer}`
          ),
        ].join('\n')
      : '';

  return [
    'Bạn là trợ lý phân tích tin tức công nghệ trong ứng dụng AI News.',
    'Người dùng đang đọc một mẩu tin cụ thể và muốn hỏi sâu hơn để hiểu rõ hơn.',
    '',
    'NGỮ CẢNH MẨU TIN:',
    ...contextLines,
    articleBlock,
    historyBlock,
    '',
    `CÂU HỎI CỦA NGƯỜI DÙNG: "${question}"`,
    '',
    'Quy tắc bắt buộc:',
    '1. Trả lời bằng tiếng Việt tự nhiên, súc tích, rõ ràng, giữ nguyên thuật ngữ kỹ thuật tiếng Anh.',
    '2. Trình bày gọn gàng (đoạn văn ngắn hoặc gạch đầu dòng Markdown), tập trung trả lời đúng câu hỏi, đi thẳng vào trọng tâm.',
    fullArticle?.ok
      ? '3. Ưu tiên khai thác số liệu, bối cảnh và nhận định chính xác từ NỘI DUNG BÀI BÁO GỐC ĐÃ TRÍCH XUẤT bên trên; KHÔNG chạy lệnh shell, KHÔNG đọc/ghi tệp trên máy.'
      : '3. Chỉ dùng thông tin có trong mẩu tin hoặc dữ liệu đã kiểm chứng. Nếu cần thêm số liệu/chi tiết kỹ thuật/bối cảnh mới ngoài đoạn trích, bạn được phép gọi tối đa 1 lượt `search_web` ngắn gọn; KHÔNG chạy lệnh shell, KHÔNG đọc/ghi tệp trên máy.',
    '4. Tuyệt đối không bịa số liệu, ngày tháng hoặc URL. Nếu trích dẫn link ngoài đã xác minh, dùng cú pháp `[Tên nguồn](URL)`.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

function writeSseEvent(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // ignore write after close
  }
}

function initSseResponse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
}

function sanitizeHttpUrlList(rawList, max = 5) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((u) => {
      if (typeof u !== 'string') return false;
      try {
        const p = new URL(u.trim());
        return p.protocol === 'http:' || p.protocol === 'https:';
      } catch {
        return false;
      }
    })
    .slice(0, max);
}

function sanitizeAskHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  return rawHistory
    .filter((t) => t && typeof t.question === 'string' && typeof t.answer === 'string')
    .slice(-4)
    .map((t) => ({
      question: t.question.trim().slice(0, 600),
      answer: t.answer.trim().slice(0, 1200),
    }));
}

async function callGeminiTextFallback({ apiKey, model, prompt, signal }) {
  const cleanKey = String(apiKey || '').trim();
  const cleanModel = String(model || 'gemini-3.8-flash').trim() || 'gemini-3.8-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: 2048 },
    }),
    signal: signal || AbortSignal.timeout(45_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(sanitizeSecretError(data?.error?.message || `Gemini API HTTP ${res.status}`, cleanKey));
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('\n').trim();
  if (!text) {
    throw new Error('Gemini API trả về nội dung trống.');
  }
  return { markdown: text, model: cleanModel };
}

function extractMarkdownSources(markdown) {
  const sources = [];
  const seen = new Set();
  const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let match;
  while ((match = linkRe.exec(markdown)) !== null) {
    const title = match[1].trim();
    const uri = match[2].trim();
    if (seen.has(uri)) continue;
    try {
      const parsed = new URL(uri);
      seen.add(parsed.href);
      sources.push({
        title: title || parsed.hostname,
        uri: parsed.href,
      });
    } catch {
      // skip invalid url
    }
  }
  return sources;
}

const DEFAULT_ANTIGRAVITY_MODEL = 'gemini-helium-medium';

function runAgyCli(
  prompt,
  res,
  { printTimeout = '210s', modelName = DEFAULT_ANTIGRAVITY_MODEL, onDelta = null, onSearchQuery = null } = {}
) {
  return new Promise((resolve, reject) => {
    if (!AGY_EXECUTABLE) {
      reject(
        new Error(
          'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity (Gemini Helium Medium).'
        )
      );
      return;
    }

    const args = [
      '--model',
      modelName,
      '--input-format',
      'text',
      '--output-format',
      'stream-json',
      '--dangerously-skip-permissions',
      '--disable-slash-commands',
      '--print-timeout',
      printTimeout,
    ];

    const child = spawn(AGY_EXECUTABLE, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt, 'utf8');

    let buffer = '';
    let stderr = '';
    let settled = false;
    let finalResponse = '';
    let deltaResponse = '';
    const searchQueries = new Set();

    const processLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const ev = JSON.parse(trimmed);
        if (ev.event === 'step_update' && ev.step_update) {
          const su = ev.step_update;
          if (su.tool_name === 'search_web' && su.tool_info?.parameters?.query) {
            const qStr = String(su.tool_info.parameters.query);
            if (!searchQueries.has(qStr)) {
              searchQueries.add(qStr);
              if (typeof onSearchQuery === 'function') onSearchQuery(qStr);
            }
          } else if (su.tool_name === 'read_url_content' && su.tool_info?.parameters?.Url) {
            try {
              const host = new URL(String(su.tool_info.parameters.Url)).hostname.replace(/^www\./, '');
              const label = `Đọc bài: ${host}`;
              if (!searchQueries.has(label)) {
                searchQueries.add(label);
                if (typeof onSearchQuery === 'function') onSearchQuery(label);
              }
            } catch {
              // ignore malformed url
            }
          }
          if (su.step_type === 'agent_response' && typeof su.text_delta === 'string') {
            deltaResponse += su.text_delta;
            if (su.text_delta && typeof onDelta === 'function') onDelta(su.text_delta);
          }
        } else if (ev.event === 'result' && ev.result) {
          if (typeof ev.result.response === 'string') {
            finalResponse = ev.result.response;
          }
        }
      } catch {
        // Ignore non-JSON lines if any
      }
    };

    const cleanupOnClose = () => {
      if (!settled) {
        settled = true;
        try {
          child.kill();
        } catch {
          // ignore
        }
      }
    };
    res.on('close', cleanupOnClose);

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        processLine(line);
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      res.off('close', cleanupOnClose);
      if (settled) return;
      settled = true;
      reject(new Error(`Không thể chạy Antigravity CLI: ${err.message}`));
    });

    child.on('close', (code) => {
      res.off('close', cleanupOnClose);
      if (settled) return;
      settled = true;

      if (buffer.trim()) {
        processLine(buffer);
      }

      const markdown = (finalResponse || deltaResponse).trim();
      if (code !== 0) {
        if (markdown.length >= 300) {
          resolve({
            markdown: `${markdown}\n\n> *Lưu ý: Quá trình tổng hợp chạm ngưỡng thời gian, đây là phần nội dung đã hoàn thành.*`,
            searchQueries: Array.from(searchQueries),
            model: `antigravity-pro (${modelName})`,
          });
          return;
        }
        const errDetail = stderr.trim();
        reject(
          new Error(
            errDetail
              ? `Antigravity CLI trả về lỗi (mã ${code}): ${errDetail.slice(0, 260)}`
              : `Antigravity CLI không trả về nội dung (mã thoát ${code}). Hãy kiểm tra đã đăng nhập Antigravity Pro chưa.`
          )
        );
        return;
      }

      if (!markdown) {
        reject(
          new Error(
            'Antigravity CLI không trả về nội dung. Hãy kiểm tra đã đăng nhập Antigravity Pro chưa.'
          )
        );
        return;
      }

      resolve({
        markdown,
        searchQueries: Array.from(searchQueries),
        model: `antigravity-pro (${modelName})`,
      });
    });
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}`);

    if (req.method === 'GET' && reqUrl.pathname === '/api/capabilities') {
      sendJson(res, 200, {
        ok: true,
        hasFeedsBackend: true,
        hasAgyCli: Boolean(AGY_EXECUTABLE),
        hasAgyAsk: Boolean(AGY_EXECUTABLE),
        defaultModel: DEFAULT_ANTIGRAVITY_MODEL,
        hasStreaming: true,
        hasArticleReader: true,
        hasLocalStore: true,
        hasFeedCache: true,
        hasPdfExport: Boolean(CHROMIUM_EXECUTABLE),
        hasFostaProxy: true,
        hasXReader: true,
      });
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/store') {
      try {
        const data = loadLocalStore();
        sendJson(res, 200, { ok: true, storePath: getStorePath(), ...data });
      } catch (err) {
        sendJson(res, 500, { error: err?.message || 'Lỗi đọc kho dữ liệu cục bộ.' });
      }
      return;
    }

    if (req.method === 'PUT' && reqUrl.pathname === '/api/store') {
      try {
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const saved = mergeIntoLocalStore(body || {});
        sendJson(res, 200, { ok: true, storePath: getStorePath(), ...saved });
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Lỗi lưu kho dữ liệu cục bộ.' });
      }
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/store/search') {
      try {
        const q = reqUrl.searchParams.get('q') || '';
        const results = searchLocalStore(q, 30);
        sendJson(res, 200, { ok: true, ...results });
      } catch (err) {
        sendJson(res, 500, { error: err?.message || 'Lỗi tìm kiếm kho dữ liệu.' });
      }
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/store/export') {
      try {
        const payload = exportBackupPayload();
        const isoDate = new Date().toISOString().slice(0, 10);
        const json = JSON.stringify(payload, null, 2);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="AI-News-Backup-${isoDate}.json"`,
          'Cache-Control': 'no-store',
        });
        res.end(json);
      } catch (err) {
        sendJson(res, 500, { error: err?.message || 'Lỗi xuất tệp sao lưu.' });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/store/import') {
      try {
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const merged = importBackupPayload(body);
        sendJson(res, 200, { ok: true, storePath: getStorePath(), ...merged });
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Tệp sao lưu JSON không hợp lệ.' });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/read-article') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const url = typeof body?.url === 'string' ? body.url.trim() : '';
        if (!url) {
          sendJson(res, 400, { ok: false, error: 'Thiếu đường dẫn bài viết.' });
          return;
        }
        const result = await readArticleFromUrl(url);
        sendJson(res, result.ok ? 200 : result.status || 502, result);
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'Lỗi đọc bài báo gốc.' });
      }
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/version') {
      sendJson(res, 200, {
        ok: true,
        version: getAppVersion(),
        serverStartedAt: SERVER_STARTED_AT,
      });
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/feeds') {
      let xBearerToken = '';
      try {
        const body = await readJsonBody(req);
        xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
        const result = await fetchNewsFeeds({
          topics: Array.isArray(body?.topics) ? body.topics : [],
          handles: Array.isArray(body?.handles) ? body.handles : [],
          includeHandles: Boolean(body?.includeHandles),
          customFocus: typeof body?.customFocus === 'string' ? body.customFocus : '',
          timeframeId: typeof body?.timeframeId === 'string' ? body.timeframeId : '24h',
          customTimeframe: body?.customTimeframe || null,
          scanDepth: body?.scanDepth === 'standard' ? 'standard' : 'deep',
          enabledSourcePacks: Array.isArray(body?.enabledSourcePacks) ? body.enabledSourcePacks : null,
          pinnedXUrls: Array.isArray(body?.pinnedXUrls) ? body.pinnedXUrls : [],
          xBearerToken,
          xRssBridgeUrl: typeof body?.xRssBridgeUrl === 'string' ? body.xRssBridgeUrl.trim() : '',
          forceRefresh: Boolean(body?.forceRefresh),
        });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err?.status || 500, {
          error: sanitizeSecretError(err?.message || 'Lỗi tải nguồn tin RSS/HN', xBearerToken),
        });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/x-read') {
      let xBearerToken = '';
      try {
        const body = await readJsonBody(req, 256 * 1024);
        xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
        const urls = Array.isArray(body?.urls) ? body.urls : [];
        const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
        const inputs = [...urls, ...(rawText ? [rawText] : [])].slice(0, 20);
        if (inputs.length === 0) {
          sendJson(res, 400, { error: 'Vui lòng dán ít nhất 1 đường dẫn bài viết X (x.com/…/status/…).' });
          return;
        }
        const result = await readMultipleXPosts(inputs, {
          includeThread: body?.includeThread !== false,
          xBearerToken,
        });
        sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        sendJson(res, err?.status || 500, {
          error: sanitizeSecretError(err?.message || 'Lỗi đọc bài viết X.', xBearerToken),
        });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/x-feed') {
      let xBearerToken = '';
      try {
        const body = await readJsonBody(req, 256 * 1024);
        xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
        const handles = Array.isArray(body?.handles) ? body.handles : [];
        const pinnedUrls = Array.isArray(body?.pinnedXUrls) ? body.pinnedXUrls : [];
        const timeframeId = typeof body?.timeframeId === 'string' ? body.timeframeId : '7d';
        const customTimeframe = body?.customTimeframe || null;
        const scanDepth = body?.scanDepth === 'standard' ? 'standard' : 'deep';
        const maxPosts = Math.min(24, Math.max(4, Number(body?.maxPosts) || 14));
        const xRssBridgeUrl = typeof body?.xRssBridgeUrl === 'string' ? body.xRssBridgeUrl.trim() : '';

        const range = resolveTimeRange(timeframeId, customTimeframe);
        const result = await discoverXPosts({
          handles,
          pinnedUrls,
          cutoffMs: range.cutoffMs,
          scanDepth,
          maxPosts,
          xBearerToken,
          xRssBridgeUrl,
          strictCutoff: false,
        });
        sendJson(res, 200, {
          ok: true,
          timeframeId,
          timeframeLabel: range.label,
          posts: result.posts,
          diagnostics: result.diagnostics,
        });
      } catch (err) {
        sendJson(res, err?.status || 500, {
          error: sanitizeSecretError(err?.message || 'Lỗi quét luồng bài X.', xBearerToken),
        });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/export-pdf') {
      try {
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const briefing = body?.briefing;
        if (!briefing || typeof briefing !== 'object' || !briefing.markdown) {
          sendJson(res, 400, { error: 'Thiếu nội dung bản tin để xuất PDF.' });
          return;
        }
        const activePort = req.socket?.localPort || BASE_PORT;
        const baseUrl = `http://${HOST}:${activePort}/`;
        const html = buildNewspaperHtml(briefing, { baseUrl });
        const dt = briefing.createdAt ? new Date(briefing.createdAt) : new Date();
        const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
        const footerDate = new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(validDt);
        const isoDate = validDt.toISOString().slice(0, 10);
        const tfSlug = String(briefing.timeframeId || 'tin').replace(/[^a-z0-9_-]/gi, '');
        const filename = `AI-News-Ban-Tin-${tfSlug}-${isoDate}.pdf`;

        const pdfBuffer = await renderHtmlToPdfBuffer(html, { footerDate });
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Length': pdfBuffer.length,
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        });
        res.end(pdfBuffer);
      } catch (err) {
        if (!res.writableEnded) {
          sendJson(res, 500, { error: err?.message || 'Lỗi khi xuất tệp báo PDF.' });
        }
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/enrich-sources') {
      try {
        const body = await readJsonBody(req);
        const rawSources = Array.isArray(body?.sources) ? body.sources.slice(0, 30) : [];
        const enriched = await enrichSourcesWithImages(rawSources, {
          maxFetch: 24,
          concurrency: 8,
          timeoutMs: 3200,
        });
        sendJson(res, 200, { sources: enriched });
      } catch (err) {
        sendJson(res, 500, { error: err?.message || 'Lỗi tải ảnh minh họa từ nguồn tin' });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/fosta-models') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
        const baseUrl = typeof body?.baseUrl === 'string' ? body.baseUrl : '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'Vui lòng nhập Fosta API Key (sk-…) trước khi tải danh sách model.' });
          return;
        }
        const data = await fetchFostaModels({ baseUrl, apiKey });
        sendJson(res, 200, { ok: true, ...data });
      } catch (err) {
        sendJson(res, err?.status || 500, { error: err?.message || 'Không thể tải danh sách model Fosta.' });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/fosta-usage') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
        const baseUrl = typeof body?.baseUrl === 'string' ? body.baseUrl : '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'Vui lòng nhập Fosta API Key (sk-…) trước khi kiểm tra số dư.' });
          return;
        }
        const data = await fetchFostaUsage({ baseUrl, apiKey });
        sendJson(res, 200, { ok: true, ...data });
      } catch (err) {
        sendJson(res, err?.status || 500, { error: err?.message || 'Không thể kiểm tra số dư Fosta.' });
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/fosta-chat') {
      const ac = new AbortController();
      const abortOnClose = () => ac.abort();
      res.on('close', abortOnClose);
      try {
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'Thiếu Fosta API Key (sk-…).' });
          return;
        }
        const result = await callFostaChat({
          baseUrl: typeof body?.baseUrl === 'string' ? body.baseUrl : '',
          apiKey,
          model: typeof body?.model === 'string' ? body.model : 'gpt-6.2-sol',
          systemInstruction: typeof body?.systemInstruction === 'string' ? body.systemInstruction : '',
          userPrompt: typeof body?.userPrompt === 'string' ? body.userPrompt : '',
          temperature: typeof body?.temperature === 'number' ? body.temperature : 0.2,
          maxTokens: typeof body?.maxTokens === 'number' ? body.maxTokens : 8192,
          signal: ac.signal,
        });
        if (!res.writableEnded) {
          sendJson(res, 200, { ok: true, ...result });
        }
      } catch (err) {
        if (!res.writableEnded) {
          sendJson(res, err?.status || 500, { error: err?.message || 'Không thể gọi Codex API Fosta.' });
        }
      } finally {
        res.off('close', abortOnClose);
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/agy-ask-stream') {
      let body;
      try {
        body = await readJsonBody(req, 512 * 1024);
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Payload không hợp lệ.' });
        return;
      }

      const question = typeof body?.question === 'string' ? body.question.trim().slice(0, 1200) : '';
      const storyText = typeof body?.storyText === 'string' ? body.storyText.trim().slice(0, 3500) : '';
      if (!question || !storyText) {
        sendJson(res, 400, { error: 'Vui lòng nhập câu hỏi cần khám phá thêm.' });
        return;
      }

      const storyTitle = typeof body?.storyTitle === 'string' ? body.storyTitle.trim().slice(0, 260) : '';
      const sectionTitle = typeof body?.sectionTitle === 'string' ? body.sectionTitle.trim().slice(0, 180) : '';
      const briefingTitle = typeof body?.briefingTitle === 'string' ? body.briefingTitle.trim().slice(0, 200) : '';
      const timeframeLabel = typeof body?.timeframeLabel === 'string' ? body.timeframeLabel.trim().slice(0, 80) : '';
      const includeFullArticle = body?.includeFullArticle !== false;
      const storyUrls = sanitizeHttpUrlList(body?.storyUrls, 5);
      const history = sanitizeAskHistory(body?.history);
      const fallbackProvider = body?.fallbackProvider && typeof body.fallbackProvider === 'object'
        ? body.fallbackProvider
        : null;

      initSseResponse(res);
      const ac = new AbortController();
      const abortOnClose = () => ac.abort();
      res.on('close', abortOnClose);

      try {
        let fullArticle = null;
        if (includeFullArticle && storyUrls.length > 0) {
          writeSseEvent(res, 'stage', { stage: 'reading_article', label: 'Đang tự động đọc nội dung bài gốc…' });
          let readUrl = storyUrls[0];
          for (const candidateUrl of storyUrls.slice(0, 2)) {
            readUrl = candidateUrl;
            const attempt = await readArticleFromUrl(candidateUrl, { signal: ac.signal });
            fullArticle = attempt;
            if (attempt?.ok) break;
          }
          writeSseEvent(res, 'article', {
            ok: Boolean(fullArticle?.ok),
            title: fullArticle?.title || '',
            siteName: fullArticle?.siteName || '',
            charCount: fullArticle?.charCount || 0,
            url: readUrl,
            error: fullArticle?.ok ? '' : fullArticle?.error || 'Không đọc được bài báo gốc.',
          });
          if (res.writableEnded || res.destroyed) return;
        }

        const prompt = buildAgyAskPrompt({
          question,
          storyText,
          storyTitle,
          sectionTitle,
          storyUrls,
          briefingTitle,
          timeframeLabel,
          history,
          fullArticle,
        });

        writeSseEvent(res, 'stage', { stage: 'answering', label: 'Antigravity đang tổng hợp câu trả lời…' });

        if (AGY_EXECUTABLE) {
          const { markdown, searchQueries, model } = await runAgyCli(prompt, res, {
            printTimeout: '90s',
            modelName: DEFAULT_ANTIGRAVITY_MODEL,
            onDelta: (delta) => writeSseEvent(res, 'delta', { delta }),
            onSearchQuery: (query) => writeSseEvent(res, 'query', { query }),
          });
          if (res.writableEnded || res.destroyed) return;
          writeSseEvent(res, 'done', {
            answer: markdown,
            sources: extractMarkdownSources(markdown),
            searchQueries,
            model,
            engine: 'antigravity',
            usedFullArticle: Boolean(fullArticle?.ok),
            articleTitle: fullArticle?.ok ? fullArticle.title : '',
          });
          res.end();
          return;
        }

        writeSseEvent(res, 'error', {
          error: 'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity.',
        });
        res.end();
      } catch (err) {
        if (!res.writableEnded && !res.destroyed) {
          writeSseEvent(res, 'error', { error: err?.message || 'Lỗi khi gửi câu hỏi tới Antigravity.' });
          res.end();
        }
      } finally {
        res.off('close', abortOnClose);
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/agy-briefing-stream') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Payload không hợp lệ.' });
        return;
      }

      const topics = Array.isArray(body?.topics) ? body.topics : [];
      if (topics.length === 0) {
        sendJson(res, 400, { error: 'Vui lòng chọn ít nhất 1 chủ đề.' });
        return;
      }

      const scanDepth = body?.scanDepth === 'standard' ? 'standard' : 'deep';
      const handles = Array.isArray(body?.handles) ? body.handles : [];
      const includeHandles = Boolean(body?.includeHandles);
      const customFocus = typeof body?.customFocus === 'string' ? body.customFocus : '';
      const timeframeId = typeof body?.timeframeId === 'string' ? body.timeframeId : '24h';
      const customTimeframe = body?.customTimeframe || null;
      const enabledSourcePacks = Array.isArray(body?.enabledSourcePacks) ? body.enabledSourcePacks : null;
      const pinnedXUrls = Array.isArray(body?.pinnedXUrls) ? body.pinnedXUrls : [];
      const xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
      const xRssBridgeUrl = typeof body?.xRssBridgeUrl === 'string' ? body.xRssBridgeUrl.trim() : '';
      const forceRefresh = Boolean(body?.forceRefresh);

      initSseResponse(res);
      if (!AGY_EXECUTABLE) {
        writeSseEvent(res, 'error', {
          error: 'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity.',
        });
        res.end();
        return;
      }
      let keepaliveTimer = null;
      try {
        keepaliveTimer = setInterval(() => {
          if (!res.writableEnded && !res.destroyed) {
            try {
              res.write(': keepalive\n\n');
            } catch {
              // ignore closed stream write
            }
          }
        }, 15_000);
        res.on('close', () => {
          if (keepaliveTimer) {
            clearInterval(keepaliveTimer);
            keepaliveTimer = null;
          }
        });

        writeSseEvent(res, 'stage', {
          stage: 'feeds',
          label: forceRefresh ? 'Đang quét mới toàn bộ nguồn tin RSS/HN/X…' : 'Đang nạp nguồn tin RSS/HN/X (ưu tiên cache 10 phút)…',
        });

        let lastReadEmit = 0;
        let feedData = null;
        try {
          feedData = await fetchNewsFeeds({
            topics,
            handles,
            includeHandles,
            customFocus,
            timeframeId,
            customTimeframe,
            scanDepth,
            enabledSourcePacks,
            pinnedXUrls,
            xBearerToken,
            xRssBridgeUrl,
            forceRefresh,
            onProgress: (info) => {
              if (res.writableEnded || res.destroyed) return;
              if (info?.stage === 'reading_articles') {
                const now = Date.now();
                if (now - lastReadEmit >= 900 || info.completed === info.total) {
                  lastReadEmit = now;
                  writeSseEvent(res, 'stage', {
                    stage: 'reading_articles',
                    label: `Đang đọc toàn văn bài báo (${info.completed}/${info.total})…`,
                    completed: info.completed,
                    total: info.total,
                    succeeded: info.succeeded,
                  });
                }
              }
            },
          });
        } catch {
          feedData = null;
        }
        if (res.writableEnded || res.destroyed) return;

        const readCount = feedData?.fullReadCount || 0;
        writeSseEvent(res, 'stage', {
          stage: 'feeds_done',
          label: feedData?.cacheInfo?.hit
            ? `Đã nạp nhanh ${feedData.totalArticles} bài (toàn văn ${readCount}) từ cache (${Math.round(feedData.cacheInfo.ageSeconds / 60)}p trước). Đang gửi Antigravity tổng hợp…`
            : `Đã thu thập ${feedData?.totalArticles || 0} bài (đọc toàn văn ${readCount} bài). Đang gửi Antigravity tổng hợp…`,
          totalArticles: feedData?.totalArticles || 0,
          fullReadCount: readCount,
          cacheInfo: feedData?.cacheInfo || null,
        });

        const prompt = buildAgyPrompt({
          topics,
          handles,
          includeHandles,
          customFocus,
          timeframeId,
          customTimeframe,
          scanDepth,
          feedData,
        });

        writeSseEvent(res, 'stage', {
          stage: 'synthesizing',
          label: 'Antigravity Pro (Helium Medium) đang phân tích và viết bản tin…',
        });

        const { markdown, searchQueries, model } = await runAgyCli(prompt, res, {
          printTimeout: '300s',
          modelName: DEFAULT_ANTIGRAVITY_MODEL,
          onDelta: (delta) => writeSseEvent(res, 'delta', { delta }),
          onSearchQuery: (query) => writeSseEvent(res, 'query', { query }),
        });
        if (res.writableEnded || res.destroyed) return;

        writeSseEvent(res, 'stage', { stage: 'enriching', label: 'Đang kiểm tra ảnh nguồn và hoàn tất bản tin…' });

        const mdSources = extractMarkdownSources(markdown);
        const urlToImage = new Map();
        for (const fsItem of feedData?.allSources || []) {
          if (fsItem?.uri && fsItem?.imageUrl) {
            urlToImage.set(fsItem.uri, fsItem.imageUrl);
          }
        }
        const mergedSources = [];
        const seenUrls = new Set();
        for (const s of [...mdSources, ...(feedData?.allSources || [])]) {
          if (!s?.uri || seenUrls.has(s.uri)) continue;
          seenUrls.add(s.uri);
          const entry = { title: s.title, uri: s.uri };
          if (s.pack) entry.pack = s.pack;
          const img = s.imageUrl || urlToImage.get(s.uri);
          if (img) entry.imageUrl = img;
          mergedSources.push(entry);
        }

        const enrichedSources = await enrichSourcesWithImages(mergedSources, {
          maxFetch: 40,
          concurrency: 8,
          timeoutMs: 3200,
        });

        const mergedQueries = Array.from(
          new Set([...(searchQueries || []), ...(feedData?.queriesUsed || [])])
        );

        writeSseEvent(res, 'done', {
          markdown,
          sources: enrichedSources,
          model,
          sourceStats: feedData?.sourceStats || {},
          xPosts: feedData?.xPosts || [],
          fullReadCount: feedData?.fullReadCount || 0,
          totalArticles: feedData?.totalArticles || 0,
          cacheInfo: feedData?.cacheInfo || null,
          searchQueries: mergedQueries.length > 0 ? mergedQueries : ['Antigravity Pro (Helium Medium)'],
        });
        res.end();
      } catch (err) {
        if (!res.writableEnded && !res.destroyed) {
          writeSseEvent(res, 'error', { error: err?.message || 'Lỗi khi chạy Antigravity CLI.' });
          res.end();
        }
      } finally {
        if (keepaliveTimer) {
          clearInterval(keepaliveTimer);
          keepaliveTimer = null;
        }
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/agy-ask') {
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const question = typeof body?.question === 'string' ? body.question.trim().slice(0, 1200) : '';
        const storyText = typeof body?.storyText === 'string' ? body.storyText.trim().slice(0, 3500) : '';
        if (!question || !storyText) {
          sendJson(res, 400, { error: 'Vui lòng nhập câu hỏi cần khám phá thêm.' });
          return;
        }
        if (!AGY_EXECUTABLE) {
          sendJson(res, 503, {
            error: 'Không tìm thấy Antigravity CLI trên máy này để trả lời câu hỏi.',
          });
          return;
        }

        const storyTitle = typeof body?.storyTitle === 'string' ? body.storyTitle.trim().slice(0, 260) : '';
        const sectionTitle = typeof body?.sectionTitle === 'string' ? body.sectionTitle.trim().slice(0, 180) : '';
        const briefingTitle = typeof body?.briefingTitle === 'string' ? body.briefingTitle.trim().slice(0, 200) : '';
        const timeframeLabel = typeof body?.timeframeLabel === 'string' ? body.timeframeLabel.trim().slice(0, 80) : '';
        const storyUrls = sanitizeHttpUrlList(body?.storyUrls, 5);
        const history = sanitizeAskHistory(body?.history);
        let fullArticle = null;
        if (body?.includeFullArticle !== false && storyUrls.length > 0) {
          for (const candidateUrl of storyUrls.slice(0, 2)) {
            const attempt = await readArticleFromUrl(candidateUrl);
            fullArticle = attempt;
            if (attempt?.ok) break;
          }
        }

        const prompt = buildAgyAskPrompt({
          question,
          storyText,
          storyTitle,
          sectionTitle,
          storyUrls,
          briefingTitle,
          timeframeLabel,
          history,
          fullArticle,
        });

        const { markdown, searchQueries, model } = await runAgyCli(prompt, res, {
          printTimeout: '90s',
          modelName: DEFAULT_ANTIGRAVITY_MODEL,
        });
        if (res.writableEnded) return;

        sendJson(res, 200, {
          answer: markdown,
          sources: extractMarkdownSources(markdown),
          searchQueries,
          model,
          usedFullArticle: Boolean(fullArticle?.ok),
        });
      } catch (err) {
        if (!res.writableEnded) {
          sendJson(res, 500, { error: err?.message || 'Lỗi khi gửi câu hỏi tới Antigravity.' });
        }
      }
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/agy-briefing') {
      try {
        const body = await readJsonBody(req);
        const topics = Array.isArray(body?.topics) ? body.topics : [];
        if (topics.length === 0) {
          sendJson(res, 400, { error: 'Vui lòng chọn ít nhất 1 chủ đề.' });
          return;
        }
        if (!AGY_EXECUTABLE) {
          sendJson(res, 503, {
            error: 'Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity.',
          });
          return;
        }
        const scanDepth = body?.scanDepth === 'standard' ? 'standard' : 'deep';
        const handles = Array.isArray(body?.handles) ? body.handles : [];
        const includeHandles = Boolean(body?.includeHandles);
        const customFocus = typeof body?.customFocus === 'string' ? body.customFocus : '';
        const timeframeId = typeof body?.timeframeId === 'string' ? body.timeframeId : '24h';
        const customTimeframe = body?.customTimeframe || null;
        const enabledSourcePacks = Array.isArray(body?.enabledSourcePacks) ? body.enabledSourcePacks : null;
        const pinnedXUrls = Array.isArray(body?.pinnedXUrls) ? body.pinnedXUrls : [];
        const xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
        const xRssBridgeUrl = typeof body?.xRssBridgeUrl === 'string' ? body.xRssBridgeUrl.trim() : '';

        // Pre-fetch real articles in ~2-4s so agy doesn't burn tool turns rediscovering RSS/HN/Releases
        let feedData = null;
        try {
          feedData = await fetchNewsFeeds({
            topics,
            handles,
            includeHandles,
            customFocus,
            timeframeId,
            customTimeframe,
            scanDepth,
            enabledSourcePacks,
            pinnedXUrls,
            xBearerToken,
            xRssBridgeUrl,
          });
        } catch {
          feedData = null;
        }
        if (res.writableEnded) return;

        const prompt = buildAgyPrompt({
          topics,
          handles,
          includeHandles,
          customFocus,
          timeframeId,
          customTimeframe,
          scanDepth,
          feedData,
        });

        const { markdown, searchQueries, model } = await runAgyCli(prompt, res, {
          printTimeout: '300s',
          modelName: DEFAULT_ANTIGRAVITY_MODEL,
        });
        if (res.writableEnded) return;

        const mdSources = extractMarkdownSources(markdown);
        const urlToImage = new Map();
        for (const fsItem of feedData?.allSources || []) {
          if (fsItem?.uri && fsItem?.imageUrl) {
            urlToImage.set(fsItem.uri, fsItem.imageUrl);
          }
        }
        const mergedSources = [];
        const seenUrls = new Set();
        for (const s of [...mdSources, ...(feedData?.allSources || [])]) {
          if (!s?.uri || seenUrls.has(s.uri)) continue;
          seenUrls.add(s.uri);
          const entry = { title: s.title, uri: s.uri };
          if (s.pack) entry.pack = s.pack;
          const img = s.imageUrl || urlToImage.get(s.uri);
          if (img) entry.imageUrl = img;
          mergedSources.push(entry);
        }

        const enrichedSources = await enrichSourcesWithImages(mergedSources, {
          maxFetch: 40,
          concurrency: 8,
          timeoutMs: 3200,
        });

        const mergedQueries = Array.from(
          new Set([...(searchQueries || []), ...(feedData?.queriesUsed || [])])
        );

        sendJson(res, 200, {
          markdown,
          sources: enrichedSources,
          model,
          sourceStats: feedData?.sourceStats || {},
          xPosts: feedData?.xPosts || [],
          searchQueries:
            mergedQueries.length > 0
              ? mergedQueries
              : ['Antigravity Pro (Helium Medium)'],
        });
      } catch (err) {
        if (!res.writableEnded) {
          sendJson(res, 500, { error: err?.message || 'Lỗi khi chạy Antigravity CLI.' });
        }
      }
      return;
    }

    let safePath = decodeURIComponent(reqUrl.pathname);
    if (safePath === '/') safePath = '/index.html';

    if (safePath.split('/').some((seg) => seg.startsWith('.'))) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const resolved = path.resolve(__dirname, `.${safePath}`);
    if (!resolved.startsWith(__dirname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(resolved, (statErr, stats) => {
      let targetFile = resolved;
      if (!statErr && stats.isDirectory()) {
        targetFile = path.join(resolved, 'index.html');
      }

      fs.readFile(targetFile, (readErr, data) => {
        if (readErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const ext = path.extname(targetFile).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': 'no-store, must-revalidate',
        });
        res.end(data);
      });
    });
  });
}

function listenWithFallback(port, attemptsLeft = 20, strictRetriesLeft = 8) {
  const strictPort = process.env.STRICT_PORT === '1';
  const server = createServer();
  server.requestTimeout = 420_000;
  server.keepAliveTimeout = 65_000;
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      if (strictPort && strictRetriesLeft > 0) {
        setTimeout(() => {
          listenWithFallback(port, attemptsLeft, strictRetriesLeft - 1);
        }, 300);
        return;
      }
      if (!strictPort && attemptsLeft > 0) {
        listenWithFallback(port + 1, attemptsLeft - 1, strictRetriesLeft);
        return;
      }
    }
    console.error('Failed to start preview server:', err);
    process.exit(1);
  });
  server.listen(port, HOST, () => {
    console.log(
      `AI News listening at http://${HOST}:${port} (agy CLI: ${AGY_EXECUTABLE ? 'ready' : 'unavailable'})`
    );
  });
}

listenWithFallback(BASE_PORT);
