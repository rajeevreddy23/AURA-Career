'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, ListTree, Brain, Download,
  Repeat, X, CheckCircle2, Circle, PlayCircle, Award, Box, Image as ImageIcon, LogOut,
} from 'lucide-react';
import { useClassroomState } from '@/hooks/useClassroomState';
import { useAuth } from '@/contexts/AuthContext';
import { playAuraVoice, stopAllVoicePlayback, sanitizeSpeechText } from '@/lib/ai/voice';
import { TEACHERS, getTeacher, type TeacherId } from '@/lib/ai/teachers';
import { runCode, warmPython, detectLanguage } from '@/lib/classroom/codeRunner';
import { hasCompletedCourse } from '@/lib/classroom/safety';
import { logUserActivity, trackStudySeconds, recordQuizResult } from '@/lib/utils/userData';
import SmartBoard, { type BoardPage, type RunState, type BoardAnswer } from '@/components/classroom/live/SmartBoard';
import LiveChat, { type LiveMessage, TeacherFace } from '@/components/classroom/live/LiveChat';
import QuizModal, { type QuizQ } from '@/components/classroom/live/QuizModal';
import type { Avatar3DGesture, Avatar3DState } from '@/components/classroom/TeacherAvatar3D';

const ExactTeacher3D = dynamic(() => import('@/components/classroom/ExactTeacher3D'), { ssr: false });
const TeacherAvatar3D = dynamic(() => import('@/components/classroom/TeacherAvatar3D'), { ssr: false });

type SegKind = 'intro' | 'code' | 'run' | 'points' | 'wrap';
interface Segment { kind: SegKind; text: string; gesture: Avatar3DGesture; page: BoardPage; pointStarts?: number[] }

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
const CLOSERS: Record<TeacherId, string> = {
  professor: 'That completes this concept. If anything is unclear, ask me in the chat. Otherwise, we will continue.',
  friend: 'Easy, right? If you have any doubt at all, just drop it in the chat. I am right here!',
  simplifier: 'Let us pause here for a second. Any question, even a small one, type it in the chat and I will break it down.',
  coach: 'Great work! Now edit the code on the board and run it yourself. Ask me if you get stuck.',
  expert: 'That is how it behaves in production. Want to dig into edge cases? Ask me in the chat.',
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function hasRealCode(code?: string) {
  return !!code && code.trim().length > 0 && !code.startsWith('# Loading');
}

function buildSegments(slide: { speech: string; explanation: string; code: string; output: string; keyPoints: string[] }, teacherId: TeacherId): Segment[] {
  const segs: Segment[] = [{ kind: 'intro', text: slide.speech, gesture: 'explain', page: 'concept' }];
  if (hasRealCode(slide.code)) {
    segs.push({ kind: 'code', text: `Let me write this on the board. ${slide.explanation}`, gesture: 'write', page: 'code' });
    segs.push({ kind: 'run', text: slide.output ? 'Now let us run it, and look closely at the output.' : 'Now let us run it.', gesture: 'point', page: 'code' });
  }
  const kps = (slide.keyPoints || []).slice(0, 6);
  if (kps.length) {
    let text = 'Let us note the key points. ';
    const starts: number[] = [];
    kps.forEach((kp, i) => {
      const lead = kps.length > 1 && i === kps.length - 1 ? 'And finally, ' : `${ORDINALS[i]}, `;
      starts.push(text.length);
      text += `${lead}${kp.replace(/\.$/, '')}. `;
    });
    segs.push({ kind: 'points', text: text.trim(), gesture: 'point', page: 'concept', pointStarts: starts });
  }
  segs.push({ kind: 'wrap', text: CLOSERS[teacherId] || CLOSERS.professor, gesture: 'explain', page: 'concept' });
  return segs;
}

function summarize(markdown: string, max = 520) {
  const plain = markdown.replace(/```[\s\S]*?```/g, '').replace(/[#*_`>]/g, '').replace(/\n{2,}/g, '\n').trim();
  return plain.length > max ? `${plain.slice(0, max).replace(/\s+\S*$/, '')}…` : plain;
}

export default function LiveClassroomPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const studentId = authLoading ? 'pending' : user?.uid || 'guest';
  const courseParam = params.get('courseId') || params.get('course') || '1';
  const {
    session, currentModule, currentSlide, setPersona, goToSlideInModule, nextSlideOrModule, prevSlideOrModule,
    currentOverallSlideNumber, totalSlides, progressPercent,
  } = useClassroomState(courseParam, studentId);

  // ── Teacher
  const initialTeacher = (params.get('teacher') || params.get('style') || '').toLowerCase();
  const [teacherId, setTeacherId] = useState<TeacherId>(() => (TEACHERS.find(t => initialTeacher.includes(t.id))?.id || 'professor'));
  const teacher = getTeacher(teacherId);
  useEffect(() => {
    if (initialTeacher) return;
    const stored = localStorage.getItem('aura_teacher');
    if (stored && TEACHERS.some(t => t.id === stored)) setTeacherId(stored as TeacherId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPersona(teacher.name); }, [teacher.name, setPersona]);

  const [avatarMode, setAvatarMode] = useState<'exact' | 'rig'>('exact');
  useEffect(() => { const m = localStorage.getItem('aura_avatar_mode'); if (m === 'rig' || m === 'exact') setAvatarMode(m); }, []);

  // ── Live state
  const [joined, setJoined] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [autoNext, setAutoNext] = useState(true);
  const [segIdx, setSegIdx] = useState(0);
  const [segProgress, setSegProgress] = useState(0);
  const [lessonDone, setLessonDone] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [teacherState, setTeacherState] = useState<Avatar3DState>('idle');
  const [gesture, setGesture] = useState<Avatar3DGesture>('wave');
  const [page, setPage] = useState<BoardPage>('concept');
  const [code, setCode] = useState(currentSlide.code);
  const [run, setRun] = useState<RunState>({ status: 'idle', output: '' });
  const [answer, setAnswer] = useState<BoardAnswer | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  const [lessonPaused, setLessonPaused] = useState(false);
  const [showLessons, setShowLessons] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [visited, setVisited] = useState<string[]>([]);

  const tokenRef = useRef(0);
  const rafRef = useRef(0);
  const askAbort = useRef<AbortController | null>(null);
  const completedRef = useRef(new Set<string>());
  const voiceWarned = useRef(false);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const stateRef = useRef({ voiceOn, speed, autoNext, teacherId, playing });
  stateRef.current = { voiceOn, speed, autoNext, teacherId, playing };

  const segments = useMemo(() => buildSegments(currentSlide, teacherId), [currentSlide, teacherId]);
  const segRef = useRef(segments);
  segRef.current = segments;
  const seg = segments[Math.min(segIdx, segments.length - 1)];
  const fileName = useMemo(() => {
    const lang = detectLanguage(currentSlide.code);
    const base = currentSlide.exampleTitle?.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'lesson';
    return `${base}.${lang === 'python' ? 'py' : lang === 'javascript' ? 'js' : 'txt'}`;
  }, [currentSlide.code, currentSlide.exampleTitle]);

  // ── Derived board progress
  const kindIndex = (k: SegKind) => segments.findIndex(s => s.kind === k);
  const pastKind = (k: SegKind) => { const i = kindIndex(k); return i >= 0 && (segIdx > i || (segIdx === i && segProgress >= 1)); };
  const inKind = (k: SegKind) => seg?.kind === k;
  const titleProgress = !joined ? 1 : inKind('intro') ? clamp01(segProgress * 2.4) : 1;
  const explainProgress = !joined ? 1 : inKind('intro') ? clamp01((segProgress - 0.3) / 0.65) : 1;
  const pointsRevealed = (() => {
    const total = currentSlide.keyPoints?.length || 0;
    if (!joined || pastKind('points') || lessonDone) return total;
    if (!inKind('points')) return kindIndex('points') < segIdx ? total : 0;
    const starts = seg.pointStarts || [];
    const at = segProgress * seg.text.length + 6;
    return starts.filter(s => s <= at).length;
  })();

  // Code typing follows the code segment (derived, no extra renders)
  const codeChars = (() => {
    if (!joined) return code.length;
    const ci = kindIndex('code');
    if (ci < 0 || segIdx > ci || lessonDone) return code.length;
    if (segIdx === ci) return Math.floor(code.length * clamp01(segProgress / 0.85));
    return 0;
  })();

  // ── Narration engine
  const cancelNarration = useCallback(() => {
    tokenRef.current += 1;
    cancelAnimationFrame(rafRef.current);
    stopAllVoicePlayback();
  }, []);

  const doRun = useCallback(async (src: string) => {
    setRun({ status: 'running', output: '' });
    const r = await runCode(src, { expectedOutput: currentSlide.output });
    setRun({ status: 'done', output: r.output, ms: r.ms, simulated: r.simulated, ok: r.ok });
  }, [currentSlide.output]);

  const finishLesson = useCallback(() => {
    setLessonDone(true);
    setTeacherState('idle');
    setGesture('idle');
    const id = currentSlide.slideId;
    if (!completedRef.current.has(id)) {
      completedRef.current.add(id);
      logUserActivity({ type: 'lesson', title: `Completed lesson: ${currentSlide.title}`, detail: session.courseTitle, xp: 20 }, studentId === 'pending' ? 'guest' : studentId);
    }
    if (stateRef.current.autoNext && stateRef.current.playing) setCountdown(6);
  }, [currentSlide.slideId, currentSlide.title, session.courseTitle, studentId]);

  const playSegment = useCallback((idx: number) => {
    const list = segRef.current;
    if (idx >= list.length) { finishLesson(); return; }
    cancelNarration();
    const token = tokenRef.current;
    const s = list[idx];
    setSegIdx(idx); setSegProgress(0); setLessonDone(false);
    setPage(s.page); setGesture(s.gesture);
    if (s.kind === 'run') void doRun(code);
    const { voiceOn: vo, speed: sp, teacherId: tid } = stateRef.current;
    const len = Math.max(1, s.text.length);
    const est = Math.max(1.6, len / (14.5 * sp));
    let start = performance.now(), boundary = 0, started = false, timerMode = !vo;

    const tick = () => {
      if (token !== tokenRef.current) return;
      const t = (performance.now() - start) / 1000;
      const p = Math.min(timerMode ? 1 : 0.97, Math.max(boundary, t / est));
      setSegProgress(p);
      if (timerMode && t >= est) { done(); return; }
      rafRef.current = requestAnimationFrame(tick);
    };
    const done = () => {
      if (token !== tokenRef.current) return;
      cancelAnimationFrame(rafRef.current);
      setSegProgress(1);
      setTeacherState('idle');
      window.setTimeout(() => { if (token === tokenRef.current) playSegment(idx + 1); }, 450);
    };
    if (vo) {
      setTeacherState('speaking');
      playAuraVoice({
        text: s.text, teacherId: tid, speed: sp,
        onStart: () => { if (token !== tokenRef.current) return; started = true; start = performance.now(); setTeacherState('speaking'); },
        onBoundary: (_w, ci) => { boundary = clamp01(ci / len); },
        onEnd: () => {
          if (token !== tokenRef.current) return;
          if (!started) {
            // Audio could not play — keep the lesson flowing with captions.
            timerMode = true; setTeacherState('idle');
            if (!voiceWarned.current) { voiceWarned.current = true; toast('Audio is unavailable here, so the lesson continues with live captions.', { icon: '💬' }); }
            return;
          }
          done();
        },
      });
    } else {
      setTeacherState('idle');
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [cancelNarration, doRun, code, finishLesson]);

  // New lesson → reset the board, keep teaching if class is live
  useEffect(() => {
    cancelNarration();
    setCountdown(null);
    setCode(currentSlide.code);
    setRun({ status: 'idle', output: '' });
    setAnswer(null);
    setPage('concept');
    setSegIdx(0); setSegProgress(0); setLessonDone(false);
    setVisited(v => v.includes(currentSlide.slideId) ? v : [...v, currentSlide.slideId]);
    if (detectLanguage(currentSlide.code) === 'python') warmPython();
    if (joined) {
      setMessages(m => [...m, { id: uid(), from: 'system', text: `Lesson ${currentOverallSlideNumber} · ${currentSlide.title}`, at: now() }]);
      if (stateRef.current.playing) {
        const id = window.setTimeout(() => playSegment(0), 700);
        return () => window.clearTimeout(id);
      }
    }
  }, [currentSlide.slideId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-advance countdown
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { setCountdown(null); nextSlideOrModule(); return; }
    const id = window.setTimeout(() => setCountdown(c => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [countdown, nextSlideOrModule]);

  // Cleanup on unmount
  useEffect(() => () => { cancelNarration(); askAbort.current?.abort(); }, [cancelNarration]);

  // Study-time tracking + live timer
  useEffect(() => {
    if (!joined) return;
    const t = window.setInterval(() => setElapsed(e => e + 1), 1000);
    const s = window.setInterval(() => {
      if (document.visibilityState === 'visible') trackStudySeconds(15, studentId === 'pending' ? 'guest' : studentId);
    }, 15000);
    return () => { window.clearInterval(t); window.clearInterval(s); };
  }, [joined, studentId]);

  // ── Controls
  const join = () => {
    setJoined(true); setPlaying(true); stateRef.current.playing = true;
    setMessages([
      { id: uid(), from: 'teacher', text: `Hi! I'm **${teacher.name}**, your ${teacher.role.toLowerCase()} for **${session.courseTitle}**. I'll explain on the smart board and write the code live. Ask me anything here at any time — I'll pause and answer.`, at: now(), animate: true },
      { id: uid(), from: 'system', text: `Lesson ${currentOverallSlideNumber} · ${currentSlide.title}`, at: now() },
    ]);
    logUserActivity({ type: 'study', title: `Joined live class with ${teacher.name}`, detail: session.courseTitle, xp: 5 }, studentId === 'pending' ? 'guest' : studentId);
    window.setTimeout(() => playSegment(0), 400);
  };

  const pause = useCallback(() => {
    cancelNarration(); setPlaying(false); setTeacherState('idle'); setGesture('idle'); setCountdown(null);
  }, [cancelNarration]);

  const resume = useCallback(() => {
    setLessonPaused(false); setPlaying(true); stateRef.current.playing = true;
    if (lessonDone) { nextSlideOrModule(); return; }
    setPage(segRef.current[segIdx]?.page || 'concept');
    playSegment(segIdx);
  }, [lessonDone, nextSlideOrModule, playSegment, segIdx]);

  const togglePlay = () => (playing ? pause() : resume());
  const replay = () => { setPlaying(true); stateRef.current.playing = true; setLessonPaused(false); playSegment(0); };

  const raiseHand = useCallback(() => {
    if (!joined) return;
    if (playing) { pause(); setLessonPaused(true); }
    if (!thinking) { setTeacherState('listening'); setGesture('listen'); }
  }, [joined, playing, pause, thinking]);

  const switchTeacher = (id: TeacherId) => {
    if (id === teacherId) return;
    cancelNarration(); askAbort.current?.abort(); setThinking(false);
    setTeacherId(id);
    localStorage.setItem('aura_teacher', id);
    const p = new URLSearchParams(params.toString()); p.set('teacher', id);
    router.replace(`/classroom?${p.toString()}`, { scroll: false });
    const t = getTeacher(id);
    setMessages(m => [...m, { id: uid(), from: 'system', text: `${t.name} has taken over the class`, at: now() }]);
    setGesture('wave');
    if (joined && playing) window.setTimeout(() => playSegment(segIdx), 600);
  };

  const setMode = (m: 'exact' | 'rig') => { setAvatarMode(m); localStorage.setItem('aura_avatar_mode', m); };

  // ── Ask the teacher (live chat)
  const ask = async (question: string) => {
    if (/^quiz me/i.test(question)) { setShowQuiz(true); return; }
    if (!joined) setJoined(true);
    cancelNarration(); setPlaying(false); setLessonPaused(true); setCountdown(null);
    askAbort.current?.abort();
    const ctrl = new AbortController(); askAbort.current = ctrl;
    const history = messages.filter(m => m.from !== 'system').slice(-8).map(m => ({ role: m.from === 'student' ? 'user' : 'assistant', sender: m.from === 'student' ? 'Student' : teacher.name, text: m.text, content: m.text }));
    setMessages(m => [...m, { id: uid(), from: 'student', text: question, at: now() }]);
    setThinking(true); setTeacherState('thinking'); setGesture('think');
    try {
      const res = await fetch('/api/ask-professor', {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question, persona: teacherId, courseTitle: session.courseTitle, currentTopic: currentModule.moduleTitle,
          difficulty: session.difficulty, history,
          currentSlide: { title: currentSlide.title, speech: currentSlide.speech, explanation: currentSlide.explanation, code, keyPoints: currentSlide.keyPoints },
        }),
      });
      const json = await res.json();
      if (ctrl.signal.aborted) return;
      const d = json.data || json;
      if (!res.ok && !d?.answer) throw new Error('unavailable');
      const text: string = d.answer || 'Let us break this down step by step.';
      const codeSnippet: string | undefined = d.codeSnippet || undefined;
      setMessages(m => [...m, { id: uid(), from: 'teacher', text, code: codeSnippet, output: d.output || undefined, at: now(), animate: true, followUp: d.suggestedFollowUp || undefined, answer: true }]);
      logUserActivity({ type: 'question', title: `Asked ${teacher.name}: ${question.slice(0, 60)}`, detail: currentSlide.title, xp: 5 }, studentId === 'pending' ? 'guest' : studentId);

      const boardText = summarize(text);
      const board: BoardAnswer = { question, text: boardText, code: codeSnippet, output: d.output || undefined, textProgress: 0, codeChars: 0 };
      setAnswer(board); setPage('answer');
      speakAnswer(d.speech || summarize(text, 700), board, d.gesture);
    } catch {
      if (ctrl.signal.aborted) return;
      setMessages(m => [...m, { id: uid(), from: 'teacher', text: 'Sorry — I could not reach my notes just now. Please ask again in a moment.', at: now() }]);
      setTeacherState('idle'); setGesture('idle');
    } finally {
      if (askAbort.current === ctrl) setThinking(false);
    }
  };

  const speakAnswer = (speech: string, board: BoardAnswer, g?: string) => {
    cancelNarration();
    const token = tokenRef.current;
    const text = sanitizeSpeechText(speech);
    const len = Math.max(1, text.length);
    const est = Math.max(2, len / (14.5 * speed));
    let start = performance.now(), boundary = 0, started = false, timerMode = !voiceOn;
    setGesture(board.code ? 'write' : ((g as Avatar3DGesture) || 'explain'));
    const tick = () => {
      if (token !== tokenRef.current) return;
      const t = (performance.now() - start) / 1000;
      const p = Math.min(1, Math.max(boundary, t / est));
      setAnswer(a => a && { ...a, textProgress: clamp01(p * 1.3), codeChars: a.code ? Math.floor(a.code.length * clamp01((p - 0.15) / 0.7)) : 0 });
      if (timerMode && t >= est) { end(); return; }
      rafRef.current = requestAnimationFrame(tick);
    };
    const end = () => {
      if (token !== tokenRef.current) return;
      cancelAnimationFrame(rafRef.current);
      setAnswer(a => a && { ...a, textProgress: 1, codeChars: a.code?.length || 0 });
      setTeacherState('idle'); setGesture('idle');
    };
    if (voiceOn) {
      setTeacherState('speaking');
      playAuraVoice({
        text, teacherId, speed,
        onStart: () => { if (token === tokenRef.current) { started = true; start = performance.now(); } },
        onBoundary: (_w, ci) => { boundary = clamp01(ci / len); },
        onEnd: () => { if (token !== tokenRef.current) return; if (!started) { timerMode = true; setTeacherState('idle'); return; } end(); },
      });
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  const showOnBoard = (m: LiveMessage) => {
    const q = [...messages].reverse().find(x => x.from === 'student' && messages.indexOf(x) < messages.indexOf(m));
    setAnswer({ question: q?.text || 'From the chat', text: summarize(m.text), code: m.code, output: m.output, textProgress: 1, codeChars: m.code?.length || 0 });
    setPage('answer');
  };

  // ── Quiz fallback built from this course's real lesson content
  const fallbackQuiz = useCallback((): QuizQ[] => {
    const pool = session.modules.flatMap(m => m.slides.flatMap(s => s.keyPoints.map(k => ({ k, slide: s.title }))));
    const own = currentModule.slides.flatMap(s => s.keyPoints.map(k => ({ k, slide: s.title })));
    const picks = (own.length ? own : pool).slice(0, 5);
    return picks.map((p, i) => {
      const distractors = pool.filter(x => x.slide !== p.slide).sort(() => Math.random() - 0.5).slice(0, 3).map(x => x.k);
      while (distractors.length < 3) distractors.push('None of the above applies to this lesson');
      const options = [...distractors];
      const at = (i * 7 + 1) % 4;
      options.splice(at, 0, p.k);
      return { question: `Which statement is true about “${p.slide}”?`, options, correctIndex: at, explanation: `On the board we noted: ${p.k}.` };
    });
  }, [session.modules, currentModule.slides]);

  // ── Notes export
  const downloadNotes = () => {
    const slides = session.modules.flatMap(m => m.slides.map(s => ({ ...s, module: m.moduleTitle }))).filter(s => visited.includes(s.slideId));
    const qa = messages.filter(m => m.from !== 'system');
    const md = [
      `# ${session.courseTitle} — Class notes`, `Teacher: ${teacher.name} (${teacher.role}) · ${new Date().toLocaleString()}`, '',
      ...slides.flatMap(s => [`## ${s.title}`, `_${s.module}_`, '', s.explanation, '', ...s.keyPoints.map(k => `- ${k}`), '', hasRealCode(s.code) ? '```\n' + s.code + '\n```' : '', s.output ? `Output:\n\`\`\`\n${s.output}\n\`\`\`` : '', '']),
      qa.length ? '## Questions in class' : '',
      ...qa.map(m => `**${m.from === 'student' ? 'You' : teacher.name}:** ${m.text}${m.code ? '\n```\n' + m.code + '\n```' : ''}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${session.courseTitle.replace(/[^a-z0-9]+/gi, '_')}_notes.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success('Notes downloaded');
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || !joined) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.key === 'ArrowRight') nextSlideOrModule();
      if (e.key === 'ArrowLeft') prevSlideOrModule();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Captions (current sentence with spoken words highlighted)
  const caption = useMemo(() => {
    if (!joined || !seg || !playing) return null;
    const text = seg.text;
    const at = Math.floor(segProgress * text.length);
    const sentStart = Math.max(text.lastIndexOf('. ', Math.max(0, at - 1)) + 2, 0);
    const startIdx = sentStart >= text.length ? 0 : sentStart;
    let endIdx = text.indexOf('. ', at);
    endIdx = endIdx < 0 ? text.length : endIdx + 1;
    return { spoken: text.slice(startIdx, Math.max(startIdx, at)), rest: text.slice(Math.max(startIdx, at), endIdx) };
  }, [joined, seg, segProgress, playing]);

  const courseDone = hasCompletedCourse(session.modules);
  const Avatar = avatarMode === 'exact' ? ExactTeacher3D : TeacherAvatar3D;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0'), ss = String(elapsed % 60).padStart(2, '0');

  return (
    <main className="flex h-[100dvh] flex-col overflow-hidden bg-[#070b16] text-slate-100">
      {/* ── Header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-white/10 bg-[#0a1020] px-3 sm:px-4">
        <Link href={`/select-teacher?course=${encodeURIComponent(session.courseId)}`} onClick={() => cancelNarration()} aria-label="Change teacher" className="rounded-lg p-2 text-slate-400 hover:bg-white/10"><ArrowLeft className="h-4 w-4" /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{session.courseTitle}</p>
          <p className="truncate text-[11px] text-slate-400">{currentModule.moduleTitle}</p>
        </div>
        <div className="hidden md:flex items-center gap-3">
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${joined ? 'bg-rose-500/15 text-rose-300' : 'bg-white/5 text-slate-400'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${joined ? 'bg-rose-400 animate-pulse' : 'bg-slate-500'}`} />LIVE {joined && `${mm}:${ss}`}
          </span>
          <div className="w-40">
            <div className="flex justify-between text-[10px] text-slate-400"><span>Lesson {currentOverallSlideNumber}/{totalSlides}</span><span>{progressPercent}%</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10"><div className="h-full rounded-full transition-all" style={{ width: `${progressPercent}%`, background: teacher.color }} /></div>
          </div>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Switch teacher">
          {TEACHERS.map(t => (
            <button key={t.id} onClick={() => switchTeacher(t.id)} title={`${t.name} · ${t.role}`} aria-pressed={t.id === teacherId}
              className={`rounded-full transition ${t.id === teacherId ? 'ring-2 scale-110' : 'opacity-60 hover:opacity-100'}`} style={{ ['--tw-ring-color' as any]: t.color }}>
              <TeacherFace id={t.id} name={t.name} color={t.color} className="h-7 w-7" />
            </button>
          ))}
        </div>
        <Link href="/dashboard" onClick={() => cancelNarration()} className="hidden sm:flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10"><LogOut className="h-3.5 w-3.5" />Leave</Link>
      </header>

      {/* ── Stage + chat */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2 sm:p-3 lg:flex-row lg:overflow-hidden">
        <section className="relative h-[72vh] min-h-[480px] shrink-0 overflow-hidden rounded-3xl lg:h-auto lg:min-h-0 lg:flex-1"
          style={{ background: 'radial-gradient(ellipse 70% 40% at 50% -5%, rgba(255,236,200,0.18), transparent 70%), linear-gradient(180deg,#1b2336 0%,#161d2e 70%,#121826 100%)' }}>
          {/* wall panels */}
          <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.5) 0 1px, transparent 1px 120px)' }} />
          {/* floor */}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-[17%]" style={{ background: 'linear-gradient(180deg,#3b2a1f 0%,#2a1d15 100%)', boxShadow: 'inset 0 6px 14px rgba(0,0,0,0.45)' }}>
            <div className="absolute inset-0 opacity-25" style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(0,0,0,0.5) 0 2px, transparent 2px 90px)' }} />
          </div>

          {/* Smart board */}
          <div className="absolute left-[3%] right-[3%] top-[3%] bottom-[38%] lg:right-[25%] lg:bottom-[20%]">
            <SmartBoard
              page={page} onPageChange={setPage} slide={currentSlide} moduleTitle={currentModule.moduleTitle}
              lessonLabel={`Lesson ${currentOverallSlideNumber} of ${totalSlides}`}
              titleProgress={titleProgress} speechProgress={explainProgress} pointsRevealed={pointsRevealed}
              code={code} codeChars={codeChars} codeTyping={joined && seg?.kind === 'code' && segProgress < 0.86}
              onCodeChange={setCode} onResetCode={() => setCode(currentSlide.code)}
              run={run} onRun={src => { void doRun(src); setPage('code'); }}
              answer={answer} accent={teacher.color} live={joined} courseId={session.courseId} fileName={fileName}
            />
          </div>

          {/* Teacher */}
          <div className="absolute bottom-[2%] right-0 h-[46%] w-[46%] sm:w-[36%] lg:h-[88%] lg:w-[29%]">
            <Avatar key={`${teacherId}-${avatarMode}`} teacherStyle={teacherId} gesture={gesture} state={thinking ? 'thinking' : teacherState} boardSide="left" className="h-full w-full" />
            <div className="pointer-events-none absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[11px] backdrop-blur">
              <span className="font-semibold">{teacher.name}</span><span className="text-slate-400">{teacher.role}</span>
              {teacherState === 'speaking' && <span className="flex items-end gap-[2px] h-3">{[0, 1, 2, 3].map(i => <span key={i} className="w-[2px] rounded bg-emerald-300 animate-pulse" style={{ height: `${40 + ((i * 37) % 60)}%`, animationDelay: `${i * 0.12}s` }} />)}</span>}
              {thinking && <span className="text-amber-300">thinking…</span>}
            </div>
            <div className="absolute right-2 top-2 flex overflow-hidden rounded-lg border border-white/10 bg-black/50 text-[10px] backdrop-blur" role="group" aria-label="Teacher view">
              <button onClick={() => setMode('exact')} aria-pressed={avatarMode === 'exact'} className={`flex items-center gap-1 px-2 py-1 ${avatarMode === 'exact' ? 'bg-white/20 text-white' : 'text-slate-400'}`}><ImageIcon className="h-3 w-3" />Exact</button>
              <button onClick={() => setMode('rig')} aria-pressed={avatarMode === 'rig'} className={`flex items-center gap-1 px-2 py-1 ${avatarMode === 'rig' ? 'bg-white/20 text-white' : 'text-slate-400'}`} title="3D rig with full hand gestures"><Box className="h-3 w-3" />3D rig</button>
            </div>
          </div>

          {/* Captions */}
          {caption && (caption.spoken || caption.rest) && (
            <div className="absolute bottom-[3%] left-[3%] right-[48%] sm:right-[38%] lg:right-[31%] rounded-xl bg-black/60 px-3 py-2 text-[12px] sm:text-sm leading-snug backdrop-blur" aria-live="off">
              <span className="text-white">{caption.spoken}</span><span className="text-slate-400">{caption.rest}</span>
            </div>
          )}

          {/* Lesson finished banner */}
          {lessonDone && joined && (
            <div className="absolute left-1/2 top-[44%] z-40 w-[min(92%,420px)] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0d1426]/95 p-4 text-center shadow-2xl backdrop-blur lg:left-[38%]">
              {courseDone ? (
                <>
                  <Award className="mx-auto h-8 w-8 text-amber-300" />
                  <p className="mt-2 font-semibold">Course complete! 🎉</p>
                  <p className="text-xs text-slate-400">Your certificate is ready.</p>
                  <Link href="/certificates" className="mt-3 inline-block rounded-xl px-4 py-2 text-sm font-semibold text-white" style={{ background: teacher.color }}>View certificate</Link>
                </>
              ) : (
                <>
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                  <p className="mt-1.5 font-semibold">Lesson complete · +20 XP</p>
                  <p className="text-xs text-slate-400">{countdown !== null ? `Next lesson starts in ${countdown}s` : 'Ready when you are.'}</p>
                  <div className="mt-3 flex justify-center gap-2">
                    <button onClick={replay} className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs hover:bg-white/5"><Repeat className="h-3.5 w-3.5" />Replay</button>
                    <button onClick={() => setShowQuiz(true)} className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs hover:bg-white/5"><Brain className="h-3.5 w-3.5" />Quiz me</button>
                    {countdown !== null && <button onClick={() => setCountdown(null)} className="rounded-xl border border-white/10 px-3 py-2 text-xs hover:bg-white/5">Stay here</button>}
                    <button onClick={() => { setCountdown(null); setPlaying(true); nextSlideOrModule(); }} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white" style={{ background: teacher.color }}>Next lesson<SkipForward className="h-3.5 w-3.5" /></button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Join overlay */}
          {!joined && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-gradient-to-t from-black/70 via-black/35 to-black/10 lg:justify-start lg:pl-[8%]">
              <div className="w-[min(90%,420px)] rounded-3xl border border-white/10 bg-[#0d1426]/90 p-6 shadow-2xl backdrop-blur">
                <div className="flex items-center gap-3">
                  <TeacherFace id={teacher.id} name={teacher.name} color={teacher.color} className="h-12 w-12 ring-2" />
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300">Live class ready</p>
                    <p className="text-lg font-bold">{teacher.name} is waiting for you</p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-slate-300">Today: <span className="font-semibold text-white">{currentSlide.title}</span></p>
                <p className="mt-1 text-xs text-slate-400">{teacher.approach}</p>
                <button onClick={join} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3 font-semibold text-white shadow-lg" style={{ background: teacher.color }}>
                  <PlayCircle className="h-5 w-5" />Join live class
                </button>
                <p className="mt-2 text-center text-[11px] text-slate-500">Space = pause · ← → = lessons · ask anything in the chat</p>
              </div>
            </div>
          )}
        </section>

        <LiveChat
          className="h-[70vh] shrink-0 lg:h-auto lg:w-[360px] xl:w-[390px]"
          teacher={teacher} messages={messages} thinking={thinking} lessonPaused={joined && lessonPaused && !playing}
          onSend={ask} onShowOnBoard={showOnBoard} onResume={resume} onRaiseHand={raiseHand} inputRef={chatInputRef}
        />
      </div>

      {/* ── Control dock */}
      <footer className="flex h-16 shrink-0 items-center justify-between gap-2 border-t border-white/10 bg-[#0a1020] px-2 sm:px-4">
        <div className="flex items-center gap-1">
          <button onClick={() => setShowLessons(true)} className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs text-slate-300 hover:bg-white/10"><ListTree className="h-4 w-4" /><span className="hidden sm:inline">Lessons</span></button>
          <button onClick={() => setShowQuiz(true)} className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs text-slate-300 hover:bg-white/10"><Brain className="h-4 w-4" /><span className="hidden sm:inline">Quiz</span></button>
          <button onClick={downloadNotes} className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs text-slate-300 hover:bg-white/10"><Download className="h-4 w-4" /><span className="hidden sm:inline">Notes</span></button>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <button onClick={prevSlideOrModule} aria-label="Previous lesson" className="rounded-xl p-2.5 text-slate-300 hover:bg-white/10"><SkipBack className="h-4 w-4" /></button>
          <button onClick={joined ? togglePlay : join} aria-label={playing ? 'Pause lesson' : 'Play lesson'} className="grid h-11 w-11 place-items-center rounded-full text-white shadow-lg" style={{ background: teacher.color }}>
            {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
          </button>
          <button onClick={nextSlideOrModule} aria-label="Next lesson" className="rounded-xl p-2.5 text-slate-300 hover:bg-white/10"><SkipForward className="h-4 w-4" /></button>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => { setVoiceOn(v => !v); if (voiceOn) stopAllVoicePlayback(); }} aria-label={voiceOn ? 'Mute teacher' : 'Unmute teacher'} className="rounded-xl p-2.5 text-slate-300 hover:bg-white/10">{voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
          <select aria-label="Teaching speed" value={speed} onChange={e => setSpeed(Number(e.target.value))} className="rounded-lg bg-white/5 px-1.5 py-1.5 text-xs text-slate-200">
            {[0.75, 1, 1.25, 1.5].map(v => <option key={v} value={v} className="bg-slate-900">{v}×</option>)}
          </select>
          <button onClick={() => setAutoNext(a => !a)} aria-pressed={autoNext} title="Continue to the next lesson automatically" className={`hidden sm:block rounded-xl px-2.5 py-2 text-xs ${autoNext ? 'text-emerald-300' : 'text-slate-500'} hover:bg-white/10`}>Auto-next</button>
        </div>
      </footer>

      {/* Lessons drawer */}
      {showLessons && (
        <div className="fixed inset-0 z-[85] flex" role="dialog" aria-modal="true" aria-label="Lessons">
          <div className="h-full w-[min(92vw,380px)] overflow-y-auto border-r border-white/10 bg-[#0c1324] p-4">
            <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Course lessons</p><button onClick={() => setShowLessons(false)} aria-label="Close" className="rounded-lg p-1.5 hover:bg-white/10"><X className="h-4 w-4" /></button></div>
            {session.modules.map((m, mi) => (
              <div key={m.moduleId} className="mb-4">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{m.moduleTitle}</p>
                {m.slides.map((s, si) => {
                  const active = mi === session.currentModuleIndex && si === session.currentSlideIndex;
                  const done = m.status === 'completed' || (mi === session.currentModuleIndex && si < session.currentSlideIndex);
                  return (
                    <button key={s.slideId} onClick={() => { goToSlideInModule(mi, si); setShowLessons(false); }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${active ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5'}`}>
                      {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : active ? <PlayCircle className="h-4 w-4 shrink-0" style={{ color: teacher.color }} /> : <Circle className="h-4 w-4 shrink-0 text-slate-600" />}
                      <span className="line-clamp-2">{s.title}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <button aria-label="Close lessons" className="flex-1 bg-black/60" onClick={() => setShowLessons(false)} />
        </div>
      )}

      <QuizModal
        open={showQuiz} onClose={() => setShowQuiz(false)} topic={currentSlide.title} courseTitle={session.courseTitle}
        lessonContext={`${currentSlide.title}\n${currentSlide.explanation}\n${currentSlide.keyPoints.join('\n')}\n${currentSlide.code}`}
        fallback={fallbackQuiz} accent={teacher.color}
        onFinished={(score, total) => recordQuizResult(score, total, currentSlide.title, studentId === 'pending' ? 'guest' : studentId)}
      />
    </main>
  );
}
