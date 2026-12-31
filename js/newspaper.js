function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeImageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (/^\.\/icons\/[a-z0-9._-]+\.(?:svg|png|jpe?g|webp)$/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

function extractHost(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function formatVnDateParts(isoStr) {
  const date = isoStr ? new Date(isoStr) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const fullFmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const shortDateFmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const weekdayLong = fullFmt.format(validDate);
  const capitalized = weekdayLong.charAt(0).toUpperCase() + weekdayLong.slice(1);
  return {
    fullDate: capitalized,
    shortDate: shortDateFmt.format(validDate),
    time: timeFmt.format(validDate),
  };
}

function renderInlineNewspaper(rawText, collectedImages) {
  const escaped = escapeHtml(rawText);
  const tokens = [];

  let out = escaped.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000NP${tokens.length}\u0000`;
    tokens.push(`<code class="np-code">${code}</code>`);
    return token;
  });

  // Linked markdown image [![alt](img)](link)
  out = out.replace(/\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/g, (_, alt, imgUrl, linkUrl) => {
    const safeImg = sanitizeImageUrl(imgUrl.replace(/&amp;/g, '&'));
    if (!safeImg) return alt;
    collectedImages.add(safeImg);
    const safeLink = sanitizeHttpUrl(linkUrl.replace(/&amp;/g, '&'));
    const imgTag = `<img src="${escapeHtml(safeImg)}" alt="${alt.trim()}" class="np-img" loading="eager" referrerpolicy="no-referrer" />`;
    const media = safeLink
      ? `<a href="${escapeHtml(safeLink)}" class="np-img-link">${imgTag}</a>`
      : imgTag;
    const cap = alt.trim() ? `<span class="np-figcaption">${alt.trim()}</span>` : '';
    const token = `\u0000NP${tokens.length}\u0000`;
    tokens.push(`<span class="np-inline-figure">${media}${cap}</span>`);
    return token;
  });

  // Inline markdown image ![alt](img)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, imgUrl) => {
    const safeImg = sanitizeImageUrl(imgUrl.replace(/&amp;/g, '&'));
    if (!safeImg) return alt;
    collectedImages.add(safeImg);
    const cap = alt.trim() ? `<span class="np-figcaption">${alt.trim()}</span>` : '';
    const token = `\u0000NP${tokens.length}\u0000`;
    tokens.push(
      `<span class="np-inline-figure"><img src="${escapeHtml(safeImg)}" alt="${alt.trim()}" class="np-img" loading="eager" referrerpolicy="no-referrer" />${cap}</span>`
    );
    return token;
  });

  // Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const safeUrl = sanitizeHttpUrl(url.replace(/&amp;/g, '&'));
    if (!safeUrl) return label;
    const token = `\u0000NP${tokens.length}\u0000`;
    tokens.push(`<a href="${escapeHtml(safeUrl)}" class="np-link">${label}</a>`);
    return token;
  });

  // Bare URLs
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (match, prefix, url) => {
    const safeUrl = sanitizeHttpUrl(url.replace(/&amp;/g, '&'));
    if (!safeUrl) return match;
    const host = extractHost(safeUrl) || url;
    const token = `\u0000NP${tokens.length}\u0000`;
    tokens.push(`<a href="${escapeHtml(safeUrl)}" class="np-link">${escapeHtml(host)}</a>`);
    return `${prefix}${token}`;
  });

  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(>])\*([^*\n]+)\*(?=[\s).,!?:;<]|$)/g, '$1<em>$2</em>');

  out = out.replace(/\u0000NP(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
  return out;
}

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'ref',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
]);

function normalizeSourceUrl(rawUrl) {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    const u = new URL(safe);
    u.hash = '';
    for (const k of Array.from(u.searchParams.keys())) {
      if (TRACKING_PARAMS.has(k.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = u.pathname.replace(/\/+$/, '') || '';
    const qs = u.searchParams.toString();
    return `${host}${pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return safe.toLowerCase();
  }
}

function buildNewspaperSourceLookup(sources) {
  const byRawUrl = new Map();
  const byNormUrl = new Map();
  if (!Array.isArray(sources)) return { byRawUrl, byNormUrl };
  for (const src of sources) {
    const imgUrl = sanitizeImageUrl(src?.imageUrl);
    const rawUri = String(src?.uri || '').trim();
    if (!imgUrl || !rawUri) continue;
    const entry = {
      imageUrl: imgUrl,
      title: String(src?.title || '').trim(),
      uri: sanitizeHttpUrl(rawUri) || rawUri,
      host: extractHost(rawUri),
    };
    byRawUrl.set(rawUri, entry);
    const norm = normalizeSourceUrl(rawUri);
    if (norm && !byNormUrl.has(norm)) {
      byNormUrl.set(norm, entry);
    }
  }
  return { byRawUrl, byNormUrl };
}

function extractBulletLinks(rawLine) {
  const urls = [];
  const mdRe = /\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g;
  let m;
  while ((m = mdRe.exec(rawLine)) !== null) {
    urls.push(m[1].replace(/&amp;/g, '&'));
  }
  const bareRe = /https?:\/\/[^\s<)]+/g;
  while ((m = bareRe.exec(rawLine)) !== null) {
    urls.push(m[0].replace(/&amp;/g, '&'));
  }
  return urls;
}

function parseNewspaperImgLine(trimmedLine) {
  const linked = trimmedLine.match(/^(?:[-*+]\s+)?\[!\[(.*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)$/);
  if (linked) {
    return { altRaw: linked[1].trim(), imgRaw: linked[2].replace(/&amp;/g, '&'), linkRaw: linked[3].replace(/&amp;/g, '&') };
  }
  const plain = trimmedLine.match(/^(?:[-*+]\s+)?!\[(.*)\]\(([^)\s]+)\)$/);
  if (plain) {
    return { altRaw: plain[1].trim(), imgRaw: plain[2].replace(/&amp;/g, '&'), linkRaw: '' };
  }
  return null;
}

function buildFigureBlock(altRaw, imgRaw, linkRaw, collectedImages) {
  const safeImg = sanitizeImageUrl(imgRaw);
  if (!safeImg) return '';
  collectedImages.add(safeImg);
  const alt = escapeHtml(altRaw.trim());
  const safeLink = linkRaw ? sanitizeHttpUrl(linkRaw) : null;
  const imgTag = `<img src="${escapeHtml(safeImg)}" alt="${alt}" class="np-img" loading="eager" referrerpolicy="no-referrer" />`;
  const media = safeLink ? `<a href="${escapeHtml(safeLink)}" class="np-img-link">${imgTag}</a>` : imgTag;
  const caption = alt ? `<figcaption class="np-figcaption">${alt}</figcaption>` : '';
  return `<figure class="np-figure">${media}${caption}</figure>`;
}

function decomposeStoryMarkdown(rawItemText) {
  let working = String(rawItemText || '').trim();
  const citations = [];

  // Peel only trailing markdown citations (including parenthesized links or trailing chains)
  const trailingCiteRe =
    /(?:[\s·,;—–\-|/]*)\(?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\)?\.?\s*$/;
  while (true) {
    const m = working.match(trailingCiteRe);
    if (!m) break;
    // Skip inline markdown image links [![...](...)](...)
    const matchStart = m.index ?? 0;
    const prefixCheck = working.slice(0, matchStart);
    if (prefixCheck.endsWith('!')) break;
    const label = m[1].trim();
    const rawUrl = m[2].replace(/&amp;/g, '&').trim();
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!safeUrl || !label || label.startsWith('![')) break;
    citations.unshift({
      label,
      url: safeUrl,
      host: extractHost(safeUrl),
    });
    working = working.slice(0, matchStart).trimEnd();
  }
  if (citations.length > 0) {
    working = working.replace(/[\s·,;—–\-|/]+$/, '').trim();
  }

  // Extract optional leading date badge: [DD/MM], (DD/MM), [DD/MM/YYYY], (DD/MM/YYYY)
  let dateBadge = '';
  const leadDateRe = /^(?:\[(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\]|\((\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\))\s*[:\-–—]?\s*/;
  const leadDateMatch = working.match(leadDateRe);
  if (leadDateMatch) {
    dateBadge = (leadDateMatch[1] || leadDateMatch[2] || '').trim();
    working = working.slice(leadDateMatch[0].length).trim();
  }

  // Split leading bold headline: **Headline:** Summary or **Headline**: Summary / **Headline** — Summary
  let headline = '';
  let summary = working;
  const boldHeadRe = /^\*\*([^*\n]+?)\*\*\s*(?:[:\-–—]\s*)?([\s\S]*)$/;
  const boldMatch = working.match(boldHeadRe);
  if (boldMatch) {
    let rawHead = boldMatch[1].trim();
    const rest = (boldMatch[2] || '').trim();
    const trailingColonInHead = rawHead.endsWith(':');
    if (trailingColonInHead) {
      rawHead = rawHead.slice(0, -1).trim();
    }
    if (rawHead.length > 0 && rawHead.length <= 180 && rest.length > 0) {
      headline = rawHead;
      summary = rest;
      if (!dateBadge) {
        const headStartDate = headline.match(
          /^(?:\[(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\]|\((\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\))\s*[:\-–—]?\s*/
        );
        const headEndDate = !headStartDate
          ? headline.match(
              /\s*(?:\[(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\]|\((\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\))$/
            )
          : null;
        if (headStartDate) {
          dateBadge = (headStartDate[1] || headStartDate[2] || '').trim();
          headline = headline.slice(headStartDate[0].length).trim();
        } else if (headEndDate) {
          dateBadge = (headEndDate[1] || headEndDate[2] || '').trim();
          headline = headline.slice(0, headEndDate.index).trim();
        }
      }
    }
  }

  return { headline, dateBadge, summary, citations };
}

function parseMarkdownIntoNewspaper(markdown, isDemo, sources = []) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const sourceLookup = buildNewspaperSourceLookup(sources);
  const collectedImages = new Set();
  const leadQuotes = [];
  const sections = [];
  let currentSection = null;
  let seenFirstHeading = false;
  let totalStories = 0;

  const ensureSection = () => {
    if (!currentSection) {
      currentSection = { title: '', blocks: [], storyCount: 0 };
      sections.push(currentSection);
    }
    return currentSection;
  };

  let paragraphBuf = [];
  const flushParagraph = () => {
    if (paragraphBuf.length === 0) return;
    const text = paragraphBuf.join(' ').trim();
    paragraphBuf = [];
    if (!text) return;
    ensureSection().blocks.push(`<p class="np-para">${renderInlineNewspaper(text, collectedImages)}</p>`);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    if (/^---+$/.test(line) || /^\*\*\*+$/.test(line)) {
      flushParagraph();
      continue;
    }

    // Standalone image (if not already attached to a bullet)
    const standaloneImg = parseNewspaperImgLine(line);
    if (standaloneImg) {
      flushParagraph();
      const safeStandalone = sanitizeImageUrl(standaloneImg.imgRaw);
      if (safeStandalone && !collectedImages.has(safeStandalone)) {
        const fig = buildFigureBlock(
          standaloneImg.altRaw,
          safeStandalone,
          standaloneImg.linkRaw || null,
          collectedImages
        );
        if (fig) ensureSection().blocks.push(fig);
      }
      continue;
    }

    // Section heading (## or #)
    const h2Match = line.match(/^#{1,2}\s+(.+)$/);
    if (h2Match) {
      flushParagraph();
      seenFirstHeading = true;
      currentSection = {
        title: h2Match[1].trim(),
        blocks: [],
        storyCount: 0,
      };
      sections.push(currentSection);
      continue;
    }

    // Subheading (### or ####)
    const h3Match = line.match(/^#{3,4}\s+(.+)$/);
    if (h3Match) {
      flushParagraph();
      ensureSection().blocks.push(
        `<h3 class="np-subhead">${renderInlineNewspaper(h3Match[1].trim(), collectedImages)}</h3>`
      );
      continue;
    }

    // Blockquote
    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      const qText = quoteMatch[1].trim();
      if (!seenFirstHeading) {
        if (qText) leadQuotes.push(qText);
      } else if (qText) {
        ensureSection().blocks.push(
          `<blockquote class="np-quote">${renderInlineNewspaper(qText, collectedImages)}</blockquote>`
        );
      }
      continue;
    }

    // Bullet / numbered story item with per-story image pairing & auto-binding
    const itemMatch = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (itemMatch) {
      flushParagraph();
      const itemText = itemMatch[1].trim();
      const links = extractBulletLinks(line);
      let storyMedia = null;

      let lookIdx = i + 1;
      if (lookIdx < lines.length && !lines[lookIdx].trim()) lookIdx += 1;
      if (lookIdx < lines.length) {
        const nextImg = parseNewspaperImgLine(lines[lookIdx].trim());
        if (nextImg) {
          i = lookIdx;
          const safeExplicit = sanitizeImageUrl(nextImg.imgRaw);
          if (safeExplicit && !collectedImages.has(safeExplicit)) {
            collectedImages.add(safeExplicit);
            const linkUrl = nextImg.linkRaw || links[0] || '';
            storyMedia = {
              imageUrl: safeExplicit,
              linkUrl,
              host: extractHost(linkUrl),
              caption: nextImg.altRaw,
            };
          }
        }
      }

      if (!storyMedia) {
        for (const candidateUrl of links) {
          const matched =
            sourceLookup.byRawUrl.get(candidateUrl) ||
            sourceLookup.byNormUrl.get(normalizeSourceUrl(candidateUrl));
          if (matched && matched.imageUrl && !collectedImages.has(matched.imageUrl)) {
            collectedImages.add(matched.imageUrl);
            storyMedia = {
              imageUrl: matched.imageUrl,
              linkUrl: matched.uri || candidateUrl,
              host: matched.host || extractHost(candidateUrl),
              caption: matched.host ? `Nguồn: ${matched.host}` : matched.title,
            };
            break;
          }
        }
      }

      const sec = ensureSection();
      sec.storyCount += 1;
      totalStories += 1;

      const { headline, dateBadge, summary, citations } = decomposeStoryMarkdown(itemText);

      const kickerHtml = dateBadge
        ? `<div class="np-story-kicker"><span class="np-story-date">${escapeHtml(dateBadge)}</span></div>`
        : '';
      const headlineHtml = headline
        ? `<h3 class="np-story-title">${renderInlineNewspaper(headline, collectedImages)}</h3>`
        : '';
      const summaryHtml = summary
        ? `<p class="np-story-summary">${renderInlineNewspaper(summary, collectedImages)}</p>`
        : '';
      const citationsHtml =
        citations.length > 0
          ? `<div class="np-story-sources">${citations
              .map((cite) => {
                const showHost =
                  cite.host && !cite.label.toLowerCase().includes(cite.host.toLowerCase());
                const hostSpan = showHost
                  ? `<span class="np-cite-host">${escapeHtml(cite.host)}</span>`
                  : '';
                return `<a href="${escapeHtml(cite.url)}" class="np-cite-pill"><span class="np-cite-arrow" aria-hidden="true">&#8599;</span><span class="np-cite-label">${escapeHtml(cite.label)}</span>${hostSpan}</a>`;
              })
              .join('')}</div>`
          : '';
      const bodyHtml = `${kickerHtml}${headlineHtml}${summaryHtml}${citationsHtml}`;

      if (!storyMedia) {
        sec.blocks.push(`<article class="np-story">${bodyHtml}</article>`);
      } else {
        const safeLink = storyMedia.linkUrl ? sanitizeHttpUrl(storyMedia.linkUrl) : null;
        const altEsc = escapeHtml(storyMedia.caption || storyMedia.host || 'Ảnh minh họa');
        const imgTag = `<img src="${escapeHtml(storyMedia.imageUrl)}" alt="${altEsc}" class="np-story-img" loading="eager" referrerpolicy="no-referrer" />`;
        const wrapped = safeLink
          ? `<a href="${escapeHtml(safeLink)}" class="np-img-link">${imgTag}</a>`
          : imgTag;
        const capHtml = storyMedia.caption
          ? `<figcaption class="np-story-caption">${escapeHtml(storyMedia.caption)}</figcaption>`
          : '';
        sec.blocks.push(
          `<article class="np-story np-story--with-media"><div class="np-story-body">${bodyHtml}</div><figure class="np-story-media"><div class="np-story-frame">${wrapped}</div>${capHtml}</figure></article>`
        );
      }
      continue;
    }

    paragraphBuf.push(line);
  }
  flushParagraph();

  let deckHtml = '';
  if (leadQuotes.length > 0) {
    const joined = leadQuotes.join(' ');
    const deckContent =
      isDemo && /Bản tin mẫu \(Demo\)/i.test(joined)
        ? 'Bản tin xem trước minh họa bố cục đọc tin của <strong>AI News</strong> cho các chuyển động nổi bật về Trí tuệ Nhân tạo, Bán dẫn và Công nghệ.'
        : renderInlineNewspaper(joined, collectedImages);
    deckHtml = `<aside class="np-deck"><div class="np-deck-label">Tóm lược ấn phẩm</div><div class="np-deck-body">${deckContent}</div></aside>`;
  }

  return { deckHtml, sections, collectedImages, totalStories };
}

function buildLeadPhotoFeature(sources, inlineImages) {
  const candidates = [];
  const seenImgs = new Set();

  for (const src of sources) {
    if (candidates.length >= 2) break;
    const safeImg = sanitizeImageUrl(src?.imageUrl);
    if (!safeImg || inlineImages.has(safeImg) || seenImgs.has(safeImg)) continue;
    seenImgs.add(safeImg);
    candidates.push({
      imageUrl: safeImg,
      title: String(src.title || '').trim(),
      uri: sanitizeHttpUrl(src.uri) || '',
      host: extractHost(src.uri),
    });
  }

  if (candidates.length === 0) return '';

  const singleClass = candidates.length === 1 ? ' np-lead-gallery--single' : '';
  const cardsHtml = candidates
    .map((item) => {
      const captionTitle = escapeHtml(item.title || item.host || 'Ảnh minh họa nguồn tin');
      const hostNote = item.host ? ` <span class="np-lead-credit">(${escapeHtml(item.host)})</span>` : '';
      const imgTag = `<img src="${escapeHtml(item.imageUrl)}" alt="${captionTitle}" class="np-lead-img" loading="eager" referrerpolicy="no-referrer" />`;
      const media = item.uri
        ? `<a href="${escapeHtml(item.uri)}" class="np-img-link">${imgTag}</a>`
        : imgTag;
      return `
        <figure class="np-lead-item">
          <div class="np-lead-frame">${media}</div>
          <figcaption class="np-lead-caption">${captionTitle}${hostNote}</figcaption>
        </figure>`;
    })
    .join('\n');

  return `<section class="np-lead-gallery${singleClass}">${cardsHtml}</section>`;
}

function buildSourcesAppendix(sources) {
  if (!Array.isArray(sources) || sources.length === 0) return '';
  const maxShown = 40;
  const shown = sources.slice(0, maxShown);
  const extraCount = sources.length - shown.length;

  const itemsHtml = shown
    .map((src, idx) => {
      const safeUri = sanitizeHttpUrl(src?.uri);
      const title = escapeHtml(src?.title || extractHost(src?.uri) || 'Nguồn tham khảo');
      const host = escapeHtml(extractHost(src?.uri));
      const num = String(idx + 1).padStart(2, '0');
      const linkHtml = safeUri
        ? `<a href="${escapeHtml(safeUri)}" class="np-src-link">${title}</a>`
        : `<span>${title}</span>`;
      const hostHtml = host ? `<span class="np-src-host">${host}</span>` : '<span></span>';
      return `<li class="np-src-item"><span class="np-src-num">${num}</span><span class="np-src-text">${linkHtml}</span>${hostHtml}</li>`;
    })
    .join('\n');

  const extraHtml =
    extraCount > 0
      ? `<p class="np-src-more">Và ${extraCount} nguồn tham khảo bổ sung khác đã được tổng hợp trong phiên quét.</p>`
      : '';

  return `
    <section class="np-sources-appendix">
      <div class="np-section-head">
        <div class="np-section-kicker-row">
          <span class="np-section-kicker">Phụ lục tham khảo</span>
          <span class="np-section-count">${sources.length} nguồn</span>
        </div>
        <h2 class="np-appendix-title">Danh mục nguồn đối chiếu</h2>
      </div>
      <ol class="np-src-list">${itemsHtml}</ol>
      ${extraHtml}
    </section>`;
}

export function buildNewspaperHtml(briefing, { baseUrl = '' } = {}) {
  const b = briefing && typeof briefing === 'object' ? briefing : {};
  const dates = formatVnDateParts(b.createdAt);
  const timeframeLabel = b.timeframeLabel || b.timeframeId || '24 giờ qua';
  const scanLabel = b.scanDepth === 'standard' ? 'Nhanh và gọn' : 'Quét rộng và sâu';
  const sources = Array.isArray(b.sources) ? b.sources : [];
  const topicList = Array.isArray(b.topicLabels) && b.topicLabels.length > 0
    ? b.topicLabels
    : ['AI và Công nghệ'];
  const topicsPillsHtml = topicList
    .map((label) => `<span class="np-topic-pill">${escapeHtml(label)}</span>`)
    .join('\n        ');
  const editionTitle = b.isDemo
    ? 'Bản tin mẫu: Chuyển động AI và Công nghệ'
    : `Bản tin AI và Công nghệ (${timeframeLabel})`;

  const { deckHtml, sections, collectedImages, totalStories } = parseMarkdownIntoNewspaper(
    b.markdown || '',
    Boolean(b.isDemo),
    sources
  );
  const leadGalleryHtml = collectedImages.size >= 2 ? '' : buildLeadPhotoFeature(sources, collectedImages);

  const visibleSections = sections.filter((sec) => sec.title || sec.blocks.length > 0);
  let titledIdx = 0;
  const titledMeta = [];
  const sectionsHtml = visibleSections
    .map((sec) => {
      if (!sec.title) {
        return `<section class="np-section">${sec.blocks.join('\n')}</section>`;
      }
      titledIdx += 1;
      const numStr = String(titledIdx).padStart(2, '0');
      const secId = `np-sec-${titledIdx}`;
      titledMeta.push({ id: secId, num: numStr, title: sec.title });
      const countBadge =
        sec.storyCount > 0
          ? `<span class="np-section-count">${sec.storyCount} điểm tin</span>`
          : '';
      const headingHtml = `
        <div class="np-section-head">
          <div class="np-section-kicker-row">
            <span class="np-section-kicker">Chuyên mục ${numStr}</span>
            ${countBadge}
          </div>
          <h2 class="np-section-title">${escapeHtml(sec.title)}</h2>
        </div>`;
      const sectionContent =
        sec.blocks.length > 0
          ? `<div class="np-section-lead">${headingHtml}${sec.blocks[0]}</div>\n${sec.blocks.slice(1).join('\n')}`
          : headingHtml;
      return `<section class="np-section" id="${secId}">${sectionContent}</section>`;
    })
    .join('\n');

  const tocHtml =
    titledMeta.length >= 2
      ? `<nav class="np-toc" aria-label="Mục lục bản tin">
          <div class="np-toc-label">Trong số này</div>
          <div class="np-toc-list">${titledMeta
            .map(
              (item) =>
                `<a href="#${item.id}" class="np-toc-item"><span class="np-toc-num">${item.num}</span><span class="np-toc-text">${escapeHtml(item.title)}</span></a>`
            )
            .join('')}</div>
        </nav>`
      : '';

  const topicsStripHtml =
    !tocHtml && topicList.length > 0
      ? `<div class="np-topics-row">${topicsPillsHtml}</div>`
      : '';

  const scaleValue =
    titledMeta.length > 0
      ? `${titledMeta.length} chuyên mục · ${totalStories} điểm tin`
      : `${totalStories} điểm tin`;

  const appendixHtml = buildSourcesAppendix(sources);
  const baseTag = baseUrl ? `<base href="${escapeHtml(baseUrl)}" />` : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  ${baseTag}
  <title>${escapeHtml(editionTitle)} · AI News</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Serif:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 15mm 18mm 15mm;
    }

    @page :first {
      margin-top: 11mm;
    }

    * {
      box-sizing: border-box;
    }

    html,
    body {
      margin: 0;
      padding: 0;
      background-color: #ffffff;
      color: #0f1714;
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 9.5pt;
      line-height: 1.62;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .np-page {
      width: 100%;
      max-width: 100%;
    }

    .np-top-accent {
      height: 2.5pt;
      background-color: #047857;
      margin-bottom: 1.6pt;
    }

    .np-top-hairline {
      border-top: 0.5pt solid #14221c;
      margin-bottom: 10pt;
    }

    .np-masthead {
      margin-bottom: 11pt;
    }

    .np-brand-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12pt;
      margin-bottom: 9pt;
    }

    .np-brand-row {
      display: inline-flex;
      align-items: center;
      gap: 7pt;
      min-width: 0;
    }

    .np-logo {
      width: 21pt;
      height: 21pt;
      border-radius: 4.5pt;
      object-fit: contain;
      display: block;
      flex-shrink: 0;
    }

    .np-brand-name {
      font-family: 'Noto Serif', 'Times New Roman', serif;
      font-size: 13.5pt;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #0b1511;
      line-height: 1;
    }

    .np-brand-sub {
      font-size: 7pt;
      font-weight: 600;
      letter-spacing: 0.085em;
      text-transform: uppercase;
      color: #047857;
      padding-left: 7pt;
      border-left: 0.7pt solid #cfd8d3;
      line-height: 1.25;
      white-space: nowrap;
    }

    .np-brand-date {
      font-size: 7.7pt;
      font-weight: 500;
      color: #525f5a;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .np-headline {
      margin: 0 0 9pt;
      font-family: 'Noto Serif', 'Times New Roman', serif;
      font-size: 23.5pt;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.18;
      color: #0b1511;
      text-align: left;
    }

    .np-meta-grid {
      display: grid;
      grid-template-columns: 0.88fr 1fr 1.12fr 1.3fr;
      background-color: #f6f8f7;
      border-top: 0.8pt solid #14221c;
      border-bottom: 0.6pt solid #d8e0dc;
      margin-bottom: 8pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-meta-cell {
      padding: 6.5pt 9pt;
      min-width: 0;
    }

    .np-meta-cell + .np-meta-cell {
      border-left: 0.5pt solid #dce3df;
    }

    .np-meta-label {
      font-size: 6.6pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #62706a;
      margin-bottom: 1.5pt;
    }

    .np-meta-value {
      font-size: 8.1pt;
      font-weight: 600;
      color: #111b17;
      line-height: 1.32;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }

    .np-meta-value--accent {
      color: #047857;
      font-weight: 700;
    }

    .np-toc {
      padding: 6pt 0 8pt;
      border-bottom: 0.6pt solid #dce3df;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-toc-label {
      font-size: 6.6pt;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #62706a;
      margin-bottom: 4.5pt;
    }

    .np-toc-list {
      display: flex;
      flex-wrap: wrap;
      gap: 4pt 6pt;
    }

    .np-toc-item {
      display: inline-flex;
      align-items: center;
      gap: 4pt;
      padding: 2pt 7pt;
      border-radius: 3.5pt;
      border: 0.5pt solid #d8e2dd;
      background-color: #ffffff;
      color: #1a2822;
      font-size: 7.5pt;
      font-weight: 500;
      line-height: 1.32;
      text-decoration: none;
    }

    .np-toc-num {
      font-weight: 700;
      color: #047857;
      font-variant-numeric: tabular-nums;
    }

    .np-topics-row {
      display: flex;
      flex-wrap: wrap;
      gap: 3.5pt 4.5pt;
      margin-top: 8pt;
    }

    .np-topic-pill {
      display: inline-flex;
      align-items: center;
      padding: 1.5pt 6.5pt;
      border-radius: 999px;
      background-color: #eff2f0;
      color: #3f4b46;
      font-size: 7.1pt;
      font-weight: 500;
      line-height: 1.35;
    }

    .np-deck {
      margin: 0 0 12pt;
      padding: 8pt 12pt;
      border-left: 2.6pt solid #047857;
      background-color: #edf6f1;
      border-radius: 0 5pt 5pt 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-deck-label {
      font-size: 6.7pt;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #047857;
      margin-bottom: 2.5pt;
    }

    .np-deck-body {
      font-size: 9.4pt;
      font-weight: 500;
      line-height: 1.56;
      color: #16241e;
    }

    .np-lead-gallery {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 11pt;
      margin: 0 0 16pt;
      padding-bottom: 12pt;
      border-bottom: 0.8pt solid #e2e8e5;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-lead-gallery--single {
      grid-template-columns: 1fr;
    }

    .np-lead-item {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4pt;
      break-inside: avoid;
    }

    .np-lead-frame {
      overflow: hidden;
      border-radius: 5.5pt;
      border: 0.5pt solid rgba(17, 19, 18, 0.12);
      background-color: #eff2f0;
      aspect-ratio: 16 / 9;
      max-height: 58mm;
    }

    .np-lead-gallery--single .np-lead-frame {
      max-height: 75mm;
    }

    .np-lead-img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .np-lead-caption {
      font-size: 7.9pt;
      line-height: 1.4;
      color: #525f5a;
      padding-left: 5.5pt;
      border-left: 1.5pt solid #047857;
    }

    .np-lead-credit {
      font-weight: 600;
      color: #047857;
    }

    .np-body {
      display: block;
    }

    .np-section {
      margin-bottom: 14pt;
    }

    .np-section:last-child {
      margin-bottom: 0;
    }

    .np-section-lead {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-section-head {
      position: relative;
      border-top: 1pt solid #14221c;
      padding-top: 5pt;
      margin: 10pt 0 4pt;
      break-inside: avoid;
      page-break-inside: avoid;
      break-after: avoid;
      page-break-after: avoid;
    }

    .np-section-head::before {
      content: '';
      position: absolute;
      top: -1pt;
      left: 0;
      width: 24mm;
      height: 2pt;
      background-color: #047857;
    }

    .np-section:first-child .np-section-head {
      margin-top: 2pt;
    }

    .np-section-kicker-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8pt;
      margin-bottom: 2.5pt;
    }

    .np-section-kicker {
      font-size: 6.9pt;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #047857;
      font-variant-numeric: tabular-nums;
    }

    .np-section-count {
      display: inline-flex;
      align-items: center;
      padding: 1pt 6pt;
      border-radius: 999px;
      background-color: #f1f5f3;
      color: #46544e;
      font-size: 6.9pt;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .np-section-title {
      margin: 0;
      font-family: 'Noto Serif', 'Times New Roman', serif;
      font-size: 15.5pt;
      font-weight: 700;
      letter-spacing: 0;
      line-height: 1.28;
      color: #0b1511;
      break-after: avoid;
      page-break-after: avoid;
    }

    .np-subhead {
      margin: 10pt 0 4.5pt;
      font-size: 10pt;
      font-weight: 700;
      color: #0c1512;
      break-after: avoid;
      page-break-after: avoid;
    }

    .np-story {
      margin: 0;
      padding: 7.5pt 0 8.5pt;
      border-bottom: 0.5pt solid #e2e8e5;
      overflow-wrap: anywhere;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-section > .np-story:last-child,
    .np-section-lead:last-child > .np-story:last-child {
      border-bottom: none;
      padding-bottom: 2pt;
    }

    .np-story--with-media {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 56mm;
      gap: 15pt;
      align-items: start;
    }

    .np-story-body {
      min-width: 0;
    }

    .np-story-kicker {
      margin-bottom: 3pt;
    }

    .np-story-date {
      display: inline-block;
      padding: 0.8pt 5pt;
      border-radius: 3pt;
      background-color: #e8f5ee;
      color: #047857;
      font-size: 6.9pt;
      font-weight: 700;
      letter-spacing: 0.03em;
      font-variant-numeric: tabular-nums;
      line-height: 1.35;
    }

    .np-story-title {
      margin: 0 0 3.5pt;
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 10.6pt;
      font-weight: 700;
      line-height: 1.36;
      letter-spacing: -0.008em;
      color: #0c1512;
    }

    .np-story-summary {
      margin: 0;
      font-size: 9.5pt;
      line-height: 1.62;
      color: #26302c;
    }

    .np-story-summary strong {
      color: #0c1512;
      font-weight: 600;
    }

    .np-story-sources {
      display: flex;
      flex-wrap: wrap;
      gap: 4pt 5pt;
      margin-top: 4.5pt;
    }

    .np-cite-pill {
      display: inline-flex;
      align-items: center;
      gap: 3.5pt;
      padding: 1.5pt 6.5pt;
      border-radius: 999px;
      background-color: #f2f7f4;
      border: 0.5pt solid #cfe3d8;
      color: #047857;
      font-size: 7.8pt;
      font-weight: 600;
      line-height: 1.35;
      text-decoration: none;
      max-width: 100%;
    }

    .np-cite-arrow {
      font-size: 7.2pt;
      line-height: 1;
      opacity: 0.85;
    }

    .np-cite-label {
      color: #047857;
    }

    .np-cite-host {
      color: #54665f;
      font-weight: 500;
      padding-left: 4pt;
      border-left: 0.5pt solid #c4d8ce;
      font-size: 7.2pt;
    }

    .np-story-media {
      margin: 1pt 0 0;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .np-story-frame {
      overflow: hidden;
      border-radius: 5.5pt;
      border: 0.5pt solid rgba(17, 19, 18, 0.12);
      background-color: #eff2f0;
    }

    .np-story-img {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 10;
      object-fit: cover;
      background-color: #eff2f0;
    }

    .np-story-caption {
      margin-top: 4.5pt;
      padding-left: 5.5pt;
      border-left: 1.5pt solid #047857;
      font-size: 7.5pt;
      line-height: 1.38;
      color: #525f5a;
      overflow-wrap: anywhere;
    }

    .np-para {
      margin: 0 0 8.5pt;
      font-size: 9.5pt;
      line-height: 1.64;
      color: #26302c;
      overflow-wrap: anywhere;
    }

    .np-quote {
      margin: 8pt 0 11pt;
      padding: 8pt 12pt;
      border-left: 2.5pt solid #047857;
      background-color: #edf6f1;
      border-radius: 0 5pt 5pt 0;
      color: #16241e;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-figure,
    .np-inline-figure {
      display: block;
      margin: 8pt 0 12pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-img-link {
      display: block;
      text-decoration: none;
    }

    .np-img {
      display: block;
      width: 100%;
      max-height: 75mm;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 6pt;
      border: 0.5pt solid rgba(17, 19, 18, 0.12);
      background-color: #eff2f0;
    }

    .np-figcaption {
      display: block;
      margin-top: 4.5pt;
      padding-left: 6pt;
      border-left: 1.5pt solid #047857;
      font-size: 7.9pt;
      line-height: 1.42;
      color: #525f5a;
    }

    .np-link {
      color: #047857;
      text-decoration: underline;
      text-decoration-color: rgba(4, 120, 87, 0.35);
      text-underline-offset: 2pt;
      font-weight: 500;
    }

    .np-code {
      padding: 1pt 3.5pt;
      border-radius: 3pt;
      background-color: #eff2f0;
      font-family: 'Be Vietnam Pro', sans-serif;
      font-size: 8.5pt;
      font-weight: 500;
      color: #16241e;
    }

    .np-sources-appendix {
      margin-top: 10pt;
      break-inside: auto;
    }

    .np-appendix-title {
      margin: 0;
      font-family: 'Noto Serif', 'Times New Roman', serif;
      font-size: 14.5pt;
      font-weight: 700;
      letter-spacing: 0;
      line-height: 1.28;
      color: #0b1511;
      break-after: avoid;
      page-break-after: avoid;
    }

    .np-src-list {
      margin: 6pt 0 0;
      padding: 0;
      list-style: none;
      border-top: 0.6pt solid #dce3df;
      border-bottom: 0.6pt solid #dce3df;
      font-size: 8.3pt;
      line-height: 1.38;
    }

    .np-src-item {
      display: grid;
      grid-template-columns: 20pt minmax(0, 1fr) auto;
      gap: 6pt;
      align-items: baseline;
      padding: 2.6pt 6pt;
      border-bottom: 0.45pt solid #e8eeeb;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-src-item:nth-child(even) {
      background-color: #f8faf9;
    }

    .np-src-item:last-child {
      border-bottom: none;
    }

    .np-src-num {
      font-weight: 700;
      color: #047857;
      font-variant-numeric: tabular-nums;
      font-size: 7.9pt;
    }

    .np-src-text {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .np-src-link {
      color: #131f1a;
      text-decoration: none;
      font-weight: 500;
    }

    .np-src-host {
      padding: 0.5pt 5.5pt;
      border-radius: 999px;
      background-color: #eef2f0;
      color: #4f5e58;
      font-size: 7.1pt;
      font-weight: 500;
      white-space: nowrap;
      align-self: center;
    }

    .np-src-more {
      margin: 7pt 0 0;
      font-size: 8pt;
      color: #525f5a;
      font-style: italic;
    }

    .np-colophon {
      margin-top: 8pt;
      padding-top: 5.5pt;
      border-top: 0.7pt solid #cfd8d3;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12pt;
      font-size: 7.5pt;
      color: #5c6a64;
      font-variant-numeric: tabular-nums;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .np-colophon strong {
      color: #0b1511;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="np-page">
    <div class="np-top-accent"></div>
    <div class="np-top-hairline"></div>

    <header class="np-masthead">
      <div class="np-brand-bar">
        <div class="np-brand-row">
          <img src="./icons/icon-192.png" alt="AI News" class="np-logo" loading="eager" />
          <span class="np-brand-name">AI News</span>
          <span class="np-brand-sub">Ấn phẩm tổng hợp công nghệ</span>
        </div>
        <span class="np-brand-date">${escapeHtml(dates.fullDate)} · ${escapeHtml(dates.time)} (UTC+7)</span>
      </div>

      <h1 class="np-headline">${escapeHtml(editionTitle)}</h1>

      <div class="np-meta-grid">
        <div class="np-meta-cell">
          <div class="np-meta-label">Khung thời gian</div>
          <div class="np-meta-value np-meta-value--accent">${escapeHtml(timeframeLabel)}</div>
        </div>
        <div class="np-meta-cell">
          <div class="np-meta-label">Chế độ quét</div>
          <div class="np-meta-value">${escapeHtml(scanLabel)}</div>
        </div>
        <div class="np-meta-cell">
          <div class="np-meta-label">Quy mô ấn phẩm</div>
          <div class="np-meta-value">${escapeHtml(scaleValue)}</div>
        </div>
        <div class="np-meta-cell">
          <div class="np-meta-label">Nguồn &amp; Biên tập</div>
          <div class="np-meta-value">${sources.length} nguồn · ${escapeHtml(b.model || 'AI News')}</div>
        </div>
      </div>

      ${tocHtml}
      ${topicsStripHtml}
    </header>

    ${deckHtml}
    ${leadGalleryHtml}

    <main class="np-body">
      ${sectionsHtml}
    </main>

    ${appendixHtml}

    <footer class="np-colophon">
      <span><strong>AI News</strong> · Bản tin tổng hợp tự động có đối chiếu nguồn</span>
      <span>Xuất bản ${escapeHtml(dates.shortDate)} · ${escapeHtml(dates.time)} (UTC+7)</span>
    </footer>
  </div>
</body>
</html>`;
}
