/** Script-based language detection and sentence splitting for speech. */

const SCRIPTS: Array<[string, RegExp]> = [
  ['te', /[\u0C00-\u0C7F]/g], ['ta', /[\u0B80-\u0BFF]/g], ['hi', /[\u0900-\u097F]/g], ['kn', /[\u0C80-\u0CFF]/g],
  ['ar', /[\u0600-\u06FF]/g], ['ru', /[\u0400-\u04FF]/g], ['ko', /[\uAC00-\uD7AF]/g], ['ja', /[\u3040-\u30FF]/g], ['zh', /[\u4E00-\u9FFF]/g],
];
const LATIN_LANGS = ['en', 'es', 'fr', 'de', 'pt', 'it'];

/**
 * A sentence with a meaningful share of a non-Latin script belongs to that
 * language, even when it mixes in English terms (code-switching). Romanised
 * Hindi/Telugu/Tamil (Latin letters) cannot be told apart and reads as English.
 */
export function detectScriptLanguage(text: string): string | null {
  const latin = (text.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  let best: string | null = null, count = 0;
  for (const [lang, re] of SCRIPTS) {
    const n = (text.match(re) || []).length;
    if (n > count) { best = lang; count = n; }
  }
  // Japanese mixes kana with Han characters
  if (best === 'zh' && /[\u3040-\u30FF]/.test(text)) best = 'ja';
  return best && count / (count + latin) >= 0.2 ? best : null;
}

export interface LangChoice { appLang?: string; override?: string; autoDetect?: boolean }

/** Which voice language should read this sentence. Never picks a voice that cannot read the script. */
export function resolveSpeechLang(text: string, { appLang = 'en', override = 'app', autoDetect = true }: LangChoice): string {
  const chosen = override && override !== 'app' ? override : appLang;
  const script = detectScriptLanguage(text);
  if (script) return script;
  if (!/[A-Za-z\u00C0-\u024F]/.test(text)) return chosen; // digits or symbols only
  // Latin text: a Latin-script choice wins; otherwise it is English
  if (!autoDetect && LATIN_LANGS.includes(chosen)) return chosen;
  return LATIN_LANGS.includes(chosen) ? chosen : 'en';
}

export function speechText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\$?\bO\(([^)]{1,20})\)\$?/g, 'O of $1')
    .replace(/[#*_~`$]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\n+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Sentence { text: string; start: number }
const MAX = 300, MIN = 20;

/** Split into sentences (handles the Hindi danda); short fragments are joined, long ones cut at a comma or space. */
export function splitSentences(text: string): Sentence[] {
  const raw: Sentence[] = [];
  const re = /[^]*?(?:[.!?।॥](?=\s|$)|$)\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m[0]) {
    // "e.g." and "i.e." are not sentence ends
    const prev = raw[raw.length - 1];
    if (prev && /\b(e\.g|i\.e|vs|etc)\.\s*$/i.test(prev.text)) prev.text += m[0];
    else raw.push({ text: m[0], start: m.index });
  }
  const out: Sentence[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (prev && prev.text.trim().length < MIN && prev.text.length + s.text.length <= MAX) prev.text += s.text;
    else out.push({ ...s });
  }
  return out.flatMap(cut).map(s => ({ text: s.text.trim(), start: s.start })).filter(s => /[\p{L}\p{N}]/u.test(s.text));
}
function cut(s: Sentence): Sentence[] {
  if (s.text.length <= MAX) return [s];
  const head = s.text.slice(0, MAX);
  let at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '));
  if (at < 80) at = head.lastIndexOf(' ');
  if (at < 80) at = MAX - 1;
  return [{ text: s.text.slice(0, at + 1), start: s.start }, ...cut({ text: s.text.slice(at + 1), start: s.start + at + 1 })];
}

/** Sentences that are certainly finished in a paragraph that is still streaming. */
export function completeSentences(partial: string): string[] {
  const end = /^[^]*[.!?।॥](?=\s)/.exec(partial);
  return end ? splitSentences(end[0]).map(s => s.text) : [];
}
