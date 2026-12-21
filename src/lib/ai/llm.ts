/**
 * Centralized Multi-Provider LLM Engine for AuraCareer
 * Order everywhere: 1. OpenRouter  2. Google Gemini  3. Groq  4. APINEX (last: its models were failing in Dec 2026)
 * Each provider tries its models in the order listed below. /api/health
 * probes these exact lists, so keep them here as the single source of truth.
 */

// google/gemini-2.0-flash-lite-001 was retired on OpenRouter (404), so it is no longer listed
export const OPENROUTER_MODELS = [
  'meta-llama/llama-3.3-70b-instruct',
  'qwen/qwen-2.5-coder-32b-instruct',
];

export const APINEX_BASE = (process.env.APINEX_BASE_URL || 'https://apinex.bond/v1').replace(/\/+$/, '');
export const APINEX_MODELS = (process.env.APINEX_MODELS || 'gemini-3-8-flash,deepseek-v4-flash,free-gemini-3-8-flash').split(',').map(m => m.trim()).filter(Boolean);

export function geminiModels(): string[] {
  // 2.5 Flash first: gemini-flash-latest was often overloaded (503) or timing out in Dec 2026
  return [...(process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : []), 'gemini-2.5-flash', 'gemini-flash-latest'];
}

export const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMOptions {
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  deadlineAt?: number;
  /** generateStructuredJSON only: a reply missing any of these keys counts as a failure and the next provider is tried */
  requiredKeys?: string[];
}

/**
 * Models that answered "not found", "no credit" or "bad key" are skipped for a while in this
 * server instance, and overloaded ones (429/503) for a minute, so a dead model doesn't add
 * seconds to every request. Exported so the streaming path shares the same memory.
 */
const deadUntil = new Map<string, number>();
export function isModelResting(provider: string, model: string): boolean {
  const now = Date.now();
  const t = deadUntil.get(`${provider}:${model}`);
  const all = deadUntil.get(`${provider}:*`);
  return (!!t && t > now) || (!!all && all > now);
}
export function noteModelStatus(provider: string, model: string, status: number) {
  // 402 means the account has no balance, so every model of that provider fails: skip them all for an hour.
  if (status === 402) { deadUntil.set(`${provider}:*`, Date.now() + 60 * 60_000); return; }
  // 404 means the model was removed; it will not come back within minutes.
  const ms = status === 404 ? 6 * 60 * 60_000 : [401, 403].includes(status) ? 10 * 60_000 : [429, 503].includes(status) ? 60_000 : 0;
  if (ms) deadUntil.set(`${provider}:${model}`, Date.now() + ms);
}

/** Gemini 2.5 Flash spends output tokens on hidden "thinking" unless told not to, which can cut answers short. */
export function geminiThinkingConfig(model: string): Record<string, unknown> | undefined {
  return /2\.5-flash/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : undefined;
}

function providerTimeout(options: LLMOptions, maximum: number) {
  return Math.max(1, Math.min(maximum, (options.deadlineAt || Date.now() + maximum) - Date.now()));
}

/**
 * Strips markdown fences, quotes, and cleans raw LLM text for JSON parsing
 */
export function cleanJSONString(raw: string): string {
  let text = raw.trim();
  if (text.startsWith('```json')) {
    text = text.slice(7);
  } else if (text.startsWith('```')) {
    text = text.slice(3);
  }
  if (text.endsWith('```')) {
    text = text.slice(0, -3);
  }
  text = text.trim();

  // Find first '{' or '[' and last '}' or ']'
  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');
  let startIdx = 0;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace !== -1 && lastBrace > startIdx) {
      text = text.substring(startIdx, lastBrace + 1);
    } else {
      text = text.substring(startIdx);
    }
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    const lastBracket = text.lastIndexOf(']');
    if (lastBracket !== -1 && lastBracket > startIdx) {
      text = text.substring(startIdx, lastBracket + 1);
    } else {
      text = text.substring(startIdx);
    }
  }

  // Remove any trailing commas before closing braces/brackets
  text = text.replace(/,\s*([}\]])/g, '$1');

  return text.trim();
}

/**
 * Calls Google Gemini API
 */
async function callGemini(
  systemPrompt: string,
  userPrompt: string,
  options: LLMOptions = {}
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey) return null;

  const candidateModels = geminiModels();

  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;

  for (const model of candidateModels) {
    if (options.deadlineAt && Date.now() >= options.deadlineAt) return null;
    if (isModelResting('gemini', model)) continue;
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
            generationConfig: {
              temperature: options.temperature ?? 0.4,
              maxOutputTokens: options.maxTokens ?? 4096,
              responseMimeType: options.jsonMode ? 'application/json' : undefined,
              ...geminiThinkingConfig(model),
            },
          }),
          signal: AbortSignal.timeout(providerTimeout(options, 10000)),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim().length > 0) {
          return text.trim();
        }
      } else {
        const errData = await res.json().catch(() => null);
        noteModelStatus('gemini', model, res.status);
        console.warn(`Gemini model ${model} returned ${res.status}:`, errData?.error?.message || res.statusText);
      }
    } catch (err: any) {
      if (err?.name === 'TimeoutError') noteModelStatus('gemini', model, 503);
      console.warn(`Gemini call error on ${model}:`, err?.message || err);
    }
  }

  return null;
}

/**
 * Calls Groq API
 */
async function callGroq(
  systemPrompt: string,
  userPrompt: string,
  options: LLMOptions = {}
): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const candidateModels = GROQ_MODELS.map(id => ({ id, maxTok: 4096 }));

  const safeSystem = systemPrompt.slice(0, 18000);
  const safeUser = userPrompt.slice(0, 8000);

  const messages = [
    ...(safeSystem ? [{ role: 'system', content: safeSystem }] : []),
    { role: 'user', content: safeUser },
  ];

  for (const { id: model, maxTok } of candidateModels) {
    if (options.deadlineAt && Date.now() >= options.deadlineAt) return null;
    if (isModelResting('groq', model)) continue;
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options.temperature ?? 0.5,
          max_tokens: Math.min(options.maxTokens ?? 4096, maxTok),
          response_format: options.jsonMode ? { type: 'json_object' } : undefined,
        }),
        signal: AbortSignal.timeout(providerTimeout(options, 8000)),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text && text.trim().length > 0) {
          return text.trim();
        }
      } else {
        const errData = await res.json().catch(() => null);
        noteModelStatus('groq', model, res.status);
        console.warn(`Groq model ${model} returned ${res.status}:`, errData?.error?.message || res.statusText);
      }
    } catch (err: any) {
      if (err?.name === 'TimeoutError') noteModelStatus('groq', model, 503);
      console.warn(`Groq call error on ${model}:`, err?.message || err);
    }
  }

  return null;
}

/**
 * Calls OpenRouter API
 */
async function callOpenRouter(
  systemPrompt: string,
  userPrompt: string,
  options: LLMOptions = {}
): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;

  const candidateModels = OPENROUTER_MODELS;

  const messages = [
    ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt.slice(0, 18000) }] : []),
    { role: 'user' as const, content: userPrompt.slice(0, 14000) },
  ];

  for (const model of candidateModels) {
    if (options.deadlineAt && Date.now() >= options.deadlineAt) return null;
    if (isModelResting('openrouter', model)) continue;
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://aura-career.vercel.app',
          'X-Title': 'AuraCareer',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options.temperature ?? 0.6,
          max_tokens: options.maxTokens ?? 4096,
          response_format: options.jsonMode ? { type: 'json_object' } : undefined,
        }),
        signal: AbortSignal.timeout(providerTimeout(options, 8000)),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text && text.trim().length > 0) {
          return text.trim();
        }
      } else {
        const errData = await res.json().catch(() => null);
        noteModelStatus('openrouter', model, res.status);
        console.warn(`OpenRouter model ${model} returned ${res.status}:`, errData?.error?.message || res.statusText);
      }
    } catch (err: any) {
      if (err?.name === 'TimeoutError') noteModelStatus('openrouter', model, 503);
      console.warn(`OpenRouter call error on ${model}:`, err?.message || err);
    }
  }

  return null;
}

async function callApinex(systemPrompt: string, userPrompt: string, options: LLMOptions = {}): Promise<string | null> {
  const apiKey = process.env.APINEX_API_KEY;
  if (!apiKey) return null;
  const messages = [
    ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt.slice(0, 18000) }] : []),
    { role: 'user' as const, content: userPrompt.slice(0, 14000) },
  ];
  for (const model of APINEX_MODELS) {
    if (options.deadlineAt && Date.now() >= options.deadlineAt) return null;
    if (isModelResting('apinex', model)) continue;
    try {
      const res = await fetch(`${APINEX_BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: options.temperature ?? 0.6, max_tokens: options.maxTokens ?? 4096, response_format: options.jsonMode ? { type: 'json_object' } : undefined }),
        signal: AbortSignal.timeout(providerTimeout(options, 8000)),
      });
      if (res.ok) {
        const text = (await res.json())?.choices?.[0]?.message?.content;
        if (text && text.trim()) return text.trim();
      } else { noteModelStatus('apinex', model, res.status); console.warn(`APINEX ${model} returned ${res.status}`); }
    } catch (err: any) { if (err?.name === 'TimeoutError') noteModelStatus('apinex', model, 503);
      console.warn(`APINEX error on ${model}:`, err?.message || err); }
  }
  return null;
}

/**
 * Generates text using the best available LLM provider
 * Priority: 1. OpenRouter -> 2. Gemini -> 3. Groq -> 4. APINEX
 */
export async function generateLLMText(
  systemPrompt: string,
  userPrompt: string,
  options: LLMOptions = {}
): Promise<string | null> {
  // 1. OpenRouter first (latest key), then Gemini and Groq as fallbacks
  const openRouterRes = await callOpenRouter(systemPrompt, userPrompt, options);
  if (openRouterRes) return openRouterRes;

  const geminiRes = await callGemini(systemPrompt, userPrompt, options);
  if (geminiRes) return geminiRes;

  const groqRes = await callGroq(systemPrompt, userPrompt, options);
  if (groqRes) return groqRes;

  const apinexRes = await callApinex(systemPrompt, userPrompt, options);
  if (apinexRes) return apinexRes;

  return null;
}

/**
 * Attempts to safely parse or recover JSON from raw LLM text
 */
function tryParseOrRecoverJSON<T>(rawText: string, allowAnswerRecovery = true): T | null {
  if (!rawText) return null;

  // Attempt 1: Standard cleaned parse
  try {
    const cleaned = cleanJSONString(rawText);
    return JSON.parse(cleaned) as T;
  } catch {
    // Continue to recovery
  }

  // Attempt 2: Extract innermost JSON object or array
  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (jsonMatch) {
      // Fix unescaped control chars
      const sanitized = jsonMatch[0]
        .replace(/[\u0000-\u001F]+/g, (match) => {
          if (match.includes('\n')) return '\\n';
          if (match.includes('\r')) return '\\r';
          if (match.includes('\t')) return '\\t';
          return '';
        })
        .replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(sanitized) as T;
    }
  } catch {
    // Continue to recovery
  }

  // Attempt 3: Regex extraction for key fields if the output is an answer payload
  if (!allowAnswerRecovery) return null;
  try {
    const answerMatch = rawText.match(/"answer"\s*:\s*"([\s\S]*?)(?:",\s*"[a-zA-Z]|\s*"$|\s*})/);
    const codeMatch = rawText.match(/```(?:\w+)?\n([\s\S]*?)```/);
    const mermaidMatch = rawText.match(/```mermaid\n([\s\S]*?)```/);

    if (answerMatch || rawText.includes('###') || rawText.includes('```')) {
      const fallbackObj: any = {
        answer: answerMatch ? answerMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"') : rawText,
        codeSnippet: codeMatch ? codeMatch[1].trim() : undefined,
        speech: 'Here is the direct concept breakdown with visual flow and code.',
      };
      return fallbackObj as T;
    }
  } catch {
    // Failed all recovery
  }

  return null;
}

/**
 * Generates and parses structured JSON from LLM with multi-provider fallback loop
 */
export async function generateStructuredJSON<T>(
  systemPrompt: string,
  userPrompt: string,
  fallbackGenerator?: () => T,
  options: LLMOptions = {}
): Promise<T> {
  const jsonOptions: LLMOptions = { ...options, jsonMode: true, deadlineAt: options.deadlineAt || Date.now() + 40000 };

  // Same order as generateLLMText: OpenRouter -> Gemini -> Groq
  const providers: [string, typeof callOpenRouter][] = [
    ['OpenRouter', callOpenRouter],
    ['Gemini', callGemini],
    ['Groq', callGroq],
    ['APINEX', callApinex],
  ];
  const required = options.requiredKeys || [];
  const usable = (v: unknown) => !!v && typeof v === 'object' &&
    required.every(k => (v as Record<string, unknown>)[k] !== undefined && (v as Record<string, unknown>)[k] !== null);
  for (const [name, call] of providers) {
    try {
      const text = await call(systemPrompt, userPrompt, jsonOptions);
      if (text) {
        // when the caller names the keys it needs, never accept the loose "answer" recovery
        const parsed = tryParseOrRecoverJSON<T>(text, required.length === 0);
        if (parsed && usable(parsed)) return parsed;
        console.warn(`[LLM] ${name} returned text that was not the expected JSON`);
      }
    } catch (err) {
      console.warn(`[LLM] ${name} structured generation failed:`, err);
    }
  }

  // Final fallback
  if (fallbackGenerator) {
    return fallbackGenerator();
  }

  throw new Error('All LLM providers failed and no fallback was provided');
}
