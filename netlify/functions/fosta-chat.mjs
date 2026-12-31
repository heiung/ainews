import { callFostaChat } from '../../lib/fosta.mjs';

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
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'Thiếu Fosta API Key (sk-…).' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const result = await callFostaChat({
      baseUrl: typeof body?.baseUrl === 'string' ? body.baseUrl : '',
      apiKey,
      model: typeof body?.model === 'string' ? body.model : 'gpt-6.2-sol',
      systemInstruction: typeof body?.systemInstruction === 'string' ? body.systemInstruction : '',
      userPrompt: typeof body?.userPrompt === 'string' ? body.userPrompt : '',
      temperature: typeof body?.temperature === 'number' ? body.temperature : 0.2,
      maxTokens: typeof body?.maxTokens === 'number' ? body.maxTokens : 8192,
      signal: request.signal,
    });

    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Không thể gọi Codex API Fosta.' }),
      {
        status: err?.status || 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
};
