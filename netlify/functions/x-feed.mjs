import { resolveTimeRange } from '../../lib/feeds.mjs';
import { discoverXPosts, sanitizeSecretError } from '../../lib/x_reader.mjs';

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

    return new Response(
      JSON.stringify({
        ok: true,
        timeframeId,
        timeframeLabel: range.label,
        posts: result.posts,
        diagnostics: result.diagnostics,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: sanitizeSecretError(err?.message || 'Lỗi quét luồng bài X.', xBearerToken) }),
      { status: err?.status || 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
