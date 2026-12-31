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

export function normalizeSourceUrl(rawUrl) {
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

function extractHostLabel(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function buildFigureHtml(altEscaped, rawImgUrl, rawLinkUrl = null, inline = false) {
  const safeImg = sanitizeImageUrl(rawImgUrl.replace(/&amp;/g, '&'));
  if (!safeImg) return '';
  const safeLink = rawLinkUrl ? sanitizeHttpUrl(rawLinkUrl.replace(/&amp;/g, '&')) : null;
  const imgTag = `<img src="${escapeHtml(safeImg)}" alt="${altEscaped}" class="editorial-img" width="640" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  const mediaHtml = safeLink
    ? `<a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" class="editorial-img-link">${imgTag}</a>`
    : imgTag;
  const captionHtml = altEscaped
    ? `<${inline ? 'span' : 'figcaption'} class="editorial-figcaption">${altEscaped}</${inline ? 'span' : 'figcaption'}>`
    : '';
  if (inline) {
    return `<span class="editorial-inline-figure">${mediaHtml}${captionHtml}</span>`;
  }
  return `<figure class="editorial-figure">${mediaHtml}${captionHtml}</figure>`;
}

function renderInline(escapedText) {
  const codeTokens = [];
  let out = escapedText.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${code}</code>`);
    return token;
  });

  // Linked markdown images [![alt](imgUrl)](linkUrl)
  out = out.replace(/\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/g, (_, alt, imgUrl, linkUrl) => {
    const fig = buildFigureHtml(alt.trim(), imgUrl, linkUrl, true);
    if (!fig) return alt;
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(fig);
    return token;
  });

  // Inline markdown images ![alt](imgUrl)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, imgUrl) => {
    const fig = buildFigureHtml(alt.trim(), imgUrl, null, true);
    if (!fig) return alt;
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(fig);
    return token;
  });

  // Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const safeUrl = sanitizeHttpUrl(url.replace(/&amp;/g, '&'));
    if (!safeUrl) return label;
    return `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bare URLs not already inside quotes/anchors
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (match, prefix, url) => {
    const safeUrl = sanitizeHttpUrl(url.replace(/&amp;/g, '&'));
    if (!safeUrl) return match;
    return `${prefix}<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });

  // Bold & italic
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(>])\*([^*\n]+)\*(?=[\s).,!?:;<]|$)/g, '$1<em>$2</em>');

  // Restore inline code tokens
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
  return out;
}

function buildSourceLookup(sources) {
  const byNormUrl = new Map();
  const byRawUrl = new Map();
  if (!Array.isArray(sources)) return { byNormUrl, byRawUrl };

  for (const src of sources) {
    const imgUrl = sanitizeImageUrl(src?.imageUrl);
    const rawUri = String(src?.uri || '').trim();
    if (!imgUrl || !rawUri) continue;
    const entry = {
      imageUrl: imgUrl,
      title: String(src?.title || '').trim(),
      uri: sanitizeHttpUrl(rawUri) || rawUri,
      host: extractHostLabel(rawUri),
    };
    byRawUrl.set(rawUri, entry);
    const norm = normalizeSourceUrl(rawUri);
    if (norm && !byNormUrl.has(norm)) {
      byNormUrl.set(norm, entry);
    }
  }
  return { byNormUrl, byRawUrl };
}

function extractCandidateLinks(rawLine) {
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

function parseStandaloneImgMatch(trimmedLine) {
  const linked = trimmedLine.match(/^(?:[-*+]\s+)?\[!\[(.*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)$/);
  if (linked) {
    return {
      altRaw: linked[1].trim(),
      imgRaw: linked[2].replace(/&amp;/g, '&'),
      linkRaw: linked[3].replace(/&amp;/g, '&'),
    };
  }
  const plain = trimmedLine.match(/^(?:[-*+]\s+)?!\[(.*)\]\(([^)\s]+)\)$/);
  if (plain) {
    return {
      altRaw: plain[1].trim(),
      imgRaw: plain[2].replace(/&amp;/g, '&'),
      linkRaw: '',
    };
  }
  return null;
}

function buildStoryMediaHtml(mediaInfo) {
  if (!mediaInfo?.imageUrl) return '';
  const safeImg = sanitizeImageUrl(mediaInfo.imageUrl);
  if (!safeImg) return '';
  const safeLink = mediaInfo.linkUrl ? sanitizeHttpUrl(mediaInfo.linkUrl) : null;
  const altText = mediaInfo.caption || mediaInfo.host || 'Ảnh minh họa từ nguồn tin';
  const imgTag = `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(altText)}" class="story-media-img" width="320" height="200" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  const linkedImg = safeLink
    ? `<a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" class="story-media-link">${imgTag}</a>`
    : `<div class="story-media-frame">${imgTag}</div>`;
  const captionLabel = mediaInfo.caption || (mediaInfo.host ? `Nguồn: ${mediaInfo.host}` : '');
  const capHtml = captionLabel
    ? `<figcaption class="story-media-caption">${escapeHtml(captionLabel)}</figcaption>`
    : '';
  return `<figure class="story-media">${linkedImg}${capHtml}</figure>`;
}

function renderStoryListItem(escapedBulletText, rawBulletLine, nextExplicitMedia, sourceLookup, usedImageUrls) {
  let resolvedMedia = null;
  const linksInBullet = extractCandidateLinks(rawBulletLine);
  const firstLink = linksInBullet[0] || '';

  if (nextExplicitMedia) {
    const safeExplicitImg = sanitizeImageUrl(nextExplicitMedia.imgRaw);
    if (safeExplicitImg && !usedImageUrls.has(safeExplicitImg)) {
      usedImageUrls.add(safeExplicitImg);
      const plainAlt = nextExplicitMedia.altRaw
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      const linkUrl = nextExplicitMedia.linkRaw || firstLink;
      resolvedMedia = {
        imageUrl: safeExplicitImg,
        linkUrl,
        host: extractHostLabel(linkUrl),
        caption: plainAlt,
      };
    }
  }

  if (!resolvedMedia) {
    for (const candidateUrl of linksInBullet) {
      const matched =
        sourceLookup.byRawUrl.get(candidateUrl) ||
        sourceLookup.byNormUrl.get(normalizeSourceUrl(candidateUrl));
      if (matched && matched.imageUrl && !usedImageUrls.has(matched.imageUrl)) {
        usedImageUrls.add(matched.imageUrl);
        resolvedMedia = {
          imageUrl: matched.imageUrl,
          linkUrl: matched.uri || candidateUrl,
          host: matched.host || extractHostLabel(candidateUrl),
          caption: matched.host ? `Nguồn: ${matched.host}` : matched.title,
        };
        break;
      }
    }
  }

  const inlineBodyHtml = renderInline(escapedBulletText);
  if (!resolvedMedia) {
    return `<li class="story-item"><div class="story-item-body">${inlineBodyHtml}</div></li>`;
  }

  return `<li class="story-item story-item--with-media"><div class="story-item-body">${inlineBodyHtml}</div>${buildStoryMediaHtml(resolvedMedia)}</li>`;
}

export function renderMarkdown(markdown, options = {}) {
  if (!markdown || typeof markdown !== 'string') {
    return '';
  }

  const sourceLookup = buildSourceLookup(options?.sources || []);
  const usedImageUrls = new Set();

  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');
  const escapedLines = escapeHtml(markdown).replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inUl = false;
  let inOl = false;
  let inQuote = false;
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      html.push(`<p>${renderInline(paragraphLines.join(' '))}</p>`);
      paragraphLines = [];
    }
  };

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  const closeQuote = () => {
    if (inQuote) {
      html.push('</blockquote>');
      inQuote = false;
    }
  };

  for (let i = 0; i < escapedLines.length; i += 1) {
    const line = escapedLines[i].trim();
    const rawLine = (rawLines[i] || '').trim();

    if (!line) {
      flushParagraph();
      closeLists();
      closeQuote();
      continue;
    }

    if (/^---+$/.test(line) || /^\*\*\*+$/.test(line)) {
      flushParagraph();
      closeLists();
      closeQuote();
      html.push('<hr />');
      continue;
    }

    const standaloneImg = parseStandaloneImgMatch(line);
    if (standaloneImg) {
      const safeImg = sanitizeImageUrl(standaloneImg.imgRaw);
      if (safeImg && !usedImageUrls.has(safeImg)) {
        usedImageUrls.add(safeImg);
        const fig = buildFigureHtml(
          standaloneImg.altRaw,
          safeImg,
          standaloneImg.linkRaw || null,
          false
        );
        if (fig) {
          flushParagraph();
          closeLists();
          closeQuote();
          html.push(fig);
        }
      }
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      closeLists();
      closeQuote();
      const level = Math.min(4, Math.max(2, headingMatch[1].length));
      html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    const quoteMatch = line.match(/^&gt;\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      closeLists();
      if (!inQuote) {
        html.push('<blockquote>');
        inQuote = true;
      }
      html.push(`<p>${renderInline(quoteMatch[1])}</p>`);
      continue;
    }

    closeQuote();

    const ulMatch = line.match(/^[-*+]\s+(.+)$/);
    const olMatch = !ulMatch ? line.match(/^\d+\.\s+(.+)$/) : null;
    if (ulMatch || olMatch) {
      flushParagraph();
      if (ulMatch && inOl) {
        html.push('</ol>');
        inOl = false;
      } else if (olMatch && inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (ulMatch && !inUl) {
        html.push('<ul>');
        inUl = true;
      } else if (olMatch && !inOl) {
        html.push('<ol>');
        inOl = true;
      }

      // Pair immediately following standalone image line (allowing 1 blank line) directly with this bullet
      let lookIdx = i + 1;
      if (lookIdx < escapedLines.length && !escapedLines[lookIdx].trim()) {
        lookIdx += 1;
      }
      let nextMedia = null;
      if (lookIdx < escapedLines.length) {
        const candidateImg = parseStandaloneImgMatch(escapedLines[lookIdx].trim());
        if (candidateImg) {
          nextMedia = candidateImg;
          i = lookIdx;
        }
      }

      const itemText = ulMatch ? ulMatch[1] : olMatch[1];
      html.push(renderStoryListItem(itemText, rawLine, nextMedia, sourceLookup, usedImageUrls));
      continue;
    }

    closeLists();
    paragraphLines.push(line);
  }

  flushParagraph();
  closeLists();
  closeQuote();

  return html.join('\n');
}
