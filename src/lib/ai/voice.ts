'use client';
import { getTeacher, TEACHERS } from './teachers';
import { LOCALES, resolveVoiceName } from '@/lib/voice/config';
import { resolveSpeechLang, speechText, splitSentences } from '@/lib/voice/language';
import { getVoiceSettings } from '@/lib/voice/settings';

export interface VoiceOption { id: string; name: string; gender: 'male' | 'female'; language: string }
export interface SpeechFrame { active: boolean; mouth: number; rounded: number; word: string }
export interface PlayVoiceOptions {
  text: string; voice?: string; teacherId?: string; speed?: number; pitch?: number;
  /** App language code from Settings ('en', 'hi', 'te', ...). */
  lang?: string;
  gender?: 'male' | 'female'; onStart?: () => void; onEnd?: () => void;
  onError?: (err: unknown) => void; onBoundary?: (word: string, charIndex: number) => void;
  /** Called as each sentence starts playing, for captions. */
  onSentence?: (sentence: string, lang: string) => void;
}
export interface StopPlaybackHandle { stop: () => void; pause?: () => void; resume?: () => void }

interface Session extends Required<Pick<StopPlaybackHandle, 'stop' | 'pause' | 'resume'>> {}
let current: Session | null = null;
let frame: SpeechFrame = { active: false, mouth: 0, rounded: 0, word: '' };
export const getSpeechFrame = () => frame;
export const sanitizeSpeechText = speechText;
export async function getSupportedVoices(): Promise<VoiceOption[]> {
  return TEACHERS.map(t => ({ id: t.voice, name: t.name, gender: t.gender, language: t.voice.split('-').slice(0, 2).join('-') }));
}
export const isVoiceActive = () => current !== null;
export const pauseVoice = () => current?.pause();
export const resumeVoice = () => current?.resume();
export function stopAllVoicePlayback() {
  const s = current; current = null; s?.stop();
  frame = { active: false, mouth: 0, rounded: 0, word: '' };
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
}

// One <audio> element, unlocked by the first tap: iOS and Android refuse play() that
// does not follow a user gesture, and our audio arrives after a network request.
let player: HTMLAudioElement | null = null;
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const getPlayer = () => (player ||= new Audio());
if (typeof window !== 'undefined') {
  const unlock = () => {
    const a = getPlayer();
    if (!a.src) { a.src = SILENCE; a.play().catch(() => {}); }
    window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
}

// Audio cache: memory, then Cache Storage so replays cost nothing after a reload
const memory = new Map<string, Blob>();
const STORE = 'aura-tts-v1';
let notConfiguredUntil = 0;
const cacheUrl = (key: string) => `/__tts/${encodeURIComponent(key)}`;

async function fetchAudio(text: string, teacherId: string, lang: string, voice: string, signal: AbortSignal): Promise<Blob | null> {
  const key = `${lang}|${voice}|${text}`;
  const inMemory = memory.get(key);
  if (inMemory) return inMemory;
  let store: Cache | null = null;
  try { store = await caches.open(STORE); const hit = await store.match(cacheUrl(key)); if (hit) { const b = await hit.blob(); memory.set(key, b); return b; } } catch { /* private mode */ }
  if (Date.now() < notConfiguredUntil) return null;
  const c = new AbortController();
  const abort = () => c.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 22000);
  try {
    const res = await fetch('/api/teacher-voice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, teacherId, lang, voice }), signal: c.signal });
    const data = await res.json();
    if (!res.ok || !data.audio) { if (data.configured === false) notConfiguredUntil = Date.now() + 60_000; return null; }
    const bytes = Uint8Array.from(atob(data.audio), ch => ch.charCodeAt(0));
    const blob = new Blob([bytes], { type: data.mime || 'audio/mpeg' });
    memory.set(key, blob);
    if (memory.size > 150) memory.delete(memory.keys().next().value as string);
    try {
      if (store) {
        await store.put(cacheUrl(key), new Response(blob, { headers: { 'Content-Type': blob.type } }));
        const keys = await store.keys(); if (keys.length > 300) await Promise.all(keys.slice(0, keys.length - 300).map(k => store!.delete(k)));
      }
    } catch { /* quota */ }
    return blob;
  } catch { return null; } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
}

/** Loudness of the recording in 40 ms steps (0..1), so the mouth follows the real speech. */
const ENVELOPE_STEP = 0.04;
async function loudness(blob: Blob): Promise<number[] | null> {
  try {
    const Ctx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    const audio = await new Ctx(1, 1, 24000).decodeAudioData(await blob.arrayBuffer());
    const data = audio.getChannelData(0), size = Math.max(1, Math.round(audio.sampleRate * ENVELOPE_STEP));
    const rms: number[] = [];
    for (let i = 0; i < data.length; i += size) {
      let sum = 0; const end = Math.min(data.length, i + size);
      for (let j = i; j < end; j++) sum += data[j] * data[j];
      rms.push(Math.sqrt(sum / (end - i)));
    }
    const peak = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 0;
    return peak > 0 ? rms.map(x => Math.min(1, x / peak)) : null;
  } catch { return null; }
}

async function deviceVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  if (!synth) return [];
  if (!synth.getVoices().length) await new Promise<void>(resolve => {
    const done = () => { clearTimeout(t); synth.removeEventListener('voiceschanged', done); resolve(); };
    const t = window.setTimeout(done, 700);
    synth.addEventListener('voiceschanged', done, { once: true });
  });
  return synth.getVoices();
}
/** A device voice for this language, or null. Never a voice of another language. */
export function pickDeviceVoice(voices: SpeechSynthesisVoice[], lang: string, gender: 'male' | 'female', preferred: string[]): SpeechSynthesisVoice | null {
  const local = voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith(lang === 'zh' ? 'zh' : `${lang}-`) || v.lang.toLowerCase() === lang);
  if (!local.length) return null;
  const female = /female|zira|hazel|samantha|jenny|aria|susan|sonia|karen|heera|swara|shruti|pallavi|kalpana|veena/i;
  const male = /\bmale|david|george|guy|ryan|daniel|alex|ravi|hemant|madhur|mohan|valluvar|prabhat/i;
  return preferred.map(n => local.find(v => v.name.toLowerCase().includes(n.toLowerCase()))).find(Boolean)
    || local.find(v => (gender === 'female' ? female : male).test(v.name)) || local[0];
}

export function playAuraVoice(options: PlayVoiceOptions): StopPlaybackHandle {
  stopAllVoicePlayback();
  const text = speechText(options.text);
  const teacher = getTeacher(options.teacherId || TEACHERS.find(t => t.voice === options.voice)?.id || (options.gender === 'male' ? 'coach' : 'professor'));
  if (!text || typeof window === 'undefined') { options.onEnd?.(); return { stop() {} }; }
  const settings = getVoiceSettings();
  const voice = resolveVoiceName(teacher.id, settings.voices[teacher.id]);
  const speed = Math.max(0.5, Math.min(1.75, (options.speed || 1) * teacher.rate));
  const sentences = splitSentences(text).map(s => ({ ...s, lang: resolveSpeechLang(s.text, { appLang: options.lang, override: settings.language, autoDetect: settings.autoDetect }) }));

  const controller = new AbortController();
  let cancelled = false, paused = false, started = false, ended = false, warned = false, raf = 0;
  let wake: (() => void) | null = null;      // resolves waitWhilePaused
  let interrupt: (() => void) | null = null; // ends the sentence being spoken
  let sounding: 'audio' | 'device' | null = null;
  const pending = new Map<number, Promise<Blob | null>>();
  const load = (i: number) => {
    if (i >= sentences.length || pending.has(i)) return pending.get(i);
    const s = sentences[i];
    const p = fetchAudio(s.text, teacher.id, LOCALES[s.lang] ? s.lang : 'en', voice, controller.signal);
    pending.set(i, p); return p;
  };

  const finish = () => {
    if (ended) return; ended = true;
    cancelAnimationFrame(raf); frame = { active: false, mouth: 0, rounded: 0, word: '' };
    if (current === session) current = null;
    options.onEnd?.();
  };
  const session: Session = {
    stop() { cancelled = true; controller.abort(); if (sounding === 'audio') getPlayer().pause(); if (sounding === 'device') window.speechSynthesis.cancel(); interrupt?.(); wake?.(); finish(); },
    pause() {
      if (paused || ended) return; paused = true; frame.active = false;
      if (sounding === 'audio') getPlayer().pause();
      // speechSynthesis.pause() is unreliable on Android: stop, and repeat the sentence on resume
      if (sounding === 'device') { window.speechSynthesis.cancel(); interrupt?.(); }
    },
    resume() {
      if (!paused) return; paused = false; frame.active = true;
      if (sounding === 'audio') getPlayer().play().catch(() => interrupt?.());
      wake?.(); wake = null;
    },
  };
  current = session;

  const speaking = (s: (typeof sentences)[number]) => {
    if (!started) { started = true; options.onStart?.(); }
    options.onSentence?.(s.text, s.lang);
  };
  // word highlighting and mouth movement, estimated from the playback position
  const animate = (s: (typeof sentences)[number], progress: () => number, level?: () => number | undefined) => {
    const words = Array.from(s.text.matchAll(/\S+/g));
    let last = -1; const t0 = performance.now();
    const tick = () => {
      if (cancelled || ended) return;
      if (!paused && words.length) {
        const i = Math.min(words.length - 1, Math.floor(progress() * words.length));
        if (i !== last) { last = i; frame.word = words[i][0]; options.onBoundary?.(words[i][0], s.start + (words[i].index || 0)); }
        frame.active = true;
        // real loudness when we have the recording; device voices expose no audio, so estimate
        const heard = level?.();
        const goal = heard ?? 0.12 + Math.max(0, Math.sin((performance.now() - t0) / 1000 * 22 * speed)) * 0.6;
        frame.mouth += (goal - frame.mouth) * (heard === undefined ? 0.4 : 0.6);
        frame.rounded = /[ou]/i.test(frame.word) ? 0.6 : 0.05;
      }
      raf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf); tick();
  };

  const playBlob = (blob: Blob, s: (typeof sentences)[number]) => new Promise<boolean>(resolve => {
    const a = getPlayer(); const url = URL.createObjectURL(blob);
    let settled = false;
    const done = (ok: boolean) => { if (settled) return; settled = true; a.onended = a.onerror = a.onplaying = null; interrupt = null; sounding = null; cancelAnimationFrame(raf); URL.revokeObjectURL(url); resolve(ok); };
    interrupt = () => done(true);
    a.onended = () => done(true); a.onerror = () => done(false);
    let env: number[] | null = null;
    loudness(blob).then(e => { env = e; });
    a.onplaying = () => { speaking(s); animate(s, () => (a.duration ? a.currentTime / a.duration : 0), () => env?.[Math.floor(a.currentTime / ENVELOPE_STEP)]); };
    a.src = url; a.defaultPlaybackRate = speed; a.playbackRate = speed; a.volume = getVoiceSettings().volume;
    sounding = 'audio';
    a.play().then(() => { if (paused) a.pause(); }).catch(e => { if (e?.name !== 'AbortError') done(false); });
  });

  const speakDevice = async (s: (typeof sentences)[number]): Promise<'spoken' | 'unavailable'> => {
    const picked = pickDeviceVoice(await deviceVoices(), s.lang, teacher.gender, teacher.browserVoices);
    // English always has a usable default; other languages need a matching installed voice
    if (cancelled || (!picked && s.lang !== 'en') || !window.speechSynthesis) return 'unavailable';
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(s.text);
      u.voice = picked; u.lang = picked?.lang || LOCALES[s.lang] || s.lang;
      u.rate = speed; u.pitch = options.pitch ?? teacher.pitch; u.volume = getVoiceSettings().volume;
      let settled = false, guard = 0;
      const done = (ok: boolean) => { if (settled) return; settled = true; clearTimeout(guard); interrupt = null; sounding = null; cancelAnimationFrame(raf); resolve(ok ? 'spoken' : 'unavailable'); };
      interrupt = () => done(true);
      const t0 = performance.now(), estimate = Math.max(1200, (s.text.length / (13 * speed)) * 1000);
      u.onstart = () => { speaking(s); animate(s, () => (performance.now() - t0) / estimate); };
      u.onend = () => done(true); u.onerror = () => done(false);
      guard = window.setTimeout(() => done(true), estimate * 2 + 4000);
      sounding = 'device';
      window.speechSynthesis.speak(u);
    });
  };

  const waitWhilePaused = async () => { while (paused && !cancelled) await new Promise<void>(r => { wake = r; }); };

  (async () => {
    for (let i = 0; i < sentences.length && !cancelled; i++) {
      const s = sentences[i];
      const blobPromise = load(i)!;
      const blob = await blobPromise;
      load(i + 1); // one sentence ahead: no gap, and little is wasted if the student stops
      await waitWhilePaused();
      if (cancelled) return;
      if (blob && await playBlob(blob, s)) { await waitWhilePaused(); continue; }
      if (cancelled) return;
      for (;;) {
        const result = await speakDevice(s);
        if (paused && !cancelled) { await waitWhilePaused(); continue; } // repeat the interrupted sentence
        if (result === 'unavailable' && !warned && !cancelled) {
          warned = true;
          window.dispatchEvent(new CustomEvent('aura:voice-unavailable', { detail: { lang: s.lang } }));
          options.onError?.(new Error(`No ${s.lang} voice available`));
        }
        break;
      }
    }
    if (!cancelled) finish();
  })();

  return session;
}
