import { fetchNewsFeeds } from '../../lib/feeds.mjs';

export default async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  try {
    const body = await request.json();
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
      xBearerToken: typeof body?.xBearerToken === 'string' ? body.xBearerToken.trim() : '',
      xRssBridgeUrl: typeof body?.xRssBridgeUrl === 'string' ? body.xRssBridgeUrl.trim() : '',
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Lỗi tải nguồn tin RSS/HN' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
};
