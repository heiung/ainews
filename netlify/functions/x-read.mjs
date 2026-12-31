import { readMultipleXPosts, sanitizeSecretError } from '../../lib/x_reader.mjs';

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let xBearerToken = '';
  try {
    const body = await req.json();
    xBearerToken = typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '';
    const urls = Array.isArray(body?.urls) ? body.urls : [];
    const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
    const inputs = [...urls, ...(rawText ? [rawText] : [])].slice(0, 20);

    if (inputs.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Vui lòng dán ít nhất 1 đường dẫn bài viết X (x.com/…/status/…).' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const result = await readMultipleXPosts(inputs, {
      includeThread: body?.includeThread !== false,
      xBearerToken,
    });

    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: sanitizeSecretError(err?.message || 'Lỗi đọc bài viết X.', xBearerToken) }),
      { status: err?.status || 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
