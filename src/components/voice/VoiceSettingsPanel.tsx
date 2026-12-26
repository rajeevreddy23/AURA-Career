'use client';

import React, { useEffect, useState } from 'react';
import { Play, Square, Volume2 } from 'lucide-react';
import { playAuraVoice, stopAllVoicePlayback, pickDeviceVoice } from '@/lib/ai/voice';
import { TEACHERS } from '@/lib/ai/teachers';
import { PREVIEW_TEXT, VOICE_LANGS, VOICE_LANG_LABEL, VOICE_NAMES, VOICE_PROFILES, resolveVoiceName, type VoiceLang } from '@/lib/voice/config';
import { DEFAULT_VOICE_SETTINGS, getVoiceSettings, saveSpeed, setVoiceSettings, type VoiceSettings } from '@/lib/voice/settings';
import { getAudioPrefs } from '@/lib/preferences';

const select = 'h-9 rounded-xl border border-border bg-card px-2 text-xs text-foreground';

export default function VoiceSettingsPanel({ onSpeedChange, hideSpeed }: { onSpeedChange?: (speed: number) => void; hideSpeed?: boolean }) {
  const [s, setS] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [speed, setSpeed] = useState(1);
  const [previewLang, setPreviewLang] = useState<VoiceLang>('en');
  const [playing, setPlaying] = useState('');
  const [status, setStatus] = useState<Record<string, string>>({});

  useEffect(() => {
    const v = getVoiceSettings();
    setS(v); setSpeed(getAudioPrefs().voiceSpeed);
    if (v.language !== 'app') setPreviewLang(v.language);
    let alive = true;
    const check = async () => {
      let providers: Record<string, string[]> = {};
      try { providers = (await (await fetch('/api/teacher-voice')).json()).providers || {}; } catch { /* offline */ }
      const device = window.speechSynthesis?.getVoices() || [];
      if (alive) setStatus(Object.fromEntries(VOICE_LANGS.map(l => [l,
        providers[l]?.length ? 'server voice' : l === 'en' || pickDeviceVoice(device, l, 'female', []) ? 'device voice' : 'no voice on this device'])));
    };
    void check();
    window.speechSynthesis?.addEventListener('voiceschanged', check);
    const sync = () => setSpeed(getAudioPrefs().voiceSpeed);
    window.addEventListener('aura:prefs', sync);
    return () => { alive = false; window.removeEventListener('aura:prefs', sync); window.speechSynthesis?.removeEventListener('voiceschanged', check); stopAllVoicePlayback(); };
  }, []);

  const update = (patch: Partial<VoiceSettings>) => setS(setVoiceSettings(patch));
  const preview = (id: (typeof TEACHERS)[number]['id'], name: string) => {
    if (playing === id) { stopAllVoicePlayback(); return; }
    playAuraVoice({ teacherId: id, text: PREVIEW_TEXT[previewLang](name), lang: previewLang, speed: getAudioPrefs().voiceSpeed, onEnd: () => setPlaying(p => (p === id ? '' : p)) });
    setPlaying(id);
  };

  return (
    <div className="space-y-5 text-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">Teaching and voice language
          <select className={select} value={s.language} onChange={e => update({ language: e.target.value as VoiceSettings['language'] })}>
            <option value="app">Same as app language</option>
            {VOICE_LANGS.map(l => <option key={l} value={l}>{VOICE_LANG_LABEL[l]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 self-end rounded-xl border border-border px-3 py-2 text-xs font-semibold">
          <input type="checkbox" checked={s.autoDetect} onChange={e => update({ autoDetect: e.target.checked })} />
          Detect the language automatically
        </label>
        {!hideSpeed && <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">Speech speed: {speed}x
          <input type="range" min={0.75} max={1.5} step={0.05} value={speed} onChange={e => { const v = Number(e.target.value); setSpeed(v); saveSpeed(v); onSpeedChange?.(v); }} />
        </label>}
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground"><span className="flex items-center gap-1"><Volume2 className="h-3.5 w-3.5" />Volume: {Math.round(s.volume * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={e => update({ volume: Number(e.target.value) })} />
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Teacher voices</p>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Preview in
            <select className={select} value={previewLang} onChange={e => { stopAllVoicePlayback(); setPreviewLang(e.target.value as VoiceLang); }}>
              {VOICE_LANGS.map(l => <option key={l} value={l}>{VOICE_LANG_LABEL[l]}</option>)}
            </select>
          </label>
        </div>
        {status[previewLang] && <p className="text-xs text-muted-foreground">{VOICE_LANG_LABEL[previewLang]}: {status[previewLang]}{status[previewLang] === 'device voice' ? ' (teachers may sound alike)' : ''}</p>}
        {TEACHERS.map(t => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2">
            <span className="min-w-[7rem] flex-1 font-medium">{t.name}<span className="block text-[11px] font-normal text-muted-foreground">{VOICE_PROFILES[t.id].style}</span></span>
            <select className={select} aria-label={`Voice for ${t.name}`} value={resolveVoiceName(t.id, s.voices[t.id])} onChange={e => update({ voices: { ...s.voices, [t.id]: e.target.value } })}>
              {VOICE_NAMES[t.gender].map(v => <option key={v} value={v}>{v}{v === VOICE_PROFILES[t.id].voice ? ' (default)' : ''}</option>)}
            </select>
            <button type="button" onClick={() => preview(t.id, t.name)} className="flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium hover:bg-accent">
              {playing === t.id ? <><Square className="h-3 w-3" />Stop</> : <><Play className="h-3 w-3" />Preview</>}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
