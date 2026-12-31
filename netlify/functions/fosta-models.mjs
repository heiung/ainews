import { fetchFostaModels } from '../../lib/fosta.mjs';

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
    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    const baseUrl = typeof body?.baseUrl === 'string' ? body.baseUrl : '';
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'Vui lòng nhập Fosta API Key (sk-…) trước khi tải danh sách model.' }),
        { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const result = await fetchFostaModels({ baseUrl, apiKey });
    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Không thể tải danh sách model Fosta.' }),
      {
        status: err?.status || 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
};
