import { NextRequest, NextResponse } from 'next/server';
import { OPENROUTER_MODELS, GROQ_MODELS, APINEX_BASE, APINEX_MODELS, geminiModels, generateLLMText } from '@/lib/ai/llm';
import { streamLLMText } from '@/lib/ai/llmStream';
import { verifyRequestUser } from '@/lib/firebase/verifyToken';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/health            -> config + one live test call per model of every provider
 * GET /api/health?deep=1     -> also runs a real classroom question end to end
 * Never returns key values, only whether a key is set. Cached for 60s per mode.
 */

interface ModelCheck { model: string; ok: boolean; ms: number; status?: number; error?: string; sample?: string }
interface ProviderCheck { name: string; configured: boolean; ok: boolean; models: ModelCheck[] }

const PROMPT = 'Reply with exactly the word: pong';
const cache: Record<string, { at: number; body: unknown }> = {};

async function timed(fn: () => Promise<Response>): Promise<{ res?: Response; ms: number; error?: string }> {
  const t = Date.now();
  try { const res = await fn(); return { res, ms: Date.now() - t }; }
  catch (e) { return { ms: Date.now() - t, error: (e as Error).name === 'TimeoutError' ? 'timed out' : (e as Error).message }; }
}

async function openAIStyle(url: string, key: string, model: string, extra: Record<string, string> = {}): Promise<ModelCheck> {
  const { res, ms, error } = await timed(() => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...extra },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: PROMPT }], max_tokens: 200, temperature: 0 }),
    signal: AbortSignal.timeout(15000),
  }));
  if (!res) return { model, ok: false, ms, error };
  const data = await res.json().catch(() => null);
  const text: string = data?.choices?.[0]?.message?.content || '';
  return res.ok && text.trim()
    ? { model, ok: true, ms, sample: text.trim().slice(0, 40) }
    : { model, ok: false, ms, status: res.status, error: String(data?.error?.message || data?.error || res.statusText || 'empty reply').slice(0, 160) };
}

async function gemini(key: string, model: string): Promise<ModelCheck> {
  const { res, ms, error } = await timed(() => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT }] }], generationConfig: { maxOutputTokens: 200, temperature: 0 } }),
    signal: AbortSignal.timeout(15000),
  }));
  if (!res) return { model, ok: false, ms, error };
  const data = await res.json().catch(() => null);
  const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return res.ok && text.trim()
    ? { model, ok: true, ms, sample: text.trim().slice(0, 40) }
    : { model, ok: false, ms, status: res.status, error: String(data?.error?.message || res.statusText || 'empty reply').slice(0, 160) };
}

async function check(name: string, key: string | undefined, models: string[], run: (k: string, m: string) => Promise<ModelCheck>): Promise<ProviderCheck> {
  if (!key) return { name, configured: false, ok: false, models: [] };
  const results = await Promise.all(models.map(m => run(key, m)));
  return { name, configured: true, ok: results.some(r => r.ok), models: results };
}

export async function GET(req: NextRequest) {
  const deep = req.nextUrl.searchParams.get('deep') === '1';
  // the deep check asks real AI questions, so only signed-in users may run it
  if (deep && !(await verifyRequestUser(req))) {
    return NextResponse.json({ error: 'Log in to run the full AI check.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const mode = deep ? 'deep' : 'basic';
  const hit = cache[mode];
  const fresh = req.nextUrl.searchParams.get('fresh') === '1';
  // fresh=1 skips the cache, but never more than once per 15s (each check calls every model)
  if (hit && Date.now() - hit.at < (fresh ? 15_000 : 60_000)) return NextResponse.json(hit.body, { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'HIT' } });

  const providers = await Promise.all([
    check('OpenRouter', process.env.OPENROUTER_API_KEY, OPENROUTER_MODELS, (k, m) => openAIStyle('https://openrouter.ai/api/v1/chat/completions', k, m, { 'HTTP-Referer': 'https://aura-career.vercel.app', 'X-Title': 'AuraCareer' })),
    check('APINEX', process.env.APINEX_API_KEY, APINEX_MODELS, (k, m) => openAIStyle(`${APINEX_BASE}/chat/completions`, k, m)),
    check('Gemini', process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY, geminiModels(), gemini),
    check('Groq', process.env.GROQ_API_KEY, GROQ_MODELS, (k, m) => openAIStyle('https://api.groq.com/openai/v1/chat/completions', k, m)),
  ]);

  const body: Record<string, unknown> = {
    ok: providers.some(p => p.ok),
    checkedAt: new Date().toISOString(),
    providers,
    services: {
      googleTts: !!process.env.GOOGLE_TTS_API_KEY,
      adzunaJobs: !!(process.env.ADZUNA_APP_ID && process.env.ADZUNA_API_KEY),
      firebase: !!process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      backendUrl: process.env.NEXT_PUBLIC_BACKEND_URL || null,
    },
  };

  if (deep) {
    // 1) the classroom streaming path, 2) the plain text path used by explain-code, help chat, resume chat
    const q = 'In two sentences: what is a Python list and how is it different from a tuple?';
    const t0 = Date.now(); let streamed = '';
    try {
      const ac = new AbortController(); const kill = setTimeout(() => ac.abort(), 30000);
      for await (const c of streamLLMText('You are a concise teacher.', q, { maxTokens: 300, temperature: 0.3 }, ac.signal)) streamed += c;
      clearTimeout(kill);
    } catch { /* reported below */ }
    const t1 = Date.now();
    const text = await generateLLMText('You are a concise teacher.', q, { maxTokens: 300, temperature: 0.3, deadlineAt: Date.now() + 30000 }).catch(() => null);
    const mentions = (s: string) => /list/i.test(s) && /tuple/i.test(s);
    body.classroom = { question: q, ok: !!streamed.trim() && mentions(streamed), ms: t1 - t0, answer: streamed.slice(0, 400) };
    body.textPath = { ok: !!text && mentions(text), ms: Date.now() - t1, answer: (text || '').slice(0, 400) };
  }

  cache[mode] = { at: Date.now(), body };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
