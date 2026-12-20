/**
 * Streaming counterpart of llm.ts. Tries OpenRouter → Gemini → Groq → APINEX and yields text chunks as they arrive,
 * so the classroom board can fill in live (like ChatGPT) instead of waiting for the full answer.
 */
import type { LLMOptions } from './llm';
import { OPENROUTER_MODELS, GROQ_MODELS, geminiModels, APINEX_BASE, APINEX_MODELS, isModelResting, noteModelStatus, geminiThinkingConfig } from './llm';

async function* sseData(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.startsWith('data:')) {
        const d = line.slice(5).trim();
        if (d && d !== '[DONE]') yield d;
      }
    }
  }
}

/** Reject if the first chunk does not arrive in time (so a slow provider falls through to the next one). */
async function* withFirstChunkTimeout(gen: AsyncGenerator<string>, ms: number): AsyncGenerator<string> {
  let first = true;
  while (true) {
    const next = gen.next();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const res = first
      // clear the timer once the race is decided, so it can't reject later as an unhandled promise
      ? await Promise.race([next, new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('first chunk timeout')), ms); })]).finally(() => clearTimeout(timer))
      : await next;
    first = false;
    if (res.done) return;
    yield res.value;
  }
}

async function* geminiStream(system: string, user: string, o: LLMOptions, signal: AbortSignal): AsyncGenerator<string> {
  const key = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!key) throw new Error('no gemini key');
  const models = geminiModels();
  let lastErr: unknown;
  for (const model of models) {
    if (isModelResting('gemini', model)) continue;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: o.temperature ?? 0.5, maxOutputTokens: o.maxTokens ?? 1600, ...geminiThinkingConfig(model) },
        }),
        signal,
      });
      if (!res.ok || !res.body) { noteModelStatus('gemini', model, res.status); throw new Error(`gemini ${model} ${res.status}`); }
      for await (const d of sseData(res)) {
        try {
          const parts = JSON.parse(d)?.candidates?.[0]?.content?.parts || [];
          for (const p of parts) if (p?.text && !p.thought) yield p.text as string;
        } catch { /* ignore keep-alive */ }
      }
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('gemini failed');
}

async function* openAIStyle(provider: string, url: string, headers: Record<string, string>, models: string[], system: string, user: string, o: LLMOptions, signal: AbortSignal): AsyncGenerator<string> {
  let lastErr: unknown;
  for (const model of models) {
    if (isModelResting(provider, model)) continue;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          model, stream: true, temperature: o.temperature ?? 0.5, max_tokens: o.maxTokens ?? 1600,
          messages: [{ role: 'system', content: system.slice(0, 18000) }, { role: 'user', content: user.slice(0, 8000) }],
        }),
        signal,
      });
      if (!res.ok || !res.body) { noteModelStatus(provider, model, res.status); throw new Error(`${model} ${res.status}`); }
      for await (const d of sseData(res)) {
        try {
          const t = JSON.parse(d)?.choices?.[0]?.delta?.content;
          if (t) yield t as string;
        } catch { /* ignore */ }
      }
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('provider failed');
}

export async function* streamLLMText(system: string, user: string, options: LLMOptions = {}, signal: AbortSignal): AsyncGenerator<string> {
  const providers: Array<() => AsyncGenerator<string>> = [
    () => process.env.OPENROUTER_API_KEY
      ? openAIStyle('openrouter', 'https://openrouter.ai/api/v1/chat/completions', { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'HTTP-Referer': 'https://aura-career.vercel.app', 'X-Title': 'AuraCareer' }, OPENROUTER_MODELS, system, user, options, signal)
      : (async function* () { throw new Error('no openrouter key'); })(),
    () => geminiStream(system, user, options, signal),
    () => process.env.GROQ_API_KEY
      ? openAIStyle('groq', 'https://api.groq.com/openai/v1/chat/completions', { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, GROQ_MODELS, system, user, options, signal)
      : (async function* () { throw new Error('no groq key'); })(),
    // APINEX last: its models were all failing (not found / no credit) in Dec 2026
    () => process.env.APINEX_API_KEY
      ? openAIStyle('apinex', `${APINEX_BASE}/chat/completions`, { Authorization: `Bearer ${process.env.APINEX_API_KEY}` }, APINEX_MODELS, system, user, options, signal)
      : (async function* () { throw new Error('no apinex key'); })(),
  ];
  for (const make of providers) {
    let produced = false;
    try {
      for await (const chunk of withFirstChunkTimeout(make(), 9000)) { produced = true; yield chunk; }
      if (produced) return;
    } catch (e) {
      if (produced) return; // stream broke mid-way: keep what we sent
      if (signal.aborted) return;
    }
  }
}
