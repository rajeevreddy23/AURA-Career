import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { getTeacher } from '@/lib/ai/teachers';
import { LOCALES, VOICE_PROFILES, resolveVoiceName } from '@/lib/voice/config';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/**
 * Text to speech. No model runs here: this route calls a hosted TTS API.
 * Providers, tried in order (TTS_PROVIDERS): google (Chirp 3 HD), gemini, kokoro (self-hosted, English only).
 */
interface Job { text: string; lang: string; voice: string; style: string; kokoro: string }
interface Audio { audio: string; mime: string; provider: string }

const env = (k: string) => (process.env[k] || '').trim();
const geminiModels = () => (env('GEMINI_TTS_MODEL') || 'gemini-3.8-flash-lite-tts,gemini-3.8-flash-tts').split(',').map(s => s.trim()).filter(Boolean);
const resting = new Map<string, number>(); // key -> time it may be tried again

function configured(lang: string): string[] {
  return (env('TTS_PROVIDERS') || 'google,gemini,kokoro').split(',').map(s => s.trim()).filter(p =>
    (p === 'google' && env('GOOGLE_TTS_API_KEY')) || (p === 'gemini' && env('GEMINI_API_KEY')) || (p === 'kokoro' && env('KOKORO_TTS_URL') && lang === 'en'));
}
class TtsError extends Error { constructor(public status: number, message: string) { super(message); } }

async function post(url: string, headers: Record<string, string>, body: unknown, ms: number) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new TtsError(res.status, `HTTP ${res.status}`);
  return res;
}

async function google(j: Job): Promise<Audio> {
  const locale = LOCALES[j.lang];
  const res = await post('https://texttospeech.googleapis.com/v1/text:synthesize', { 'x-goog-api-key': env('GOOGLE_TTS_API_KEY') },
    { input: { text: j.text }, voice: { languageCode: locale, name: `${locale}-Chirp3-HD-${j.voice}` }, audioConfig: { audioEncoding: 'MP3' } }, 8000);
  const data = await res.json();
  if (!data.audioContent) throw new TtsError(502, 'No audio');
  return { audio: data.audioContent, mime: 'audio/mpeg', provider: 'google' };
}

async function gemini(j: Job): Promise<Audio> {
  let last: unknown = new TtsError(429, 'All Gemini TTS models are resting');
  for (const model of geminiModels()) {
    if ((resting.get(model) || 0) > Date.now()) continue;
    try {
      const res = await post('https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': env('GEMINI_API_KEY') }, {
        model,
        input: [{ type: 'user_input', content: [{ type: 'text', text: j.text, annotations: [{ type: 'speech_metadata', style: j.style }] }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: j.voice }] },
      }, 20000);
      const data = await res.json();
      const part = (data.steps || []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content || []).filter((c: any) => c.type === 'audio').pop();
      if (!part?.data) throw new TtsError(502, 'No audio');
      return { audio: part.data, mime: part.mime_type || 'audio/wav', provider: 'gemini' };
    } catch (e) {
      last = e;
      const status = e instanceof TtsError ? e.status : 0;
      if (status === 429 || status === 404) resting.set(model, Date.now() + (status === 429 ? 60_000 : 6 * 3600_000));
    }
  }
  throw last;
}

async function kokoro(j: Job): Promise<Audio> {
  const headers: Record<string, string> = env('KOKORO_TTS_API_KEY') ? { Authorization: `Bearer ${env('KOKORO_TTS_API_KEY')}` } : {};
  const res = await post(`${env('KOKORO_TTS_URL').replace(/\/+$/, '')}/v1/audio/speech`, headers, { model: 'kokoro', voice: j.kokoro, input: j.text, response_format: 'mp3' }, 15000);
  return { audio: Buffer.from(await res.arrayBuffer()).toString('base64'), mime: 'audio/mpeg', provider: 'kokoro' };
}
const PROVIDERS: Record<string, (j: Job) => Promise<Audio>> = { google, gemini, kokoro };

// Repeated sentences (greetings, replays, common explanations) are not synthesised twice.
const cache = new Map<string, Audio>();
let cacheBytes = 0;
function remember(key: string, value: Audio) {
  cache.set(key, value); cacheBytes += value.audio.length;
  for (const [k, v] of cache) { if (cacheBytes <= 24_000_000) break; cache.delete(k); cacheBytes -= v.audio.length; }
}

// Best-effort limit per serverless instance, to protect the TTS quota
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string) {
  const now = Date.now(); const h = hits.get(ip);
  if (!h || h.reset < now) { if (hits.size > 5000) hits.clear(); hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  return ++h.n > 90;
}

/** Which providers are set up (names only, never keys). */
export async function GET() {
  return NextResponse.json({ providers: { en: configured('en'), hi: configured('hi'), te: configured('te'), ta: configured('ta') } });
}

export async function POST(request: NextRequest) {
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 600) return NextResponse.json({ error: 'Provide between 1 and 600 characters.' }, { status: 400 });
  const lang = String(body.lang || 'en').toLowerCase();
  if (!LOCALES[lang]) return NextResponse.json({ error: 'unsupported_language', lang }, { status: 400 });
  if (limited(request.headers.get('x-forwarded-for')?.split(',')[0] || 'local')) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const teacher = getTeacher(body.teacherId);
  const profile = VOICE_PROFILES[teacher.id];
  const job: Job = { text, lang, voice: resolveVoiceName(teacher.id, body.voice), style: profile.style, kokoro: profile.kokoro };
  const providers = configured(lang);
  const key = createHash('sha256').update([providers.join(), lang, job.voice, text].join('|')).digest('hex');
  const hit = cache.get(key);
  if (hit) return NextResponse.json({ ...hit, lang, voice: job.voice, cached: true });

  for (const name of providers) {
    try {
      const out = await PROVIDERS[name](job);
      remember(key, out);
      return NextResponse.json({ ...out, lang, voice: job.voice, cached: false });
    } catch (e) {
      console.warn(`[teacher-voice] ${name} failed for ${lang}: ${(e as Error).message}`);
    }
  }
  // The browser may fall back to a device voice of the SAME language only
  return NextResponse.json({ error: 'tts_unavailable', lang, configured: providers.length > 0 }, { status: 503 });
}
