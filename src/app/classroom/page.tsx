'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Send, Square, Mic, MicOff, Volume2, VolumeX, ListTree, Brain, Download, Moon, Sun, X, SkipForward,
  Sparkles, RefreshCw, ChevronDown, GraduationCap, Copy, Check, Pause, Play, RotateCcw, AudioLines,
} from 'lucide-react';
import { useClassroomState } from '@/hooks/useClassroomState';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { getAudioPrefs, languageTag } from '@/lib/preferences';
import { playAuraVoice, stopAllVoicePlayback, pauseVoice, resumeVoice } from '@/lib/ai/voice';
import { getVoiceSettings, setVoiceSettings, DEFAULT_VOICE_SETTINGS } from '@/lib/voice/settings';
import { detectScriptLanguage } from '@/lib/voice/language';
import { VOICE_LANGS, VOICE_LANG_LABEL } from '@/lib/voice/config';
import VoiceSettingsPanel from '@/components/voice/VoiceSettingsPanel';
import { TEACHERS, getTeacher, type TeacherId } from '@/lib/ai/teachers';
import { TEACHING_FORMATS } from '@/lib/ai/teacherStyles';
import { warmPython } from '@/lib/classroom/codeRunner';
import { logUserActivity, trackStudySeconds, recordQuizResult } from '@/lib/utils/userData';
import { BoardAnswerView, hiddenIndexes, parseBoard, speakable, type Block } from '@/components/classroom/live/BoardMarkdown';
import TeacherStage from '@/components/classroom/live/TeacherStage';
import QuizModal, { type QuizQ } from '@/components/classroom/live/QuizModal';
import type { Avatar3DGesture, Avatar3DState } from '@/components/classroom/avatarTypes';

interface LessonPos { m: number; s: number }
interface Thread { id: string; q: string; teacherId: TeacherId; md: string; streaming: boolean; revealed: number[]; at: string; failed?: boolean; lesson?: LessonPos }

const CTRL = 'flex items-center gap-1 rounded-lg border border-border px-2 py-1 font-medium text-foreground transition hover:bg-accent';
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function gestureFor(b: Block): { g: Avatar3DGesture; label: string } {
  switch (b.t) {
    case 'code': return b.lang === 'text' ? { g: 'point', label: 'Pointing at the diagram' } : { g: 'write', label: 'Writing code on the board' };
    case 'ul': case 'ol': return { g: 'count', label: 'Counting the key ideas' };
    case 'table': return { g: 'point', label: 'Pointing at the table' };
    case 'quote': return /\?|check|try|your turn|imagine/i.test(b.text) ? { g: 'think', label: 'Asking you a question' } : { g: 'explain', label: 'Explaining' };
    case 'h': return { g: 'point', label: 'Writing the heading' };
    case 'p':
      if (/\?\s*$|what (do|would|happens)|can you|think about/i.test(b.text)) return { g: 'think', label: 'Asking you to think' };
      if (/\b(look at|notice|here|this line|on the board|below|above)\b/i.test(b.text)) return { g: 'point', label: 'Pointing at the board' };
      if (/\b(first|second|third|two|three|steps?)\b/i.test(b.text)) return { g: 'count', label: 'Counting it out' };
      if (/\b(great|well done|awesome|nice|you got it)\b/i.test(b.text)) return { g: 'celebrate', label: 'Cheering you on' };
      return { g: 'explain', label: 'Explaining' };
    default: return { g: 'explain', label: 'Explaining' };
  }
}

const sentenceAt = (text: string, ci: number) => {
  const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
  let acc = 0;
  for (const p of parts) { acc += p.length; if (ci < acc) return p.trim(); }
  return parts[parts.length - 1].trim();
};

function ThreadView({ thread, active, activeIdx, onReveal, setRef, accent }: {
  thread: Thread; active: boolean; activeIdx: number; onReveal: (threadId: string, idx: number) => void; setRef: (i: number, el: HTMLDivElement | null) => void; accent: string;
}) {
  const blocks = useMemo(() => parseBoard(thread.md, thread.streaming), [thread.md, thread.streaming]);
  const revealed = useMemo(() => new Set(thread.revealed), [thread.revealed]);
  const tch = getTeacher(thread.teacherId);
  return (
    <section className="space-y-6">
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-3xl bg-muted px-5 py-3 text-[15px] leading-6 text-foreground">{thread.q}</div>
      </div>
      <div className="flex gap-3 sm:gap-4">
        <div className="relative mt-0.5 h-9 w-9 shrink-0 overflow-hidden rounded-full border border-border bg-card shadow-sm" style={{ boxShadow: thread.streaming ? `0 0 0 3px color-mix(in srgb, ${accent} 30%, transparent)` : undefined }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/teachers/poses/${tch.id}/idle.webp`} alt={tch.name} className="h-[230%] w-full origin-top object-cover object-top" draggable={false} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-foreground">
            {tch.name}
            <span className="rounded-full px-2 py-0.5 text-[11px] font-medium text-foreground/70" style={{ background: `color-mix(in srgb, ${accent} 16%, transparent)` }}>{TEACHING_FORMATS[thread.teacherId]?.format}</span>
          </div>
          {blocks.length === 0 && !thread.streaming ? (
            <p className="text-[15px] text-muted-foreground">Stopped before the answer started. Ask again when you are ready.</p>
          ) : blocks.length === 0 ? (
            <div className="flex items-center gap-2 text-[15px] text-muted-foreground">
              <span className="flex gap-1"><i className="h-2 w-2 animate-bounce rounded-full bg-foreground/50 [animation-delay:-0.3s]" /><i className="h-2 w-2 animate-bounce rounded-full bg-foreground/50 [animation-delay:-0.15s]" /><i className="h-2 w-2 animate-bounce rounded-full bg-foreground/50" /></span>
              <span className="animate-pulse">Thinking…</span>
            </div>
          ) : (
            <BoardAnswerView
              blocks={blocks} activeIdx={active ? activeIdx : -1} streaming={thread.streaming} accent={accent}
              gated={thread.teacherId === 'coach'} revealed={revealed}
              onReveal={i => onReveal(thread.id, i)} setBlockRef={active ? setRef : undefined}
            />
          )}
        </div>
      </div>
    </section>
  );
}

export default function LiveClassroomPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const studentId = authLoading ? 'pending' : user?.uid || 'guest';
  const uidForLog = studentId === 'pending' ? 'guest' : studentId;
  const courseParam = params.get('courseId') || params.get('course') || '1';
  const topicParam = params.get('topic') || '';
  const { session, goToSlideInModule, nextSlideOrModule } = useClassroomState(courseParam, studentId);
  const courseTitle = topicParam || session.courseTitle || 'your course';

  // ── Teacher
  const initialTeacher = (params.get('teacher') || params.get('style') || '').toLowerCase();
  const [teacherId, setTeacherId] = useState<TeacherId>(() => TEACHERS.find(t => initialTeacher.includes(t.id))?.id || 'professor');
  const teacher = getTeacher(teacherId);
  const fmt = TEACHING_FORMATS[teacherId];
  useEffect(() => {
    if (initialTeacher) return;
    const stored = localStorage.getItem('aura_teacher');
    if (stored && TEACHERS.some(t => t.id === stored)) setTeacherId(stored as TeacherId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── State
  const [threads, setThreads] = useState<Thread[]>([]);
  const [input, setInput] = useState('');
  const [voiceOn, setVoiceOn] = useState(true);
  // Settings → Audio & Voice and Settings → Language apply here
  const { language } = useLanguage();
  useEffect(() => { const a = getAudioPrefs(); setVoiceOn(a.autoPlay); setSpeed(a.voiceSpeed); }, []);
  const [speed, setSpeed] = useState(1);
  const [gesture, setGesture] = useState<Avatar3DGesture>('wave');
  const [tState, setTState] = useState<Avatar3DState>('idle');
  const [action, setAction] = useState('');
  const [caption, setCaption] = useState('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const [showLessons, setShowLessons] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [listening, setListening] = useState(false);
  const [teacherMenu, setTeacherMenu] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [paused, setPaused] = useState(false);
  // true from the first spoken sentence to the last, so the controls do not flicker between sentences
  const [narrating, setNarrating] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [voiceLang, setVoiceLang] = useState(DEFAULT_VOICE_SETTINGS.language);
  useEffect(() => {
    const load = () => setVoiceLang(getVoiceSettings().language);
    load();
    const unavailable = (e: Event) => {
      const l = (e as CustomEvent).detail?.lang as keyof typeof VOICE_LANG_LABEL;
      toast.error(`No ${VOICE_LANG_LABEL[l] || l} voice is available right now, so this is shown as text only.`, { id: 'voice-unavailable', duration: 5000 });
    };
    window.addEventListener('aura:prefs', load); window.addEventListener('aura:voice-unavailable', unavailable);
    return () => { window.removeEventListener('aura:prefs', load); window.removeEventListener('aura:voice-unavailable', unavailable); };
  }, []);
  const teachingLang = voiceLang === 'app' ? language : voiceLang;

  const active = threads[threads.length - 1];
  const blocks = useMemo(() => (active ? parseBoard(active.md, active.streaming) : []), [active]);
  const hidden = useMemo(() => hiddenIndexes(blocks, active?.teacherId === 'coach', new Set(active?.revealed || [])), [blocks, active]);
  const streaming = !!active?.streaming;

  const abortRef = useRef<AbortController | null>(null);
  const markLessonDoneRef = useRef<(p: LessonPos) => void>(() => {});
  const scrollRef = useRef<HTMLDivElement>(null);
  const blockEls = useRef<Record<number, HTMLDivElement | null>>({});
  const lastUserScroll = useRef(0);
  const recogRef = useRef<any>(null);
  const lessonCtxRef = useRef('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const narr = useRef({ threadId: '', spoken: new Set<number>(), offsets: {} as Record<number, number>, busy: false, token: 0, current: -1, timer: 0 as any, watch: 0 as any, paused: false, stopped: false });
  const latest = useRef({ blocks, hidden, streaming, voiceOn, speed, language: teachingLang, teacherId, threadId: active?.id || '' });
  latest.current = { blocks, hidden, streaming, voiceOn, speed, language: teachingLang, teacherId: active?.teacherId || teacherId, threadId: active?.id || '' };

  // ── Narrator: the teacher speaks the board sentence by sentence while it is being written
  const cancelSpeech = useCallback(() => {
    const n = narr.current;
    n.token += 1; n.busy = false; n.paused = false; setPaused(false); setNarrating(false);
    clearTimeout(n.timer); clearInterval(n.watch);
    stopAllVoicePlayback();
  }, []);

  const pump = useCallback(() => {
    const L = latest.current, n = narr.current;
    if (n.busy || n.paused || n.stopped || n.threadId !== L.threadId || !L.threadId) return;
    const idx = L.blocks.findIndex((b, i) => !n.spoken.has(i) && !L.hidden.has(i));
    const b = idx >= 0 ? L.blocks[idx] : undefined;
    // an unfinished paragraph is spoken up to its last complete sentence
    const full = b && (b.done || b.t === 'p' || b.t === 'quote') ? speakable(b, L.language) : '';
    const offset = n.offsets[idx] || 0;
    let text = full.slice(offset);
    if (b && !b.done) text = /^[^]*[.!?।॥](?=\s)/.exec(text)?.[0] || '';
    const end = offset + text.length;
    text = text.trim();
    if (!b || (!b.done && !text)) {
      if (!L.streaming) { setNarrating(false); setTState('idle'); setGesture('idle'); setAction(''); setCaption(''); setActiveIdx(-1); }
      // nothing has arrived yet: still thinking, not writing
      else if (!L.blocks.length) { setTState('thinking'); setGesture('think'); setAction('Thinking about your question'); }
      else { setTState('idle'); setGesture('explain'); setAction('Writing on the board'); }
      return;
    }
    const { g, label } = gestureFor(b);
    n.current = idx;
    setActiveIdx(idx); setGesture(g); setAction(label);
    if (!text) { n.spoken.add(idx); window.setTimeout(pump, 120); return; }
    n.busy = true; setNarrating(true);
    const token = ++n.token;
    const whole = b.done;
    const extra = !whole ? 0 : b.t === 'code' ? Math.min(3500, 700 + b.code.length * 10) : 250;
    const finish = () => {
      if (token !== n.token) return;
      clearInterval(n.watch);
      setTState('idle'); setGesture(b.t === 'code' ? 'point' : g);
      n.timer = window.setTimeout(() => {
        if (token !== n.token) return;
        n.offsets[idx] = end; if (whole) n.spoken.add(idx);
        n.busy = false; setCaption(''); pump();
      }, extra);
    };
    // text pace, used when the voice is muted or no voice exists for this language
    const timerMode = () => { setTState('idle'); setCaption(sentenceAt(text, 0)); n.timer = window.setTimeout(finish, Math.max(1200, (text.length / (15 * L.speed)) * 1000)); };
    if (!L.voiceOn) { timerMode(); return; }
    let started = false;
    // watchdog: if the voice goes silent for too long, move on so the class cannot freeze
    let alive = Date.now();
    n.watch = window.setInterval(() => {
      if (token !== n.token) return;
      if (n.paused) alive = Date.now();
      else if (Date.now() - alive > 45000) { stopAllVoicePlayback(); finish(); }
    }, 1000);
    setTState('speaking');
    playAuraVoice({
      text, teacherId: L.teacherId, speed: L.speed, lang: L.language,
      onStart: () => { if (token !== n.token) return; started = true; setTState('speaking'); },
      onSentence: sentence => { if (token !== n.token) return; alive = Date.now(); setTState('speaking'); setCaption(sentence); },
      onBoundary: () => { alive = Date.now(); },
      onEnd: () => { if (token !== n.token) return; if (!started) { clearInterval(n.watch); timerMode(); return; } finish(); },
    });
  }, []);

  useEffect(() => { pump(); }, [blocks, streaming, hidden, pump]);

  // voice toggle / speed change restarts the block being spoken
  useEffect(() => {
    const n = narr.current;
    if (n.busy) { cancelSpeech(); window.setTimeout(pump, 50); }
  }, [voiceOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePause = () => {
    const n = narr.current;
    n.paused = !n.paused; setPaused(n.paused);
    if (n.paused) { pauseVoice(); setTState('idle'); }
    else { resumeVoice(); if (n.busy) setTState('speaking'); else pump(); }
  };
  const stopSpeech = () => { narr.current.stopped = true; cancelSpeech(); setTState('idle'); setGesture('idle'); setAction(''); setCaption(''); setActiveIdx(-1); };
  const replay = () => {
    cancelSpeech();
    narr.current = { ...narr.current, threadId: active?.id || '', spoken: new Set(), offsets: {}, busy: false, current: -1, stopped: false, paused: false };
    lastUserScroll.current = 0;
    if (!voiceOn) setVoiceOn(true);
    latest.current.voiceOn = true;
    pump();
  };

  const skipSpeech = () => {
    const n = narr.current;
    if (n.current >= 0) n.spoken.add(n.current);
    cancelSpeech(); setCaption(''); pump();
  };

  // ── Auto-follow the teacher unless the student scrolled away
  useEffect(() => {
    const el = activeIdx >= 0 ? blockEls.current[activeIdx] : null;
    if (!el || Date.now() - lastUserScroll.current < 3500) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeIdx]);
  useEffect(() => {
    if (!active?.streaming || activeIdx >= 0) return;
    if (Date.now() - lastUserScroll.current > 3500) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [active?.md, active?.streaming, activeIdx]);

  // ── Ask (streams the answer onto the board)
  const ask = useCallback(async (question: string, opts: { teacher?: TeacherId; ctx?: string; lesson?: LessonPos } = {}) => {
    const q = question.trim();
    if (!q) return;
    abortRef.current?.abort();
    cancelSpeech();
    const tid = opts.teacher || teacherId;
    if (opts.teacher && opts.teacher !== teacherId) { setTeacherId(opts.teacher); localStorage.setItem('aura_teacher', opts.teacher); }
    const id = uid();
    narr.current = { ...narr.current, threadId: id, spoken: new Set(), offsets: {}, busy: false, current: -1, stopped: false, paused: false };
    // answer in the script the student typed in, otherwise in the chosen language
    const answerLang = (getVoiceSettings().autoDetect && detectScriptLanguage(q)) || teachingLang;
    lastUserScroll.current = 0;
    const history = threads.slice(-3).flatMap(t => [{ role: 'student' as const, text: t.q }, { role: 'teacher' as const, text: t.md }]);
    setThreads(ts => [...ts.map(t => ({ ...t, streaming: false })), { id, q, teacherId: tid, md: '', streaming: true, revealed: [], at: now(), lesson: opts.lesson }]);
    setInput(''); setActiveIdx(-1); setCaption('');
    setTState('thinking'); setGesture('think'); setAction('Thinking about your question');
    logUserActivity({ type: 'study', title: `Asked ${getTeacher(tid).name}: ${q.slice(0, 60)}`, detail: courseTitle, xp: 5 }, uidForLog);
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const res = await fetch('/api/classroom/answer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
        body: JSON.stringify({ question: q, teacherId: tid, courseTitle, lessonContext: opts.ctx ?? lessonCtxRef.current, history, language: answerLang }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader(); const dec = new TextDecoder();
      let acc = '', pending = false;
      const flush = () => { pending = false; setThreads(ts => ts.map(t => (t.id === id ? { ...t, md: acc } : t))); };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        if (!pending) { pending = true; requestAnimationFrame(flush); }
      }
      acc += dec.decode();
      setThreads(ts => ts.map(t => (t.id === id ? { ...t, md: acc, streaming: false } : t)));
      if (opts.lesson && acc.trim()) markLessonDoneRef.current(opts.lesson);
    } catch (e: any) {
      if (e?.name === 'AbortError') { setThreads(ts => ts.map(t => (t.id === id ? { ...t, streaming: false } : t))); return; }
      setThreads(ts => ts.map(t => (t.id === id ? { ...t, md: t.md || '## Something went wrong\n\nI could not reach the AI service. Please try again in a moment.', streaming: false, failed: true } : t)));
      toast.error('Could not reach the AI teacher. Try again.');
    }
  }, [teacherId, threads, courseTitle, uidForLog, cancelSpeech, teachingLang]);

  const stopAnswer = () => { abortRef.current?.abort(); narr.current.stopped = true; cancelSpeech(); setTState('idle'); setGesture('idle'); setAction(''); setCaption(''); };

  const reveal = (threadId: string, idx: number) => {
    setThreads(ts => ts.map(t => (t.id === threadId && !t.revealed.includes(idx) ? { ...t, revealed: [...t.revealed, idx] } : t)));
    toast('Revealed', { icon: '👀', duration: 900 });
  };

  const submit = () => { if (!input.trim() || streaming) return; void ask(input); };

  const switchTeacher = (id: TeacherId) => {
    if (id === teacherId) return;
    // the previous teacher stops talking at once
    narr.current.stopped = true; cancelSpeech(); setTState('idle'); setCaption(''); setActiveIdx(-1);
    setTeacherId(id); localStorage.setItem('aura_teacher', id);
    const p = new URLSearchParams(params.toString()); p.set('teacher', id);
    router.replace(`/classroom?${p.toString()}`, { scroll: false });
    if (!streaming) { setGesture('wave'); setAction(`${getTeacher(id).name} joined`); window.setTimeout(() => { if (!latest.current.streaming) { setAction(''); setGesture('idle'); } }, 2200); }
    toast.success(`${getTeacher(id).name} will answer in a "${TEACHING_FORMATS[id].format}" style`);
  };

  // greeting
  const greet = () => {
    cancelSpeech();
    narr.current.threadId = ''; setAction('Welcoming you'); setGesture('wave');
    const text = fmt.greeting(courseTitle).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');
    setCaption(text);
    if (!voiceOn) { window.setTimeout(() => { setAction(''); setCaption(''); setGesture('idle'); }, 5000); return; }
    setTState('speaking');
    playAuraVoice({ text, teacherId, speed, lang: teachingLang, onStart: () => setTState('speaking'), onEnd: () => { setTState('idle'); setGesture('idle'); setAction(''); setCaption(''); } });
  };

  // ── Lessons (course outline) → ask the teacher to teach one
  const lessons = useMemo(() => session.modules.map(m => ({ id: m.moduleId, title: m.moduleTitle, slides: m.slides })), [session.modules]);
  type LessonSlide = { slideId?: string; title: string; explanation: string; keyPoints: string[]; code: string };
  const positionOf = (s: LessonSlide): LessonPos | undefined => {
    for (let m = 0; m < lessons.length; m++) {
      const i = lessons[m].slides.findIndex(x => (s.slideId ? x.slideId === s.slideId : x.title === s.title));
      if (i >= 0) return { m, s: i };
    }
    return undefined;
  };
  const slideAt = (p?: LessonPos) => (p ? lessons[p.m]?.slides[p.s] : undefined);
  const nextPos = (p: LessonPos): LessonPos | undefined =>
    p.s + 1 < (lessons[p.m]?.slides.length || 0) ? { m: p.m, s: p.s + 1 } : p.m + 1 < lessons.length && lessons[p.m + 1].slides.length ? { m: p.m + 1, s: 0 } : undefined;
  // A taught lesson moves the course forward (never backward), so progress and certificates can be earned
  const markLessonDone = (p: LessonPos) => {
    const cm = session.currentModuleIndex, cs = session.currentSlideIndex;
    const ahead = p.m > cm || (p.m === cm && p.s >= cs);
    if (ahead) goToSlideInModule(p.m, p.s);
    if (!nextPos(p)) { nextSlideOrModule(); toast.success(`You finished every lesson in ${courseTitle}!`); }
  };
  markLessonDoneRef.current = markLessonDone;
  const teachLesson = (s: LessonSlide) => {
    setShowLessons(false);
    const ctx = `${s.title}\n${s.explanation}\nKey points: ${(s.keyPoints || []).join('; ')}\n${s.code && !s.code.startsWith('# Loading') ? `Example code:\n${s.code}` : ''}`;
    lessonCtxRef.current = ctx;
    void ask(`Teach me: ${s.title}`, { ctx, lesson: positionOf(s) });
  };
  const suggestions = useMemo(() => {
    const first = lessons[0]?.slides?.slice(0, 2).map(s => `Teach me: ${s.title}`) || [];
    return [...fmt.chips.slice(0, 3), ...first].slice(0, 5);
  }, [fmt, lessons]);

  // ── Misc
  useEffect(() => { warmPython(); }, []);
  useEffect(() => {
    const s = window.setInterval(() => { if (document.visibilityState === 'visible') trackStudySeconds(15, uidForLog); }, 15000);
    return () => window.clearInterval(s);
  }, [uidForLog]);
  useEffect(() => () => { abortRef.current?.abort(); cancelSpeech(); recogRef.current?.stop?.(); }, [cancelSpeech]);
  useEffect(() => { const el = textareaRef.current; if (el) { el.style.height = '0px'; el.style.height = `${Math.min(140, el.scrollHeight)}px`; } }, [input]);

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast.error('Voice input is not supported in this browser. Try Chrome or Edge.'); return; }
    if (listening) { recogRef.current?.stop(); return; }
    const r = new SR(); r.lang = teachingLang === 'en' ? 'en-IN' : languageTag(teachingLang).replace('cmn-CN', 'zh-CN').replace('ar-XA', 'ar-SA'); r.interimResults = true; r.continuous = false;
    r.onresult = (e: any) => setInput(Array.from(e.results).map((x: any) => x[0].transcript).join(' '));
    r.onend = () => setListening(false); r.onerror = () => setListening(false);
    recogRef.current = r; setListening(true); r.start();
  };

  const downloadNotes = () => {
    if (!threads.length) { toast('Ask the teacher something first, then I can save notes.'); return; }
    const md = `# ${courseTitle} — class notes\n\n` + threads.map(t => `---\n\n**Q: ${t.q}**  _(${getTeacher(t.teacherId).name}, ${TEACHING_FORMATS[t.teacherId].format})_\n\n${t.md}\n`).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `${courseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-notes.md`; a.click();
    const href = a.href; window.setTimeout(() => URL.revokeObjectURL(href), 1500); // Safari cancels the download if revoked at once
  };
  const copyAnswer = async (t: Thread) => { try { await navigator.clipboard.writeText(t.md); setCopied(t.id); setTimeout(() => setCopied(null), 1400); } catch { /* ignore */ } };

  const quizContext = threads.slice(-2).map(t => `${t.q}\n${t.md.replace(/```[\s\S]*?```/g, '')}`).join('\n\n').slice(0, 1800) || lessonCtxRef.current;
  const fallbackQuiz = (): QuizQ[] => [
    { question: `Which of these best describes what you just studied in ${courseTitle}?`, options: ['A concept explained on the board', 'A random fact', 'Something unrelated', 'A hardware spec'], correctIndex: 0, explanation: 'Ask the teacher a question first and the quiz will use it.' },
  ];

  const empty = threads.length === 0;
  const dark = resolvedTheme === 'dark';

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      {/* ── Top bar */}
      <header className="z-20 flex shrink-0 items-center gap-2 border-b border-border bg-background/90 px-3 py-2 backdrop-blur sm:px-5">
        <button onClick={() => router.back()} className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-foreground" aria-label="Back"><ArrowLeft className="h-4 w-4" /></button>
        <Link href="/" className="hidden items-center gap-2 sm:flex"><span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground"><GraduationCap className="h-4 w-4" /></span></Link>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold">Live Classroom <span className="text-muted-foreground">· {courseTitle}</span></p>
          <p className="truncate text-[11px] text-muted-foreground">{teacher.name} · {fmt.format}</p>
        </div>
        <div className="hidden items-center gap-1 rounded-2xl border border-border bg-card p-1 md:flex" role="tablist" aria-label="Choose teacher">
          {TEACHERS.map(t => (
            <button key={t.id} onClick={() => switchTeacher(t.id)} role="tab" aria-selected={t.id === teacherId} title={`${t.name} — ${TEACHING_FORMATS[t.id].format}`}
              className={`relative h-8 w-8 overflow-hidden rounded-xl transition ${t.id === teacherId ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : 'opacity-70 hover:opacity-100'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/teachers/poses/${t.id}/idle.webp`} alt={t.name} className="h-full w-full origin-[50%_0%] scale-[2] object-cover object-[50%_0%]" />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => { setVoiceOn(v => !v); if (voiceOn) stopAllVoicePlayback(); }} className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-foreground" aria-label={voiceOn ? 'Mute teacher' : 'Unmute teacher'} title={voiceOn ? 'Mute teacher voice' : 'Teacher voice off'}>{voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
          <select value={speed} onChange={e => setSpeed(Number(e.target.value))} aria-label="Speaking speed" className="hidden h-9 rounded-xl border border-border bg-card px-2 text-xs text-foreground sm:block">
            {Array.from(new Set([0.8, 1, 1.15, 1.3, 1.5, speed])).sort((a, b) => a - b).map(s => <option key={s} value={s}>{s}x</option>)}
          </select>
          <select value={voiceLang} aria-label="Teaching and voice language" onChange={e => { stopSpeech(); setVoiceSettings({ language: e.target.value as typeof voiceLang }); }} className="hidden sm:block h-9 max-w-[5.5rem] rounded-xl border border-border bg-card px-1 text-xs text-foreground">
            <option value="app">Auto</option>
            {VOICE_LANGS.map(l => <option key={l} value={l}>{VOICE_LANG_LABEL[l]}</option>)}
          </select>
          <button onClick={() => { stopSpeech(); setShowVoice(true); }} aria-label="Voice settings" title="Voice settings" className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-foreground"><AudioLines className="h-4 w-4" /></button>
          <button onClick={() => setShowLessons(true)} aria-label="Lessons" className="flex h-9 items-center gap-1.5 rounded-xl border border-border px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground sm:px-3"><ListTree className="h-4 w-4" /><span className="hidden sm:inline">Lessons</span></button>
          <button onClick={() => setShowQuiz(true)} aria-label="Quiz" className="flex h-9 items-center gap-1.5 rounded-xl border border-border px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground sm:px-3"><Brain className="h-4 w-4" /><span className="hidden sm:inline">Quiz</span></button>
          <button onClick={downloadNotes} className="hidden h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-foreground sm:grid" aria-label="Download notes" title="Download notes"><Download className="h-4 w-4" /></button>
          <button onClick={() => setTheme(dark ? 'light' : 'dark')} className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-foreground" aria-label="Toggle night mode" title="Day / night mode">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
        </div>
      </header>

      {/* ── Body: smart board + teacher */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-3 p-2 sm:p-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Smart board */}
        <div className="flex min-h-0 flex-col rounded-[30px] bg-gradient-to-b from-slate-200 to-slate-300 p-1.5 shadow-lg dark:from-slate-700 dark:to-slate-800">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-border bg-background">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="rounded-full px-2.5 py-1 text-white" style={{ background: `color-mix(in srgb, ${teacher.color} 80%, #000)` }}>{fmt.format}</span>
                <span className="hidden text-muted-foreground sm:inline">{fmt.blurb}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                {streaming && <span className="flex items-center gap-1.5 text-primary"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />writing…</span>}
                {(narrating || tState === 'speaking' || paused) && <>
                  <button onClick={togglePause} aria-label={paused ? 'Resume voice' : 'Pause voice'} className={CTRL}>{paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}<span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span></button>
                  <button onClick={stopSpeech} aria-label="Stop voice" className={CTRL}><Square className="h-3 w-3" /><span className="hidden sm:inline">Stop</span></button>
                  <button onClick={skipSpeech} aria-label="Skip" className={CTRL}><SkipForward className="h-3 w-3" /><span className="hidden sm:inline">Skip</span></button>
                </>}
                {active && <button onClick={replay} aria-label="Replay voice" className={CTRL}><RotateCcw className="h-3 w-3" /><span className="hidden sm:inline">Replay</span></button>}
              </div>
            </div>

            <div
              ref={scrollRef}
              onWheel={() => { lastUserScroll.current = Date.now(); }} onTouchMove={() => { lastUserScroll.current = Date.now(); }}
              className="min-h-0 flex-1 overflow-y-auto scroll-smooth px-4 py-5 sm:px-8 [background-image:radial-gradient(hsl(var(--border))_1px,transparent_1px)] [background-size:22px_22px]"
            >
              <div className="mx-auto max-w-3xl space-y-8">
                {empty && (
                  <div className="flex min-h-[46vh] flex-col items-center justify-center text-center">
                    <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl text-white shadow-lg" style={{ background: teacher.color }}><Sparkles className="h-6 w-6" /></span>
                    <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">What do you want to learn today?</h1>
                    <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">{fmt.greeting(courseTitle)}</p>
                    <button onClick={greet} className="mt-4 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold shadow-sm transition hover:bg-accent"><Volume2 className="h-3.5 w-3.5" />Hear {teacher.name} say hello</button>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {suggestions.map(s => (
                        <button key={s} onClick={() => { const ctxSlide = lessons.flatMap(l => l.slides).find(x => `Teach me: ${x.title}` === s); if (ctxSlide) teachLesson(ctxSlide); else void ask(s); }}
                          className="rounded-full border border-border bg-card px-3.5 py-2 text-[13px] text-foreground shadow-sm transition hover:border-primary/50 hover:bg-primary/5">{s}</button>
                      ))}
                    </div>
                  </div>
                )}

                {threads.map((t, ti) => (
                  <div key={t.id}>
                    <ThreadView thread={t} active={ti === threads.length - 1} activeIdx={activeIdx} onReveal={reveal} setRef={(i, el) => { blockEls.current[i] = el; }} accent={getTeacher(t.teacherId).color} />
                    {!t.streaming && t.md && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 pl-1 text-xs">
                        <span className="text-muted-foreground">{getTeacher(t.teacherId).name} · {t.at}</span>
                        <button onClick={() => copyAnswer(t)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-muted-foreground transition hover:bg-accent hover:text-foreground">{copied === t.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}Copy</button>
                        <div className="relative">
                          <button onClick={() => setTeacherMenu(m => (m === t.id ? null : t.id))} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-muted-foreground transition hover:bg-accent hover:text-foreground"><RefreshCw className="h-3 w-3" />Explain again with…<ChevronDown className="h-3 w-3" /></button>
                          {teacherMenu === t.id && (
                            <div className="absolute bottom-full left-0 z-20 mb-1 w-60 rounded-2xl border border-border bg-card p-1 shadow-xl">
                              {TEACHERS.filter(x => x.id !== t.teacherId).map(x => (
                                <button key={x.id} onClick={() => { setTeacherMenu(null); void ask(t.q, { teacher: x.id }); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-accent">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={`/teachers/poses/${x.id}/idle.webp`} alt="" className="h-7 w-7 shrink-0 scale-100 rounded-lg object-cover object-[50%_6%]" />
                                  <span className="leading-tight"><span className="block text-[12.5px] font-semibold text-foreground">{x.name}</span><span className="block text-[10.5px] text-muted-foreground">{TEACHING_FORMATS[x.id].format}</span></span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {ti === threads.length - 1 && <>
                          {t.lesson && slideAt(nextPos(t.lesson)) && (
                            <button onClick={() => teachLesson(slideAt(nextPos(t.lesson!))!)} className="rounded-lg border border-primary/50 bg-primary/10 px-2 py-1 font-medium text-primary transition hover:bg-primary/20">Next lesson: {slideAt(nextPos(t.lesson))!.title}</button>
                          )}
                          <button onClick={() => void ask('Give me another example')} className="rounded-lg border border-border px-2 py-1 text-muted-foreground transition hover:bg-accent hover:text-foreground">Another example</button>
                          <button onClick={() => setShowQuiz(true)} className="rounded-lg border border-border px-2 py-1 text-muted-foreground transition hover:bg-accent hover:text-foreground">Quiz me</button>
                        </>}
                      </div>
                    )}
                  </div>
                ))}
                <div className="h-4" />
              </div>
            </div>

            {/* Composer */}
            {caption && <p className="shrink-0 border-t border-border bg-primary/[0.06] px-4 py-2 text-[12.5px] leading-5 text-foreground lg:hidden">{caption}</p>}
            <div className="shrink-0 border-t border-border bg-background/95 p-3 sm:px-6">
              <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm transition focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15">
                <textarea
                  ref={textareaRef} value={input} rows={1} onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                  placeholder={`Ask ${teacher.name} anything… e.g. "explain recursion with code"`}
                  className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[14.5px] leading-6 text-foreground outline-none placeholder:text-muted-foreground"
                  aria-label="Ask the teacher"
                />
                <button onClick={toggleMic} className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition ${listening ? 'bg-rose-500 text-white' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`} aria-label={listening ? 'Stop listening' : 'Speak your question'}>{listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</button>
                {streaming ? (
                  <button onClick={stopAnswer} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-foreground text-background transition hover:opacity-90" aria-label="Stop"><Square className="h-3.5 w-3.5 fill-current" /></button>
                ) : (
                  <button onClick={submit} disabled={!input.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition hover:brightness-110 disabled:opacity-40" aria-label="Send"><Send className="h-4 w-4" /></button>
                )}
              </div>
              {!empty && !streaming && (
                <div className="mx-auto mt-2 flex max-w-3xl gap-2 overflow-x-auto pb-0.5">
                  {['Explain it differently', 'Show it with a real-world example', 'Give me a practice problem'].map(s => (
                    <button key={s} onClick={() => void ask(s)} className="shrink-0 rounded-full border border-border bg-card px-3 py-1 text-[12px] text-muted-foreground transition hover:border-primary/50 hover:text-foreground">{s}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Teacher */}
        <TeacherStage teacher={teacher} format={fmt} gesture={gesture} state={listening ? 'listening' : tState} action={action} caption={caption} className="hidden min-h-0 lg:order-first lg:block" />
      </div>

      {/* Mobile teacher chip */}
      <div className="pointer-events-none fixed bottom-[168px] right-2 z-30 lg:hidden">
        <div className="pointer-events-auto h-40 w-24 overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
          <TeacherStage teacher={teacher} format={fmt} gesture={gesture} state={listening ? 'listening' : tState} action="" caption="" className="h-full w-full !rounded-2xl !border-0" />
        </div>
      </div>

      {/* Lessons drawer */}
      {showLessons && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={() => setShowLessons(false)}>
          <aside onClick={e => e.stopPropagation()} className="h-full w-full max-w-sm overflow-y-auto border-l border-border bg-background p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">Course lessons</h2><button onClick={() => setShowLessons(false)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-accent" aria-label="Close"><X className="h-4 w-4" /></button></div>
            <p className="mb-4 text-xs text-muted-foreground">Pick a lesson and {teacher.name} will teach it on the board, in the {fmt.format.toLowerCase()} style.</p>
            <div className="mb-5 flex flex-wrap items-center gap-2 md:hidden">
              <select value={teacherId} onChange={e => switchTeacher(e.target.value as TeacherId)} aria-label="Choose teacher" className="h-9 flex-1 rounded-xl border border-border bg-card px-2 text-sm text-foreground">
                {TEACHERS.map(t => <option key={t.id} value={t.id}>{t.name} · {TEACHING_FORMATS[t.id].format}</option>)}
              </select>
              <select value={speed} onChange={e => setSpeed(Number(e.target.value))} aria-label="Speaking speed" className="h-9 rounded-xl border border-border bg-card px-2 text-sm text-foreground">
                {Array.from(new Set([0.8, 1, 1.15, 1.3, 1.5, speed])).sort((a, b) => a - b).map(sp => <option key={sp} value={sp}>{sp}x</option>)}
              </select>
              <button onClick={downloadNotes} className="flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground"><Download className="h-4 w-4" />Notes</button>
            </div>
            <div className="space-y-5">
              {lessons.map(m => (
                <div key={m.id}>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{m.title}</p>
                  <div className="space-y-1.5">
                    {m.slides.map(s => (
                      <button key={s.slideId} onClick={() => teachLesson(s)} className="w-full rounded-xl border border-border bg-card px-3 py-2 text-left text-[13.5px] transition hover:border-primary/50 hover:bg-primary/5">{s.title}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {showVoice && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Voice settings" onClick={() => setShowVoice(false)}>
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-background p-4" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-semibold">Voice settings</h2><button onClick={() => setShowVoice(false)} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg border border-border"><X className="h-4 w-4" /></button></div>
            <VoiceSettingsPanel onSpeedChange={setSpeed} />
          </div>
        </div>
      )}

      <QuizModal
        open={showQuiz} onClose={() => setShowQuiz(false)} topic={active?.q || courseTitle} courseTitle={courseTitle}
        lessonContext={quizContext} fallback={fallbackQuiz} accent={teacher.color}
        onFinished={(score, total) => recordQuizResult(score, total, active?.q || courseTitle, uidForLog)}
      />
    </div>
  );
}
