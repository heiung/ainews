import { DEFAULT_FOSTA_BASE_URL, TIMEFRAMES } from './config.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function formatIsoDmy(iso) {
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
}

export function computeTimeWindow(timeframeId, customTimeframe = null) {
  const now = new Date();
  const vnFormatter = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const isoDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  let start;
  let end = now;
  let tf;

  if (timeframeId === 'custom' && customTimeframe && typeof customTimeframe === 'object') {
    if (customTimeframe.mode === 'range') {
      const isoRe = /^\d{4}-\d{2}-\d{2}$/;
      let fromIso = isoRe.test(customTimeframe.fromDate)
        ? customTimeframe.fromDate
        : isoDateFormatter.format(new Date(now.getTime() - 5 * 86400_000));
      let toIso = isoRe.test(customTimeframe.toDate)
        ? customTimeframe.toDate
        : isoDateFormatter.format(now);
      if (fromIso > toIso) {
        [fromIso, toIso] = [toIso, fromIso];
      }
      start = new Date(`${fromIso}T00:00:00+07:00`);
      end = new Date(`${toIso}T23:59:59+07:00`);
      const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400_000));
      tf = {
        id: 'custom',
        label:
          fromIso === toIso
            ? `Ngày ${formatIsoDmy(fromIso)}`
            : `Từ ${formatIsoDmy(fromIso)} đến ${formatIsoDmy(toIso)}`,
        days,
      };
    } else {
      const unit = customTimeframe.unit === 'hours' ? 'hours' : 'days';
      const maxAmt = unit === 'hours' ? 720 : 365;
      const rawAmt = Number.parseInt(customTimeframe.amount, 10);
      const amount = Number.isFinite(rawAmt) && rawAmt >= 1 ? Math.min(maxAmt, rawAmt) : 5;
      const ms = amount * (unit === 'hours' ? 3600_000 : 86400_000);
      start = new Date(now.getTime() - ms);
      tf = {
        id: 'custom',
        label: unit === 'hours' ? `${amount} giờ qua` : `${amount} ngày qua`,
        days: Math.max(1, Math.ceil(ms / 86400_000)),
      };
    }
  } else {
    const preset = TIMEFRAMES.find((t) => t.id === timeframeId && t.days) || TIMEFRAMES[0];
    start = new Date(now.getTime() - preset.days * 86400_000);
    tf = preset;
  }

  return {
    timeframe: tf,
    now,
    start,
    end,
    nowFormatted: vnFormatter.format(now),
    endFormatted: vnFormatter.format(end),
    startFormatted: vnFormatter.format(start),
    nowIsoDate: isoDateFormatter.format(now),
    endIsoDate: isoDateFormatter.format(end),
    startIsoDate: isoDateFormatter.format(start),
  };
}

export async function checkServerCapabilities() {
  const emptyCaps = {
    hasFeedsBackend: false,
    hasAgyCli: false,
    hasAgyAsk: false,
    defaultModel: '',
    hasStreaming: false,
    hasArticleReader: false,
    hasLocalStore: false,
    hasFeedCache: false,
    hasPdfExport: false,
    hasFostaProxy: false,
    hasXReader: false,
  };
  try {
    const res = await fetch('./api/capabilities', {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return emptyCaps;
    }
    const data = await res.json();
    const hasAgyCli = Boolean(data?.hasAgyCli);
    return {
      hasFeedsBackend: Boolean(data?.hasFeedsBackend),
      hasAgyCli,
      hasAgyAsk: data?.hasAgyAsk != null ? Boolean(data.hasAgyAsk) : hasAgyCli,
      defaultModel: typeof data?.defaultModel === 'string' ? data.defaultModel : '',
      hasStreaming: Boolean(data?.hasStreaming),
      hasArticleReader: Boolean(data?.hasArticleReader),
      hasLocalStore: Boolean(data?.hasLocalStore),
      hasFeedCache: Boolean(data?.hasFeedCache),
      hasPdfExport: Boolean(data?.hasPdfExport),
      hasFostaProxy: Boolean(data?.hasFostaProxy),
      hasXReader: Boolean(data?.hasXReader),
    };
  } catch {
    return emptyCaps;
  }
}

export async function readXLinks({
  urls = [],
  rawText = '',
  xBearerToken = '',
  includeThread = true,
  signal = null,
}) {
  const res = await fetch('./api/x-read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls, rawText, xBearerToken, includeThread }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Không thể đọc bài viết X (HTTP ${res.status}).`);
  }
  return data;
}

export async function fetchXFeed({
  handles = [],
  pinnedXUrls = [],
  timeframeId = '7d',
  customTimeframe = null,
  scanDepth = 'deep',
  maxPosts = 14,
  xBearerToken = '',
  xRssBridgeUrl = '',
  signal = null,
}) {
  const res = await fetch('./api/x-feed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      handles,
      pinnedXUrls,
      timeframeId,
      customTimeframe,
      scanDepth,
      maxPosts,
      xBearerToken,
      xRssBridgeUrl,
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Không thể quét luồng bài X (HTTP ${res.status}).`);
  }
  return data;
}

function buildGroundingPrompt({ topics, handles, includeHandles, customFocus, timeframeId, customTimeframe, scanDepth }) {
  const win = computeTimeWindow(timeframeId, customTimeframe);
  const isDeep = scanDepth !== 'standard';

  const systemInstruction = [
    'Bạn là trợ lý phân tích tin tức AI & Công nghệ chuyên nghiệp (AI News).',
    'Nhiệm vụ: sử dụng công cụ Google Search để tìm và tổng hợp các tin tức, bước tiến công nghệ, bản phát hành, cập nhật, trick và thảo luận nổi bật ĐÃ ĐƯỢC KIỂM CHỨNG trong đúng khoảng thời gian người dùng yêu cầu.',
    'Nguyên tắc bắt buộc:',
    '1. Trả lời hoàn toàn bằng tiếng Việt tự nhiên, súc tích, giữ nguyên tên riêng/thuật ngữ kỹ thuật tiếng Anh (Claude Code, Codex CLI, Antigravity, MCP, TSMC, Optimus, CRISPR, token...).',
    '2. CHỈ đưa thông tin phát sinh hoặc được công bố/cập nhật trong đúng khoảng thời gian yêu cầu. Luôn ghi rõ ngày (DD/MM) hoặc mốc thời gian của sự kiện khi có.',
    '3. KHÔNG bịa đặt tin tức, số liệu hay đường dẫn. Nếu một chủ đề không có tin nổi bật nào mới trong khung thời gian đó, hãy nói rõ ngắn gọn là chưa ghi nhận cập nhật lớn mới.',
    '4. Với các bài đăng cá nhân trên X (Twitter) như tài khoản BanXian hay các @handle được liệt kê: hãy tìm bài viết, thread, công cụ/trick được trích dẫn hoặc thảo luận liên quan; nếu bài đăng quá mới chưa được Google Search lập chỉ mục, hãy thành thật ghi chú rõ để người dùng biết.',
    isDeep
      ? '5. Chế độ QUÉT RỘNG & SIÊU CHI TIẾT: KHÔNG bỏ qua các chi tiết nhỏ! Bao gồm cả reset quota, thay đổi rate-limit/billing, bản phát hành nhỏ của CLI/Desktop (`codex`, `claude-code`, `gemini-cli`), feature leak trên TestingCatalog/The Decoder, thay đổi giá/ToS và bài đăng của kỹ sư/creator trên X (Tibo, Boris, Logan, BanXian...), cùng các báo công nghệ & khoa học lớn (MIT Tech Review, Ars Technica, TechCrunch, The Verge, ScienceDaily, Nature, Hacker News). Trình bày ĐẦY ĐỦ các tin tìm được và nêu ngắn gọn "Tại sao quan trọng".'
      : '5. Trình bày bằng Markdown rõ ràng: mỗi chủ đề là một tiêu đề `## Tên chủ đề`, bên dưới dùng gạch đầu dòng `* **Điểm nhấn:** Chi tiết ngắn gọn + ý nghĩa thực tế.`',
    '6. Luôn gắn link nguồn chuẩn dạng `[Tên nguồn](URL)` ở CUỐI MỖI gạch đầu dòng tin tức để hệ thống đối chiếu đúng ảnh nguồn riêng cho từng tin.',
  ].join('\n');

  const topicLines = topics
    .map((t, i) => `${i + 1}. **${t.label}** — Tìm về: ${t.queryHint || t.description || t.label}`)
    .join('\n');

  const handleSection =
    includeHandles && handles.length > 0
      ? `\nTài khoản X / nguồn ưu tiên theo dõi thêm: ${handles.join(', ')}.`
      : '';

  const focusSection = customFocus.trim()
    ? `\nTừ khóa / trọng tâm bổ sung từ người dùng: "${customFocus.trim()}".`
    : '';

  const userPrompt = [
    `Thời điểm hiện tại (giờ Việt Nam, UTC+7): ${win.nowFormatted} (${win.nowIsoDate}).`,
    `Khoảng thời gian cần lọc tin: **${win.timeframe.label}** (từ ${win.startFormatted} [${win.startIsoDate}] đến ${win.endFormatted} [${win.endIsoDate}]).`,
    '',
    'Hãy dùng Google Search tìm kiếm thông tin mới nhất trong khung thời gian trên cho các chủ đề sau:',
    topicLines,
    handleSection,
    focusSection,
    '',
    'Yêu cầu đầu ra:',
    '- Tổ chức thành các mục `##` tương ứng với từng chủ đề đã chọn ở trên.',
    isDeep
      ? '- Mỗi mục trình bày ĐẦY ĐỦ tất cả cập nhật giá trị tìm được (không cắt bỏ chi tiết nhỏ về quota/rate-limit, CLI version, API pricing, feature leak, phần cứng/chip, robotics, khoa học & AI), kèm "Tại sao quan trọng" ngắn gọn.'
      : '- Mỗi mục trình bày đầy đủ mọi tin/cập nhật độc lập giá trị (không giới hạn 4 tin/mục), viết cô đọng 1–2 câu kèm số liệu chính từ bài gốc.',
    isDeep
      ? '- Cuối bản tin có 2 mục: `## Chi tiết nhỏ, Bản vá CLI & Leak đáng chú ý` (tóm tắt mọi quota reset, thay đổi giới hạn/billing, tag release CLI mới, feature leak) và `## Đột phá công nghệ & Xu hướng mới nổi` (3–5 gạch đầu dòng liên ngành).'
      : '- Cuối bản tin có mục `## Điểm đáng chú ý nhanh` (1–3 dòng tóm tắt xu hướng chính trong khoảng thời gian vừa quét).',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt, timeWindow: win };
}

export function buildFeedSummaryPrompt({ feedData, customFocus, timeframeId, customTimeframe, scanDepth }) {
  const win = computeTimeWindow(timeframeId, customTimeframe);
  const isDeep = scanDepth !== 'standard';
  const vnTimeFmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const systemInstruction = [
    'Bạn là trợ lý biên tập bản tin AI & Công nghệ chuyên sâu (AI News).',
    'Nhiệm vụ: CHỈ dựa trên danh sách bài viết thật đã thu thập được từ X (Twitter), Bluesky, blog phòng lab AI chính thức (OpenAI, Anthropic, DeepMind, Cursor, Hugging Face, NVIDIA), HF Daily Papers, arXiv, GitHub Releases/Trending, Google News RSS, Hacker News, newsletter kỹ thuật, báo công nghệ quốc tế và báo công nghệ Việt Nam (VnExpress Số Hóa, Dân Trí, Tuổi Trẻ, Tinh tế) bên dưới để lọc tin, loại trùng lặp, nhóm lại và tóm tắt bằng tiếng Việt.',
    'Nguyên tắc bắt buộc:',
    '1. TUYỆT ĐỐI KHÔNG bịa thêm tin, số liệu, ngày tháng hoặc URL không có trong dữ liệu đầu vào.',
    '2. Trình bày bằng tiếng Việt tự nhiên, giữ nguyên tên sản phẩm/kỹ thuật tiếng Anh. Luôn ghi ngày (DD/MM) theo mốc bài viết và gắn link nguồn dạng `[Tên nguồn](URL)` khi trích dẫn.',
    isDeep
      ? '3. Chế độ QUÉT RỘNG & SIÊU CHI TIẾT: KHÔNG bỏ sót các cập nhật vận hành/dev nhỏ như quota reset, rate-limit, thay đổi giá API, release tag GitHub, paper đáng chú ý, feature leak hay chia sẻ từ kỹ sư/creator trên X. Luôn giữ đúng link gốc `[Tên nguồn](URL)` cuối mỗi tin. Nếu dữ liệu có mục Luồng X (Twitter), hãy trình bày riêng mục `## Điểm tin trực tiếp từ X (Twitter)` với `@handle`, ý chính và link gốc.'
      : '3. Mỗi chủ đề trình bày dưới tiêu đề `## Tên chủ đề`, liệt kê đầy đủ mọi tin độc lập giá trị (không giới hạn 4 tin/mục), viết cô đọng 1–2 câu kèm số liệu chính và luôn giữ đúng link gốc `[Tên nguồn](URL)` cuối mỗi tin. Nếu có bài từ X (Twitter), thêm ngắn gọn trong `## Điểm tin trực tiếp từ X (Twitter)`.',
    isDeep
      ? '4. Cuối bản tin thêm 2 mục: `## Chi tiết nhỏ, Bản vá CLI & Leak đáng chú ý` (liệt kê các quota/rate-limit reset, release tag trên GitHub, feature leak từ TestingCatalog) và `## Đột phá công nghệ & Xu hướng mới nổi` (3–5 gạch đầu dòng).'
      : '4. Cuối bản tin thêm mục `## Điểm đáng chú ý nhanh` (1–3 dòng).',
    '5. Hình ảnh minh họa RIÊNG cho từng thông tin cập nhật (QUAN TRỌNG): Với MỖI gạch đầu dòng tin tức, nếu bài nguồn tương ứng trong dữ liệu có trường “Ảnh: https://…”, hãy chèn ảnh minh họa riêng ngay dòng kế tiếp dưới gạch đầu dòng đó bằng cú pháp `![Mô tả ngắn tiếng Việt đúng nội dung tin này](URL_ẢNH)`. TUYỆT ĐỐI chỉ dùng nguyên văn URL “Ảnh:” của chính bài nguồn được trích dẫn trong tin đó, KHÔNG dùng lặp 1 URL ảnh cho 2 tin khác nhau, KHÔNG lấy ảnh bài khác gắn chéo và KHÔNG tự bịa URL ảnh.',
  ].join('\n');

  const rawSections = Array.isArray(feedData.byTopic) ? feedData.byTopic : [];
  const maxChars = isDeep ? 24000 : 13000;
  const reservePerTopic = isDeep ? 4 : 3;

  const formattedSections = rawSections.map((sec) => {
    const articles = Array.isArray(sec.articles) ? [...sec.articles] : [];
    // Prefer fresher articles and articles with press images when timestamps match
    articles.sort((a, b) => {
      const taRaw = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const tbRaw = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      const ta = Number.isNaN(taRaw) ? 0 : taRaw;
      const tb = Number.isNaN(tbRaw) ? 0 : tbRaw;
      if (Math.abs(tb - ta) <= 43_200_000) {
        const imgDiff = (b.imageUrl ? 1 : 0) - (a.imageUrl ? 1 : 0);
        if (imgDiff !== 0) return imgDiff;
      }
      if (tb !== ta) return tb - ta;
      return (b.imageUrl ? 1 : 0) - (a.imageUrl ? 1 : 0);
    });
    const lines = articles.map((a, idx) => {
      let dt = '';
      if (a.publishedAt) {
        const parsedDate = new Date(a.publishedAt);
        if (!Number.isNaN(parsedDate.getTime())) {
          dt = vnTimeFmt.format(parsedDate);
        }
      }
      const cleanTitle = String(a.title || '').replace(/\s+/g, ' ').trim();
      const cleanSource = String(a.source || '').replace(/\s+/g, ' ').trim();
      const bodyRaw = String(a.fullText || a.feedContent || a.snippet || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, isDeep ? 900 : 500);
      const snippetPart = bodyRaw ? ` — Nội dung: ${bodyRaw}` : '';
      const imgPart = a.imageUrl ? ` — Ảnh: ${a.imageUrl}` : '';
      return `${idx + 1}. [${dt}] ${cleanTitle}${snippetPart} — Nguồn: ${cleanSource} — URL: ${a.url}${imgPart}`;
    });
    return { topicLabel: sec.topicLabel, lines };
  });

  const picked = formattedSections.map(() => []);
  let usedChars = 0;
  let includedCount = 0;

  // Phase 1: Reserve fair starter quota per topic so no subject gets starved
  for (let i = 0; i < formattedSections.length; i += 1) {
    const sec = formattedSections[i];
    const headerCost = `### ${sec.topicLabel}\n`.length + 2;
    if (usedChars + headerCost > maxChars) break;
    usedChars += headerCost;

    const limit = Math.min(reservePerTopic, sec.lines.length);
    for (let j = 0; j < limit; j += 1) {
      const line = sec.lines[j];
      if (usedChars + line.length + 1 > maxChars) break;
      picked[i].push(line);
      usedChars += line.length + 1;
      includedCount += 1;
    }
  }

  // Phase 2: Round-robin fill remaining budget cleanly across all topics
  const maxLines = Math.max(0, ...formattedSections.map((s) => s.lines.length));
  outerLoop: for (let j = reservePerTopic; j < maxLines; j += 1) {
    let addedInPass = false;
    for (let i = 0; i < formattedSections.length; i += 1) {
      if (j >= formattedSections[i].lines.length) continue;
      const line = formattedSections[i].lines[j];
      if (usedChars + line.length + 1 > maxChars) {
        break outerLoop;
      }
      picked[i].push(line);
      usedChars += line.length + 1;
      includedCount += 1;
      addedInPass = true;
    }
    if (!addedInPass) break;
  }

  const sections = formattedSections.map((sec, idx) => {
    if (picked[idx].length === 0) {
      return `### ${sec.topicLabel}\n(Không thu thập được bài mới nào trong khung ${win.timeframe.label})`;
    }
    return `### ${sec.topicLabel}\n${picked[idx].join('\n')}`;
  });

  const focusNote = customFocus.trim()
    ? `\nƯu tiên làm nổi bật các bài liên quan đến từ khóa: “${customFocus.trim()}”.`
    : '';

  const userPrompt = [
    `Khoảng thời gian bản tin: **${win.timeframe.label}** (từ ${win.startFormatted} đến ${win.endFormatted}, UTC+7).`,
    `Đã chọn lọc ${includedCount}/${feedData.totalArticles} bài tiêu biểu nhất theo khung thời gian.`,
    focusNote,
    '',
    'Dữ liệu bài viết thu thập được:',
    sections.join('\n\n'),
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt, timeWindow: win };
}

function mapApiError(status, message, model) {
  const lower = (message || '').toLowerCase();
  if (lower.includes('billing') || lower.includes('paid tier')) {
    return `Model "${model}" hoặc tính năng bạn chọn yêu cầu bật Billing. Hãy mở Cài đặt → giữ chế độ "Quét tin miễn phí (RSS/HN) + Gemini Free Key" và chọn model dòng Flash (vd: gemini-3.8-flash / gemini-2.5-flash), hoặc chuyển sang "Antigravity Pro trên máy".`;
  }
  if (status === 400 && (lower.includes('api key') || lower.includes('invalid'))) {
    return 'API Key không hợp lệ. Vui lòng kiểm tra lại key trong Cài đặt.';
  }
  if (status === 401 || status === 403) {
    return 'API Key bị từ chối hoặc không đủ quyền. Hãy kiểm tra lại key tại Google AI Studio.';
  }
  if (status === 404 || lower.includes('not found') || lower.includes('is not supported')) {
    return `Model "${model}" hiện không khả dụng hoặc không hỗ trợ Free Tier. Hãy mở Cài đặt → bấm "Tải danh sách model mới nhất" để chọn model dòng Flash.`;
  }
  if (status === 429 || lower.includes('quota') || lower.includes('rate limit')) {
    return `Model "${model}" vừa chạm giới hạn Free Tier (429). Hãy đợi vài chục giây, đổi sang model dòng Flash khác trong Cài đặt, hoặc chuyển sang chế độ "Antigravity Pro trên máy" (0đ).`;
  }
  return message || `Lỗi gọi Gemini API (HTTP ${status}).`;
}

export async function fetchAvailableModels(apiKey) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Vui lòng nhập Gemini API Key trước khi tải danh sách model.');
  }

  const res = await fetch(`${API_BASE}/models?key=${encodeURIComponent(trimmedKey)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(mapApiError(res.status, data?.error?.message, 'models'));
  }

  const models = Array.isArray(data.models) ? data.models : [];
  const filtered = models
    .filter((m) => {
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      const name = (m.name || '').replace(/^models\//, '');
      return (
        methods.includes('generateContent') &&
        name.startsWith('gemini-') &&
        !name.includes('embedding') &&
        !name.includes('tts') &&
        !name.includes('live') &&
        !name.includes('image')
      );
    })
    .map((m) => m.name.replace(/^models\//, ''));

  filtered.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return filtered;
}

export async function fetchFostaAvailableModels(apiKey, baseUrl = DEFAULT_FOSTA_BASE_URL) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Vui lòng nhập Fosta API Key (sk-…) trước khi tải danh sách model.');
  }

  const res = await fetch('./api/fosta-models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: trimmedKey,
      baseUrl: (baseUrl || '').trim() || DEFAULT_FOSTA_BASE_URL,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        'Không kết nối được proxy Fosta (/api/fosta-models). Hãy mở ứng dụng qua AI News trên Windows hoặc máy chủ nội bộ.'
      );
    }
    throw new Error(data?.error || `Lỗi tải danh sách model Fosta (HTTP ${res.status}).`);
  }

  return Array.isArray(data?.models) ? data.models : [];
}

export async function fetchFostaUsage(apiKey, baseUrl = DEFAULT_FOSTA_BASE_URL) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Vui lòng nhập Fosta API Key (sk-…) trước khi kiểm tra số dư.');
  }

  const res = await fetch('./api/fosta-usage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: trimmedKey,
      baseUrl: (baseUrl || '').trim() || DEFAULT_FOSTA_BASE_URL,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        'Không kết nối được proxy kiểm tra số dư (/api/fosta-usage). Hãy mở ứng dụng qua AI News trên Windows hoặc máy chủ nội bộ.'
      );
    }
    throw new Error(data?.error || `Lỗi kiểm tra số dư Fosta (HTTP ${res.status}).`);
  }

  return String(data?.usageText || '').trim();
}

async function fetchFeedPayload({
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
  forceRefresh = false,
  signal,
}) {
  const feedRes = await fetch('./api/feeds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
    signal,
  });

  const feedData = await feedRes.json().catch(() => ({}));
  if (!feedRes.ok) {
    throw new Error(
      feedData?.error ||
        'Không thể lấy nguồn tin từ máy chủ. Hãy chạy qua AI News trên Windows hoặc deploy kèm Netlify Function.'
    );
  }
  return feedData;
}

async function generateBriefingViaRssFosta({
  fostaApiKey,
  fostaBaseUrl,
  fostaModel,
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
  forceRefresh = false,
  onStage = null,
  signal,
}) {
  const trimmedKey = (fostaApiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('MISSING_FOSTA_API_KEY');
  }

  const cleanModel = (fostaModel || '').trim() || 'gpt-6.2-sol';
  const cleanBaseUrl = (fostaBaseUrl || '').trim() || DEFAULT_FOSTA_BASE_URL;

  if (typeof onStage === 'function') {
    onStage({
      stage: 'feeds',
      label: forceRefresh
        ? 'Đang quét mới nguồn tin RSS/HN/X…'
        : 'Đang nạp nguồn tin RSS/HN/X (ưu tiên cache 10 phút)…',
    });
  }

  const feedData = await fetchFeedPayload({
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
    signal,
  });

  if (typeof onStage === 'function') {
    onStage({
      stage: 'synthesizing',
      label: feedData?.cacheInfo?.hit
        ? `Nạp nhanh ${feedData.totalArticles} bài từ cache. Đang tóm tắt bằng ${cleanModel}…`
        : `Đã thu thập ${feedData?.totalArticles || 0} bài. Đang tóm tắt bằng ${cleanModel}…`,
      cacheInfo: feedData?.cacheInfo || null,
    });
  }

  if (!feedData.totalArticles || feedData.totalArticles === 0) {
    const win = computeTimeWindow(timeframeId, customTimeframe);
    return {
      id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isDemo: false,
      createdAt: new Date().toISOString(),
      timeframeId: win.timeframe.id,
      timeframeLabel: win.timeframe.label,
      model: `${cleanModel} (Fosta + RSS/X)`,
      topicLabels: topics.map((t) => t.label),
      handlesUsed: includeHandles ? [...handles] : [],
      customFocus: customFocus.trim(),
      searchQueries: feedData.queriesUsed || [],
      sourceStats: feedData.sourceStats || {},
      xPosts: feedData.xPosts || [],
      sources: [],
      markdown: `Không tìm thấy bài viết mới nào từ các gói nguồn tin đã bật trong **${win.timeframe.label}** cho các chủ đề đã chọn. Bạn hãy thử bật thêm gói nguồn tin, mở rộng khoảng thời gian, hoặc chuyển sang chế độ **Antigravity Pro trên máy**.`,
    };
  }

  const { systemInstruction, userPrompt, timeWindow } = buildFeedSummaryPrompt({
    feedData,
    customFocus,
    timeframeId,
    customTimeframe,
    scanDepth,
  });

  const payload = {
    apiKey: trimmedKey,
    baseUrl: cleanBaseUrl,
    model: cleanModel,
    systemInstruction,
    userPrompt,
    maxTokens: scanDepth === 'standard' ? 4096 : 8192,
  };
  if (!cleanModel.toLowerCase().startsWith('gpt-')) {
    payload.temperature = 0.2;
  }

  const res = await fetch('./api/fosta-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        'Chế độ Codex API Fosta cần chạy qua máy chủ AI News nội bộ (hoặc Netlify Function) để vượt giới hạn CORS.'
      );
    }
    throw new Error(data?.error || `Lỗi gọi Codex API Fosta (HTTP ${res.status}).`);
  }

  const markdown = String(data?.markdown || '').trim();
  if (!markdown) {
    throw new Error(`Model “${cleanModel}” trên Fosta trả về nội dung trống. Vui lòng thử lại.`);
  }

  return {
    id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isDemo: false,
    createdAt: new Date().toISOString(),
    timeframeId: timeWindow.timeframe.id,
    timeframeLabel: timeWindow.timeframe.label,
    model: `${cleanModel} (Fosta + RSS/X)`,
    topicLabels: topics.map((t) => t.label),
    handlesUsed: includeHandles ? [...handles] : [],
    customFocus: customFocus.trim(),
    searchQueries: feedData.queriesUsed || [],
    sourceStats: feedData.sourceStats || {},
    cacheInfo: feedData.cacheInfo || null,
    xPosts: feedData.xPosts || [],
    sources: feedData.allSources || [],
    markdown,
  };
}

async function generateBriefingViaRssGemini({
  apiKey,
  model,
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
  forceRefresh = false,
  onStage = null,
  signal,
}) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('MISSING_API_KEY');
  }

  if (typeof onStage === 'function') {
    onStage({
      stage: 'feeds',
      label: forceRefresh
        ? 'Đang quét mới nguồn tin RSS/HN/X…'
        : 'Đang nạp nguồn tin RSS/HN/X (ưu tiên cache 10 phút)…',
    });
  }

  const feedData = await fetchFeedPayload({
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
    signal,
  });

  if (typeof onStage === 'function') {
    onStage({
      stage: 'synthesizing',
      label: feedData?.cacheInfo?.hit
        ? `Nạp nhanh ${feedData.totalArticles} bài từ cache. Đang tóm tắt bằng ${model}…`
        : `Đã thu thập ${feedData?.totalArticles || 0} bài. Đang tóm tắt bằng ${model}…`,
      cacheInfo: feedData?.cacheInfo || null,
    });
  }

  if (!feedData.totalArticles || feedData.totalArticles === 0) {
    const win = computeTimeWindow(timeframeId, customTimeframe);
    return {
      id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isDemo: false,
      createdAt: new Date().toISOString(),
      timeframeId: win.timeframe.id,
      timeframeLabel: win.timeframe.label,
      model: `${model} + RSS/X`,
      topicLabels: topics.map((t) => t.label),
      handlesUsed: includeHandles ? [...handles] : [],
      customFocus: customFocus.trim(),
      searchQueries: feedData.queriesUsed || [],
      sourceStats: feedData.sourceStats || {},
      xPosts: feedData.xPosts || [],
      sources: [],
      markdown: `Không tìm thấy bài viết mới nào từ các gói nguồn tin đã bật trong **${win.timeframe.label}** cho các chủ đề đã chọn. Bạn hãy thử bật thêm gói nguồn tin, mở rộng khoảng thời gian, hoặc chuyển sang chế độ **Antigravity Pro trên máy**.`,
    };
  }

  const { systemInstruction, userPrompt, timeWindow } = buildFeedSummaryPrompt({
    feedData,
    customFocus,
    timeframeId,
    customTimeframe,
    scanDepth,
  });

  const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
  const body = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 8192 },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(mapApiError(res.status, data?.error?.message, model));
  }

  const candidate = data?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const markdown = parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('\n')
    .trim();

  if (!markdown) {
    throw new Error('Gemini trả về phản hồi trống. Vui lòng thử lại hoặc đổi model Flash khác.');
  }

  return {
    id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isDemo: false,
    createdAt: new Date().toISOString(),
    timeframeId: timeWindow.timeframe.id,
    timeframeLabel: timeWindow.timeframe.label,
    model: `${model} + RSS/X (0đ)`,
    topicLabels: topics.map((t) => t.label),
    handlesUsed: includeHandles ? [...handles] : [],
    customFocus: customFocus.trim(),
    searchQueries: feedData.queriesUsed || [],
    sourceStats: feedData.sourceStats || {},
    cacheInfo: feedData.cacheInfo || null,
    xPosts: feedData.xPosts || [],
    sources: feedData.allSources || [],
    markdown,
  };
}

async function parseSseStream(res, handlers = {}) {
  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi trực tiếp (SSE).');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let dataLines = [];

  const dispatch = () => {
    if (dataLines.length === 0) {
      currentEvent = 'message';
      return;
    }
    const rawData = dataLines.join('\n');
    let parsed = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // keep raw string
    }
    const fn = handlers[currentEvent];
    if (typeof fn === 'function') fn(parsed);
    currentEvent = 'message';
    dataLines = [];
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (line === '') {
        dispatch();
        continue;
      }
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim() || 'message';
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
  }
  if (buffer.trim()) {
    if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trimStart());
  }
  dispatch();
}

async function generateBriefingViaAgyCli({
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
  forceRefresh = false,
  onStage = null,
  onDelta = null,
  onQuery = null,
  signal,
}) {
  const win = computeTimeWindow(timeframeId, customTimeframe);
  const reqBody = JSON.stringify({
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
  });

  const streamRes = await fetch('./api/agy-briefing-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: reqBody,
    signal,
  });

  if (streamRes.ok && (streamRes.headers.get('content-type') || '').includes('text/event-stream')) {
    let donePayload = null;
    let streamError = '';
    await parseSseStream(streamRes, {
      stage: (d) => onStage?.(d),
      query: (d) => d?.query && onQuery?.(d.query),
      delta: (d) => d?.delta && onDelta?.(d.delta),
      done: (d) => {
        donePayload = d;
      },
      error: (d) => {
        streamError = d?.error || 'Lỗi khi chạy Antigravity Pro.';
      },
    });
    if (streamError) throw new Error(streamError);
    if (!donePayload?.markdown) {
      throw new Error('Luồng tổng hợp Antigravity kết thúc nhưng không có nội dung.');
    }
    return {
      id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isDemo: false,
      createdAt: new Date().toISOString(),
      timeframeId: win.timeframe.id,
      timeframeLabel: win.timeframe.label,
      model: donePayload.model || 'antigravity-pro (gemini-helium-medium)',
      topicLabels: topics.map((t) => t.label),
      handlesUsed: includeHandles ? [...handles] : [],
      customFocus: customFocus.trim(),
      searchQueries: donePayload.searchQueries || ['Antigravity Pro (Helium Medium)'],
      sourceStats: donePayload.sourceStats || {},
      cacheInfo: donePayload.cacheInfo || null,
      xPosts: donePayload.xPosts || [],
      sources: Array.isArray(donePayload.sources) ? donePayload.sources : [],
      markdown: donePayload.markdown,
    };
  }

  // Fallback to legacy non-streaming endpoint if 404
  const res = await fetch('./api/agy-briefing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: reqBody,
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error || 'Không thể chạy Antigravity Pro từ máy chủ nội bộ.'
    );
  }

  return {
    id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isDemo: false,
    createdAt: new Date().toISOString(),
    timeframeId: win.timeframe.id,
    timeframeLabel: win.timeframe.label,
    model: data.model || 'antigravity-pro (gemini-helium-medium)',
    topicLabels: topics.map((t) => t.label),
    handlesUsed: includeHandles ? [...handles] : [],
    customFocus: customFocus.trim(),
    searchQueries: data.searchQueries || ['Antigravity Pro (Helium Medium)'],
    sourceStats: data.sourceStats || {},
    xPosts: data.xPosts || [],
    sources: Array.isArray(data.sources) ? data.sources : [],
    markdown: data.markdown,
  };
}

async function generateBriefingViaGrounding({
  apiKey,
  model,
  topics,
  handles,
  includeHandles,
  customFocus,
  timeframeId,
  customTimeframe,
  scanDepth,
  signal,
}) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('MISSING_API_KEY');
  }

  const { systemInstruction, userPrompt, timeWindow } = buildGroundingPrompt({
    topics,
    handles,
    includeHandles,
    customFocus,
    timeframeId,
    customTimeframe,
    scanDepth,
  });

  const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const body = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 8192 },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(mapApiError(res.status, data?.error?.message, model));
  }

  const candidate = data?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const markdown = parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('\n')
    .trim();

  if (!markdown) {
    const finishReason = candidate?.finishReason;
    throw new Error(
      finishReason
        ? `Gemini không trả về nội dung (finishReason: ${finishReason}). Vui lòng thử lại.`
        : 'Gemini trả về phản hồi trống. Vui lòng thử lại.'
    );
  }

  const grounding = candidate?.groundingMetadata || {};
  const chunks = Array.isArray(grounding.groundingChunks)
    ? grounding.groundingChunks
    : [];

  const sources = [];
  const seenUrls = new Set();

  // Prioritize URLs directly cited in the generated markdown so per-item enrichment covers every bullet
  const mdLinkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let mdLinkMatch;
  while ((mdLinkMatch = mdLinkRe.exec(markdown)) !== null) {
    const label = mdLinkMatch[1].trim();
    const rawUri = mdLinkMatch[2].trim();
    if (!rawUri || seenUrls.has(rawUri)) continue;
    try {
      const parsed = new URL(rawUri);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      seenUrls.add(parsed.href);
      sources.push({
        title: label || parsed.hostname,
        uri: parsed.href,
      });
    } catch {
      // skip invalid url
    }
  }

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (!uri || seenUrls.has(uri)) continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      seenUrls.add(uri);
      sources.push({
        title: title && title.trim() ? title.trim() : parsed.hostname,
        uri: parsed.href,
      });
    } catch {
      // skip invalid url
    }
  }

  let enrichedSources = sources;
  if (sources.length > 0) {
    try {
      const enrichRes = await fetch('./api/enrich-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources: sources.slice(0, 24) }),
        signal,
      });
      if (enrichRes.ok) {
        const enrichData = await enrichRes.json().catch(() => null);
        if (Array.isArray(enrichData?.sources)) {
          enrichedSources = [...enrichData.sources, ...sources.slice(24)];
        }
      }
    } catch {
      // Optional local enrichment; silently keep original sources if unavailable
    }
  }

  const searchQueries = Array.isArray(grounding.webSearchQueries)
    ? grounding.webSearchQueries.filter((q) => typeof q === 'string' && q.trim())
    : [];

  return {
    id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isDemo: false,
    createdAt: new Date().toISOString(),
    timeframeId: timeWindow.timeframe.id,
    timeframeLabel: timeWindow.timeframe.label,
    model,
    topicLabels: topics.map((t) => t.label),
    handlesUsed: includeHandles ? [...handles] : [],
    customFocus: customFocus.trim(),
    searchQueries,
    sources: enrichedSources,
    markdown,
  };
}

export async function generateBriefing(options) {
  if (!options?.topics || options.topics.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 chủ đề để AI tìm tin.');
  }

  const scanDepth = options.scanDepth === 'standard' ? 'standard' : 'deep';
  const result = await generateBriefingViaAgyCli(options);
  return { ...result, scanDepth };
}

export async function askAgyAboutStory({
  question,
  storyText,
  storyTitle = '',
  sectionTitle = '',
  storyUrls = [],
  briefingTitle = '',
  timeframeLabel = '',
  history = [],
  signal = null,
}) {
  const res = await fetch('./api/agy-ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      storyText,
      storyTitle,
      sectionTitle,
      storyUrls,
      briefingTitle,
      timeframeLabel,
      history,
    }),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error('Máy chủ cục bộ chưa hỗ trợ hỏi đáp Antigravity. Hãy mở qua preview_server.mjs.');
    }
    if (res.status === 503) {
      throw new Error(data?.error || 'Không tìm thấy Antigravity CLI trên máy này.');
    }
    throw new Error(data?.error || `Không thể gửi câu hỏi tới Antigravity (HTTP ${res.status}).`);
  }

  return {
    answer: data.answer || '',
    sources: Array.isArray(data.sources) ? data.sources : [],
    searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
    model: data.model || 'antigravity-pro',
    engine: 'antigravity',
    usedFullArticle: Boolean(data.usedFullArticle),
  };
}

export async function askStoryDeepStream({
  question,
  storyText,
  storyTitle = '',
  sectionTitle = '',
  storyUrls = [],
  briefingTitle = '',
  timeframeLabel = '',
  history = [],
  includeFullArticle = true,
  fallbackProvider = null,
  onStage = null,
  onArticle = null,
  onDelta = null,
  onQuery = null,
  signal = null,
}) {
  const bodyPayload = {
    question,
    storyText,
    storyTitle,
    sectionTitle,
    storyUrls,
    briefingTitle,
    timeframeLabel,
    history,
    includeFullArticle: includeFullArticle !== false,
    fallbackProvider,
  };

  let res;
  try {
    res = await fetch('./api/agy-ask-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    res = null;
  }

  if (res && res.ok && (res.headers.get('content-type') || '').includes('text/event-stream')) {
    let donePayload = null;
    let streamError = '';
    await parseSseStream(res, {
      stage: (d) => onStage?.(d),
      article: (d) => onArticle?.(d),
      query: (d) => d?.query && onQuery?.(d.query),
      delta: (d) => d?.delta && onDelta?.(d.delta),
      done: (d) => {
        donePayload = d;
      },
      error: (d) => {
        streamError = d?.error || 'Không thể nhận phản hồi từ Antigravity.';
      },
    });
    if (streamError) throw new Error(streamError);
    if (!donePayload?.answer) {
      throw new Error('Luồng phản hồi kết thúc nhưng không có nội dung trả lời.');
    }
    return donePayload;
  }

  if (res && res.status !== 404) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error || `Không thể gửi câu hỏi (HTTP ${res.status}).`);
  }

  throw new Error('Không tìm thấy Antigravity trên máy này. AI News yêu cầu máy đã cài và đăng nhập Antigravity.');
}

export async function searchArchiveOnServer(query) {
  const res = await fetch(`./api/store/search?q=${encodeURIComponent(String(query || '').trim())}`, {
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return res.json();
}

export async function importArchiveBackupOnServer(payload) {
  const res = await fetch('./api/store/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Không thể nhập tệp sao lưu JSON.');
  }
  return data;
}
