/**
 * Teacher voice identities, shared by the browser and the /api/teacher-voice route.
 *
 * Google Cloud "Chirp 3: HD" and Gemini TTS use the same 30 voice names, so one
 * name per teacher keeps the same voice identity in every language.
 */
import type { TeacherId } from '@/lib/ai/teachers';

export const VOICE_LANGS = ['en', 'hi', 'te', 'ta'] as const;
export type VoiceLang = (typeof VOICE_LANGS)[number];
export const VOICE_LANG_LABEL: Record<VoiceLang, string> = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil' };

/** BCP-47 tag per app language code. */
export const LOCALES: Record<string, string> = {
  en: 'en-IN', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN', kn: 'kn-IN', es: 'es-ES', fr: 'fr-FR', de: 'de-DE',
  it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU', ja: 'ja-JP', ko: 'ko-KR', zh: 'cmn-CN', ar: 'ar-XA',
};

export const VOICE_NAMES = {
  female: ['Sulafat', 'Laomedeia', 'Kore', 'Aoede', 'Callirrhoe', 'Leda', 'Zephyr', 'Achernar', 'Autonoe', 'Despina', 'Erinome', 'Gacrux', 'Pulcherrima', 'Vindemiatrix'],
  male: ['Charon', 'Iapetus', 'Algenib', 'Orus', 'Fenrir', 'Puck', 'Achird', 'Algieba', 'Alnilam', 'Enceladus', 'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Umbriel', 'Zubenelgenubi'],
} as const;

export interface VoiceProfile {
  gender: 'female' | 'male';
  /** Chirp 3 HD / Gemini prebuilt voice name */
  voice: string;
  /** Delivery direction (used by Gemini TTS) */
  style: string;
  /** Optional self-hosted Kokoro voice, English only */
  kokoro: string;
}

// Keys are the ids in lib/ai/teachers.ts; the comment names the person.
export const VOICE_PROFILES: Record<TeacherId, VoiceProfile> = {
  coach: { gender: 'male', voice: 'Charon', style: 'deep, mature, measured and natural teaching voice', kokoro: 'am_michael' }, // Madhu
  simplifier: { gender: 'female', voice: 'Laomedeia', style: 'energetic, upbeat and encouraging', kokoro: 'af_bella' }, // Srihita
  professor: { gender: 'female', voice: 'Sulafat', style: 'warm, friendly and conversational', kokoro: 'af_heart' }, // Pravalika
  friend: { gender: 'female', voice: 'Kore', style: 'professional and confident', kokoro: 'af_sarah' }, // Navya
  expert: { gender: 'male', voice: 'Iapetus', style: 'calm, clear and patient explanation', kokoro: 'am_puck' }, // Rajeev
};

/** A student's chosen voice is accepted only if it matches the teacher's gender. */
export function resolveVoiceName(teacherId: TeacherId, requested?: string): string {
  const p = VOICE_PROFILES[teacherId];
  return requested && (VOICE_NAMES[p.gender] as readonly string[]).includes(requested) ? requested : p.voice;
}

export const PREVIEW_TEXT: Record<VoiceLang, (name: string) => string> = {
  en: n => `Hello, I am ${n}. Let us learn something new today.`,
  hi: n => `नमस्ते, मैं ${n} हूँ। आज हम कुछ नया सीखेंगे।`,
  te: n => `నమస్తే, నేను ${n}. ఈ రోజు మనం ఒక కొత్త విషయం నేర్చుకుందాం.`,
  ta: n => `வணக்கம், நான் ${n}. இன்று நாம் ஒரு புதிய விஷயம் கற்போம்.`,
};
