'use client';
import type { TeacherId } from '@/lib/ai/teachers';
import { getAudioPrefs, setAudioPrefs } from '@/lib/preferences';

export interface VoiceSettings {
  /** 'app' follows the app language; otherwise the answer and voice language */
  language: 'app' | 'en' | 'hi' | 'te' | 'ta';
  autoDetect: boolean;
  volume: number;
  voices: Partial<Record<TeacherId, string>>;
}
export const DEFAULT_VOICE_SETTINGS: VoiceSettings = { language: 'app', autoDetect: true, volume: 1, voices: {} };
const KEY = 'settings_voice';

export function getVoiceSettings(): VoiceSettings {
  if (typeof window === 'undefined') return DEFAULT_VOICE_SETTINGS;
  try {
    const s = { ...DEFAULT_VOICE_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    return { ...s, volume: Math.max(0, Math.min(1, Number(s.volume) || 0)), voices: s.voices || {} };
  } catch { return DEFAULT_VOICE_SETTINGS; }
}
export function setVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  const next = { ...getVoiceSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('aura:prefs', { detail: { key: KEY } }));
  } catch { /* storage blocked */ }
  return next;
}
/** Speed is shared with Settings → Audio & Voice. */
export function saveSpeed(voiceSpeed: number) { setAudioPrefs({ ...getAudioPrefs(), voiceSpeed }); }
