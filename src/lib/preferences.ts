'use client';

/**
 * User preferences saved on the Settings page and read by the rest of the app.
 * Everything lives in localStorage; a 'aura:prefs' event tells open pages that
 * something changed.
 */

export type FontSize = 'small' | 'medium' | 'large';
export interface AudioPrefs { voiceSpeed: number; autoPlay: boolean }
export interface NotificationPrefs { learning: boolean; achievements: boolean; community: boolean; suggestions: boolean }

const KEYS = { font: 'settings_fontsize', audio: 'settings_audio', notifications: 'settings_notifications' } as const;
export const DEFAULT_AUDIO: AudioPrefs = { voiceSpeed: 1, autoPlay: true };
export const DEFAULT_NOTIFICATIONS: NotificationPrefs = { learning: true, achievements: true, community: true, suggestions: true };

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const raw = localStorage.getItem(key); return raw ? { ...fallback, ...JSON.parse(raw) } : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch { /* storage full or blocked */ }
  try { window.dispatchEvent(new CustomEvent('aura:prefs', { detail: { key } })); } catch { /* noop */ }
}

// ── Text size ────────────────────────────────────────────────────────────────
const FONT_PX: Record<FontSize, string> = { small: '14px', medium: '16px', large: '18px' };
export function getFontSize(): FontSize {
  if (typeof window === 'undefined') return 'medium';
  const v = localStorage.getItem(KEYS.font);
  return v === 'small' || v === 'large' ? v : 'medium';
}
/** Tailwind sizes are rem-based, so changing the root size scales the whole UI. */
export function applyFontSize(size: FontSize = getFontSize()) {
  if (typeof document !== 'undefined') document.documentElement.style.fontSize = FONT_PX[size];
}
export function setFontSize(size: FontSize) { write(KEYS.font, size); applyFontSize(size); }

// ── Teacher voice ────────────────────────────────────────────────────────────
export function getAudioPrefs(): AudioPrefs {
  const p = read<AudioPrefs>(KEYS.audio, DEFAULT_AUDIO);
  return { voiceSpeed: Math.max(0.5, Math.min(1.75, Number(p.voiceSpeed) || 1)), autoPlay: p.autoPlay !== false };
}
export function setAudioPrefs(p: AudioPrefs) { write(KEYS.audio, p); }

// ── Notification categories ──────────────────────────────────────────────────
export function getNotificationPrefs(): NotificationPrefs { return read<NotificationPrefs>(KEYS.notifications, DEFAULT_NOTIFICATIONS); }
export function setNotificationPrefs(p: NotificationPrefs) { write(KEYS.notifications, p); }

// ── Language (stored by LanguageContext) ─────────────────────────────────────
const BCP47: Record<string, string> = {
  en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN', kn: 'kn-IN',
  zh: 'cmn-CN', ja: 'ja-JP', ar: 'ar-XA', pt: 'pt-BR', ru: 'ru-RU', it: 'it-IT', ko: 'ko-KR',
};
const NAMES: Record<string, string> = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada',
  zh: 'Chinese (Simplified)', ja: 'Japanese', ar: 'Arabic', pt: 'Portuguese', ru: 'Russian', it: 'Italian', ko: 'Korean',
};
export function getLanguageCode(): string {
  if (typeof window === 'undefined') return 'en';
  return localStorage.getItem('aura_preferred_language') || 'en';
}
export const languageTag = (code: string) => BCP47[code] || 'en-US';
export const languageName = (code: string) => NAMES[code] || 'English';
