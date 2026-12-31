export const DEFAULT_FOSTA_BASE_URL = 'https://codex.fosta.app/v1';

const NO_RETRY_STATUSES = new Set([401, 402, 403, 429]);
const FALLBACK_STATUSES = new Set([400, 404, 405, 422, 500, 501, 502, 504]);

function makeStatusError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function makeAbortError(message = 'Đã hủy yêu cầu.') {
  const err = new Error(message);
  err.name = 'AbortError';
  err.status = 499;
  return err;
}

function isBlockedPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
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

export function validateFostaBaseUrl(rawUrl) {
  const trimmed =
    typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : DEFAULT_FOSTA_BASE_URL;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw makeStatusError(
      'Base URL Fosta không đúng định dạng (ví dụ: https://codex.fosta.app/v1).',
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw makeStatusError('Base URL không được chứa thông tin đăng nhập.', 400);
  }

  const allowMock = process.env.ALLOW_LOCAL_FOSTA_MOCK === '1';
  const cleanHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isMockLoopback =
    allowMock &&
    parsed.protocol === 'http:' &&
    (cleanHost === '127.0.0.1' || cleanHost === 'localhost' || cleanHost === '::1');

  if (!isMockLoopback) {
    if (parsed.protocol !== 'https:') {
      throw makeStatusError('Base URL Fosta bắt buộc phải dùng giao thức https://.', 400);
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      throw makeStatusError(
        'Base URL Fosta không được trỏ tới địa chỉ nội bộ hoặc loopback.',
        400
      );
    }
  }

  return parsed.href.replace(/\/+$/, '');
}

export function sanitizeErrorBody(rawBody, apiKey = '') {
  let clean = String(rawBody || '').trim().slice(0, 500);
  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey && clean.includes(trimmedKey)) {
    clean = clean.split(trimmedKey).join('[REDACTED]');
  }
  return clean;
}

function redactSecret(text, apiKey = '') {
  let out = String(text || '');
  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey && out.includes(trimmedKey)) {
    out = out.split(trimmedKey).join('[REDACTED]');
  }
  return out;
}

function extractTextFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const item of content) {
    if (typeof item === 'string') {
      parts.push(item);
    } else if (item && typeof item === 'object' && typeof item.text === 'string') {
      parts.push(item.text);
    }
  }
  return parts.join('');
}

function extractFromResponsesObject(obj) {
  if (!obj || typeof obj !== 'object') return { text: '', reasoning: '' };
  let text = typeof obj.output_text === 'string' && obj.output_text ? obj.output_text : '';
  let reasoning = '';

  if (Array.isArray(obj.output)) {
    const textParts = [];
    const reasoningParts = [];
    for (const item of obj.output) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'reasoning' && Array.isArray(item.summary)) {
        for (const s of item.summary) {
          if (typeof s?.text === 'string') reasoningParts.push(s.text);
        }
      }
      if (Array.isArray(item.content)) {
        for (const c of item.content) {
          if (!c || typeof c !== 'object') continue;
          if ((c.type === 'output_text' || c.type === 'text') && typeof c.text === 'string') {
            textParts.push(c.text);
          } else if (c.type === 'reasoning_text' && typeof c.text === 'string') {
            reasoningParts.push(c.text);
          }
        }
      }
    }
    if (!text && textParts.length > 0) text = textParts.join('');
    if (reasoningParts.length > 0) reasoning = reasoningParts.join('\n');
  }

  return { text, reasoning };
}

function extractFromAnthropicObject(obj) {
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.content)) {
    return { text: '', reasoning: '' };
  }
  const textParts = [];
  const reasoningParts = [];
  for (const block of obj.content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      textParts.push(block.text);
    } else if (block.type === 'thinking' && typeof block.thinking === 'string') {
      reasoningParts.push(block.thinking);
    }
  }
  return {
    text: textParts.join(''),
    reasoning: reasoningParts.join('\n'),
  };
}

export function parseFostaResponse(rawText, contentType = '') {
  const trimmed = String(rawText || '').trim();
  const isSse =
    contentType.toLowerCase().includes('text/event-stream') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('event:');

  if (isSse) {
    const textChunks = [];
    let completedFallback = null;
    let usage = null;
    let currentEvent = '';

    for (const rawLine of rawText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        currentEvent = '';
        continue;
      }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;

      let evt;
      try {
        evt = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (evt.usage) usage = evt.usage;
      if (evt.response?.usage) usage = evt.response.usage;

      if (Array.isArray(evt.choices) && evt.choices[0]) {
        const delta = evt.choices[0].delta || evt.choices[0].message;
        if (delta) {
          if (typeof delta.content === 'string') textChunks.push(delta.content);
          else if (Array.isArray(delta.content)) {
            textChunks.push(extractTextFromContent(delta.content));
          }
        }
        continue;
      }

      const evtType = evt.type || currentEvent;
      if (evtType === 'response.output_text.delta' && typeof evt.delta === 'string') {
        textChunks.push(evt.delta);
        continue;
      }
      if (evtType === 'response.completed' && evt.response) {
        completedFallback = evt.response;
        continue;
      }
      if (evtType === 'content_block_delta' && evt.delta) {
        if (typeof evt.delta.text === 'string') textChunks.push(evt.delta.text);
        continue;
      }
      if (evtType === 'message_delta' && evt.usage) {
        usage = { ...(usage || {}), ...evt.usage };
      }
    }

    let text = textChunks.join('');
    if (!text && completedFallback) {
      text = extractFromResponsesObject(completedFallback).text;
    }

    return { text, usage };
  }

  let json;
  try {
    json = JSON.parse(trimmed);
  } catch (err) {
    throw makeStatusError(
      `Không đọc được phản hồi JSON từ Fosta API: ${err.message}`,
      502
    );
  }

  if (Array.isArray(json.choices) && json.choices[0]) {
    const msg = json.choices[0].message || json.choices[0].delta || {};
    return {
      text: extractTextFromContent(msg.content),
      usage: json.usage || null,
    };
  }

  if (typeof json.output_text === 'string' || Array.isArray(json.output)) {
    const extracted = extractFromResponsesObject(json);
    return {
      text: extracted.text,
      usage: json.usage || null,
    };
  }

  if (Array.isArray(json.content)) {
    const extracted = extractFromAnthropicObject(json);
    return {
      text: extracted.text,
      usage: json.usage || null,
    };
  }

  throw makeStatusError('Định dạng phản hồi từ Fosta API không hợp lệ.', 502);
}

export function mapFostaHttpError(status, detail = '', model = '') {
  if (status === 401 || status === 403) {
    return 'Fosta API Key (sk-…) bị từ chối hoặc hết hiệu lực. Hãy kiểm tra lại key tại codex.fosta.app và trong Cài đặt.';
  }
  if (status === 402) {
    return `Tài khoản Fosta chưa đủ số dư hoặc model “${model || 'đã chọn'}” yêu cầu đã nạp tiền (như nhóm claude-*). Hãy nạp thêm hoặc chọn “gpt-6.2-sol” / “gpt-6-luna” trong Cài đặt.`;
  }
  if (status === 404) {
    return `Model “${model || 'đã chọn'}” hiện không khả dụng trên Fosta gateway. Hãy mở Cài đặt → bấm “Tải danh sách model mới nhất”.`;
  }
  if (status === 429) {
    return `Model “${model || 'đã chọn'}” vừa chạm giới hạn tốc độ hoặc token (429). Hãy đợi vài chục giây hoặc thử model “gpt-6-luna” trong Cài đặt.`;
  }
  if (status === 504) {
    return `Quá thời gian chờ phản hồi từ Fosta API (504). Bạn hãy thử lại, đổi sang model “gpt-6-luna” (nhanh nhất), hoặc chọn độ sâu “Nhanh và gọn”.`;
  }
  return detail
    ? `Lỗi Fosta API (HTTP ${status}): ${detail}`
    : `Lỗi Fosta API (HTTP ${status}).`;
}

function hasCompleteSseMarker(buffer) {
  return (
    /(?:^|\r?\n)data:\s*\[DONE\]\s*(?:\r?\n|$)/.test(buffer) ||
    /(?:^|\r?\n)data:\s*\{[^\r\n]*"type"\s*:\s*"response\.completed"[^\r\n]*\}\r?\n/.test(buffer) ||
    /(?:^|\r?\n)data:\s*\{[^\r\n]*"type"\s*:\s*"message_stop"[^\r\n]*\}\r?\n/.test(buffer)
  );
}

async function readResponseBody(
  res,
  { idleTimeoutMs = 60000, totalDeadline = Date.now() + 240000, externalSignal = null } = {}
) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    return res.text();
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  let buffer = '';

  const readChunkWithTimeout = () =>
    new Promise((resolve, reject) => {
      if (externalSignal?.aborted) {
        reject(makeAbortError());
        return;
      }

      const remaining = totalDeadline - Date.now();
      if (remaining <= 0) {
        reject(makeStatusError(mapFostaHttpError(504), 504));
        return;
      }

      const waitMs = Math.min(idleTimeoutMs, remaining);
      let settled = false;

      const onAbort = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(makeAbortError());
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
        reject(makeStatusError(mapFostaHttpError(504), 504));
      }, waitMs);

      if (externalSignal) {
        externalSignal.addEventListener('abort', onAbort, { once: true });
      }

      reader.read().then(
        (chunk) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
          resolve(chunk);
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
          reject(err);
        }
      );
    });

  try {
    while (true) {
      const { value, done } = await readChunkWithTimeout();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const trimmedStart = buffer.trimStart();
        const isSse =
          ct.includes('text/event-stream') ||
          trimmedStart.startsWith('data:') ||
          trimmedStart.startsWith('event:');

        if (isSse && hasCompleteSseMarker(buffer)) {
          try {
            await reader.cancel();
          } catch {}
          buffer += decoder.decode();
          return buffer;
        }
      }
    }
    buffer += decoder.decode();
    return buffer;
  } catch (err) {
    try {
      await reader.cancel();
    } catch {}
    throw err;
  }
}

function createCombinedSignal(externalSignal, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(makeStatusError(mapFostaHttpError(504), 504));
  }, timeoutMs);

  let onExternalAbort = null;
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      onExternalAbort = () => controller.abort(externalSignal.reason);
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal && onExternalAbort) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

class FostaUpstreamError extends Error {
  constructor(status, endpoint, bodyPreview, model) {
    super(mapFostaHttpError(status, bodyPreview, model));
    this.status = status;
    this.endpoint = endpoint;
    this.bodyPreview = bodyPreview;
  }
}

async function sendFostaPost({
  url,
  headers,
  body,
  ttfbTimeoutMs = 40000,
  idleTimeoutMs = 60000,
  totalDeadline = Date.now() + 240000,
  externalSignal = null,
  apiKey,
  endpointLabel,
  model,
}) {
  if (externalSignal?.aborted) {
    throw makeAbortError();
  }

  const remainingForTtfb = totalDeadline - Date.now();
  if (remainingForTtfb <= 0) {
    throw new FostaUpstreamError(504, endpointLabel, 'Quá thời gian chờ byte đầu tiên (TTFB)', model);
  }

  const ttfbMs = Math.min(ttfbTimeoutMs, remainingForTtfb);
  const ttfbController = new AbortController();
  let ttfbTimedOut = false;

  const ttfbTimer = setTimeout(() => {
    ttfbTimedOut = true;
    ttfbController.abort();
  }, ttfbMs);

  const onExternalAbort = () => ttfbController.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ttfbController.signal,
    });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw makeAbortError();
    }
    if (ttfbTimedOut || err.name === 'AbortError') {
      throw new FostaUpstreamError(
        504,
        endpointLabel,
        'Quá thời gian chờ byte đầu tiên (TTFB)',
        model
      );
    }
    throw err;
  } finally {
    clearTimeout(ttfbTimer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    const errText = await readResponseBody(res, {
      idleTimeoutMs: 10000,
      totalDeadline: Math.min(totalDeadline, Date.now() + 10000),
      externalSignal,
    });
    throw new FostaUpstreamError(
      res.status,
      endpointLabel,
      sanitizeErrorBody(errText, apiKey),
      model
    );
  }

  const rawText = await readResponseBody(res, {
    idleTimeoutMs,
    totalDeadline,
    externalSignal,
  });

  return { rawText, contentType };
}

async function callChatEndpoint({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  userPrompt,
  temperature,
  maxTokens,
  ttfbTimeoutMs,
  idleTimeoutMs,
  totalDeadline,
  externalSignal,
}) {
  const isGptModel = model.toLowerCase().startsWith('gpt-');
  const messages = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  messages.push({ role: 'user', content: userPrompt });

  const payload = { model, messages, stream: true };
  if (typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0) {
    if (isGptModel) {
      payload.max_completion_tokens = Math.floor(maxTokens);
    } else {
      payload.max_tokens = Math.floor(maxTokens);
    }
  }
  if (!isGptModel && typeof temperature === 'number' && Number.isFinite(temperature)) {
    payload.temperature = temperature;
  }

  const { rawText, contentType } = await sendFostaPost({
    url: `${baseUrl}/chat/completions`,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: payload,
    ttfbTimeoutMs,
    idleTimeoutMs,
    totalDeadline,
    externalSignal,
    apiKey,
    endpointLabel: 'chat/completions',
    model,
  });

  const parsed = parseFostaResponse(rawText, contentType);
  return { endpoint: 'chat/completions', ...parsed };
}

async function callResponsesEndpoint({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  userPrompt,
  temperature,
  maxTokens,
  ttfbTimeoutMs,
  idleTimeoutMs,
  totalDeadline,
  externalSignal,
}) {
  const isGptModel = model.toLowerCase().startsWith('gpt-');
  const payload = {
    model,
    input: [{ role: 'user', content: [{ type: 'input_text', text: userPrompt }] }],
    stream: true,
  };
  if (systemInstruction) payload.instructions = systemInstruction;
  if (typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0) {
    payload.max_output_tokens = Math.floor(maxTokens);
  }
  if (!isGptModel && typeof temperature === 'number' && Number.isFinite(temperature)) {
    payload.temperature = temperature;
  }

  const { rawText, contentType } = await sendFostaPost({
    url: `${baseUrl}/responses`,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: payload,
    ttfbTimeoutMs,
    idleTimeoutMs,
    totalDeadline,
    externalSignal,
    apiKey,
    endpointLabel: 'responses',
    model,
  });

  const parsed = parseFostaResponse(rawText, contentType);
  return { endpoint: 'responses', ...parsed };
}

async function callMessagesEndpoint({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  userPrompt,
  temperature,
  maxTokens,
  ttfbTimeoutMs,
  idleTimeoutMs,
  totalDeadline,
  externalSignal,
}) {
  const payload = {
    model,
    max_tokens:
      typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0
        ? Math.floor(maxTokens)
        : 8192,
    messages: [{ role: 'user', content: [{ type: 'text', text: userPrompt }] }],
    stream: true,
  };
  if (systemInstruction) payload.system = systemInstruction;
  if (typeof temperature === 'number' && Number.isFinite(temperature)) {
    payload.temperature = temperature;
  }

  const { rawText, contentType } = await sendFostaPost({
    url: `${baseUrl}/messages`,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: payload,
    ttfbTimeoutMs,
    idleTimeoutMs,
    totalDeadline,
    externalSignal,
    apiKey,
    endpointLabel: 'messages',
    model,
  });

  const parsed = parseFostaResponse(rawText, contentType);
  return { endpoint: 'messages', ...parsed };
}

export async function fetchFostaModels({ baseUrl, apiKey, timeoutMs = 12000 }) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmedKey) {
    throw makeStatusError(
      'Vui lòng nhập Fosta API Key (sk-…) trước khi tải danh sách model.',
      400
    );
  }

  const validBaseUrl = validateFostaBaseUrl(baseUrl);
  const { signal, cleanup } = createCombinedSignal(null, timeoutMs);

  try {
    const res = await fetch(`${validBaseUrl}/models`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${trimmedKey}`,
      },
      signal,
    });
    const rawText = await res.text();
    if (!res.ok) {
      throw makeStatusError(
        mapFostaHttpError(res.status, sanitizeErrorBody(rawText, trimmedKey)),
        res.status
      );
    }

    let json;
    try {
      json = JSON.parse(rawText);
    } catch {
      throw makeStatusError('Fosta API trả về danh sách model không đúng JSON.', 502);
    }

    const rawList = Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json)
        ? json
        : [];
    const seen = new Set();
    const models = [];
    for (const item of rawList) {
      const id = typeof item === 'string' ? item.trim() : String(item?.id || '').trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        models.push(id);
      }
    }

    return { models, baseUrl: validBaseUrl };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw makeStatusError('Hết thời gian chờ khi lấy danh sách model từ Fosta.', 504);
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function fetchFostaUsage({ baseUrl, apiKey, timeoutMs = 12000 }) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmedKey) {
    throw makeStatusError(
      'Vui lòng nhập Fosta API Key (sk-…) trước khi kiểm tra số dư.',
      400
    );
  }

  const validBaseUrl = validateFostaBaseUrl(baseUrl);
  const { signal, cleanup } = createCombinedSignal(null, timeoutMs);

  try {
    const res = await fetch(`${validBaseUrl}/usage?format=text`, {
      method: 'GET',
      headers: {
        Accept: 'text/plain, application/json',
        Authorization: `Bearer ${trimmedKey}`,
      },
      signal,
    });
    const rawText = await res.text();
    if (!res.ok) {
      throw makeStatusError(
        mapFostaHttpError(res.status, sanitizeErrorBody(rawText, trimmedKey)),
        res.status
      );
    }

    const cleaned = redactSecret(rawText.trim(), trimmedKey);
    let usageText = cleaned;
    if (cleaned.startsWith('{')) {
      try {
        const j = JSON.parse(cleaned);
        const parts = [];
        if (j.plan || j.tier) parts.push(`Gói: ${j.plan || j.tier}`);
        if (j.balance !== undefined) parts.push(`Số dư: ${j.balance}`);
        if (j.remaining_tokens !== undefined) parts.push(`Token còn: ${j.remaining_tokens}`);
        if (j.remaining !== undefined) parts.push(`Còn lại: ${j.remaining}`);
        if (parts.length > 0) usageText = parts.join(' · ');
      } catch {
        // Keep raw plain text if not strict JSON
      }
    }

    return { usageText: usageText.slice(0, 320), baseUrl: validBaseUrl };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw makeStatusError('Hết thời gian chờ khi kiểm tra số dư từ Fosta.', 504);
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function callFostaChat({
  baseUrl,
  apiKey,
  model = 'gpt-6.2-sol',
  systemInstruction = '',
  userPrompt = '',
  temperature = 0.2,
  maxTokens = 8192,
  ttfbTimeoutMs = 40000,
  idleTimeoutMs = 60000,
  totalTimeoutMs = 240000,
  timeoutMs,
  signal: externalSignal = null,
}) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmedKey) {
    throw makeStatusError('Thiếu Fosta API Key (sk-…).', 400);
  }
  const cleanModel = typeof model === 'string' && model.trim() ? model.trim() : 'gpt-6.2-sol';
  const cleanPrompt = typeof userPrompt === 'string' ? userPrompt.trim() : '';
  if (!cleanPrompt) {
    throw makeStatusError('Thiếu nội dung yêu cầu để gửi tới Fosta.', 400);
  }

  const validBaseUrl = validateFostaBaseUrl(baseUrl);
  const effectiveTotalMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : totalTimeoutMs;
  const totalDeadline = Date.now() + effectiveTotalMs;

  const reqArgs = {
    baseUrl: validBaseUrl,
    apiKey: trimmedKey,
    model: cleanModel,
    systemInstruction:
      typeof systemInstruction === 'string' && systemInstruction.trim()
        ? systemInstruction.trim()
        : '',
    userPrompt: cleanPrompt,
    temperature,
    maxTokens,
    ttfbTimeoutMs,
    idleTimeoutMs,
    totalDeadline,
    externalSignal,
  };

  const lowerModel = cleanModel.toLowerCase();
  const attemptOrder = lowerModel.startsWith('claude-')
    ? ['messages', 'chat', 'responses']
    : lowerModel.startsWith('gpt-')
      ? ['responses', 'chat']
      : ['chat', 'responses'];

  const callers = {
    messages: callMessagesEndpoint,
    chat: callChatEndpoint,
    responses: callResponsesEndpoint,
  };

  let result = null;
  let lastError = null;

  for (let i = 0; i < attemptOrder.length; i += 1) {
    const endpointKey = attemptOrder[i];
    try {
      result = await callers[endpointKey](reqArgs);
      break;
    } catch (err) {
      lastError = err;
      const hasMoreAttempts = i < attemptOrder.length - 1;
      const canFallback =
        err instanceof FostaUpstreamError &&
        !NO_RETRY_STATUSES.has(err.status) &&
        FALLBACK_STATUSES.has(err.status) &&
        !externalSignal?.aborted &&
        Date.now() < totalDeadline;

      if (hasMoreAttempts && canFallback) {
        continue;
      }
      throw err;
    }
  }

  if (!result && lastError) {
    throw lastError;
  }

  const markdown = String(result?.text || '').trim();
  if (!markdown) {
    throw makeStatusError(
      `Model “${cleanModel}” trên Fosta trả về nội dung trống. Vui lòng thử lại hoặc đổi model khác.`,
      502
    );
  }

  return {
    markdown,
    model: cleanModel,
    endpoint: result.endpoint,
    usage: result.usage || null,
  };
}
