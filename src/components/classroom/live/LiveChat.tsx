'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Send, Mic, MicOff, Hand, Presentation, Copy, Check, Play, Sparkles } from 'lucide-react';
import type { TeacherProfile } from '@/lib/ai/teachers';
import { HighlightedCode } from './codeHighlight';

export interface LiveMessage {
  id: string;
  from: 'teacher' | 'student' | 'system';
  text: string;
  code?: string;
  output?: string;
  at: string;
  animate?: boolean;
  followUp?: string;
  answer?: boolean;
}

interface Props {
  teacher: TeacherProfile;
  messages: LiveMessage[];
  thinking: boolean;
  lessonPaused: boolean;
  onSend: (text: string) => void;
  onShowOnBoard: (m: LiveMessage) => void;
  onResume: () => void;
  onRaiseHand: () => void;
  className?: string;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
}

function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i} className="rounded bg-slate-950/70 px-1 py-0.5 font-mono text-[11.5px] text-cyan-200">{part.slice(1, -1)}</code>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function RichText({ text }: { text: string }) {
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return (
    <>
      {blocks.map((b, i) => {
        if (b.startsWith('```')) {
          const m = b.match(/```(\w+)?\n?([\s\S]*?)```/);
          const code = (m?.[2] || '').trim();
          if (!code) return null;
          return <pre key={i} className="my-2 overflow-x-auto rounded-lg bg-[#0b1222] p-2.5 font-mono text-[11.5px] leading-5 ring-1 ring-slate-800"><HighlightedCode code={code} /></pre>;
        }
        return b.split('\n').map((line, j) => {
          const t = line.trim();
          if (!t) return <div key={`${i}-${j}`} className="h-1.5" />;
          if (/^#{1,4}\s/.test(t)) return <p key={`${i}-${j}`} className="mt-1 font-semibold text-white">{inline(t.replace(/^#+\s/, ''))}</p>;
          if (/^[-*•]\s/.test(t)) return <p key={`${i}-${j}`} className="flex gap-1.5 pl-1"><span className="text-slate-400">•</span><span>{inline(t.slice(2))}</span></p>;
          if (/^\d+[.)]\s/.test(t)) return <p key={`${i}-${j}`} className="pl-1">{inline(t)}</p>;
          return <p key={`${i}-${j}`}>{inline(t)}</p>;
        });
      })}
    </>
  );
}

function TypeOut({ text, animate, onTick }: { text: string; animate?: boolean; onTick?: () => void }) {
  const [n, setN] = useState(animate ? 0 : text.length);
  useEffect(() => {
    if (!animate) { setN(text.length); return; }
    let raf = 0; const start = performance.now();
    const step = () => {
      const next = Math.min(text.length, Math.floor(((performance.now() - start) / 1000) * 90));
      setN(next); onTick?.();
      if (next < text.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return <RichText text={n >= text.length ? text : text.slice(0, n) + '▍'} />;
}

export function TeacherFace({ id, name, color, className = '' }: { id: string; name: string; color: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/teachers/exact/${id}-face.webp`} alt={name} className={`shrink-0 rounded-full object-cover ${className}`} style={{ background: `${color}33`, ['--tw-ring-color' as any]: color }} />
  );
}

const CHIPS = ['Explain that more simply', 'Give me another example', 'Why does this work?', 'What are common mistakes?', 'Quiz me on this'];

export default function LiveChat({ teacher, messages, thinking, lessonPaused, onSend, onShowOnBoard, onResume, onRaiseHand, className = '', inputRef }: Props) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<any>(null);
  const localInput = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef || localInput;

  const toBottom = () => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight; };
  useEffect(toBottom, [messages.length, thinking]);
  useEffect(() => () => recRef.current?.abort?.(), []);

  const send = (t = text) => {
    const v = t.trim();
    if (!v || thinking) return;
    onSend(v); setText('');
  };

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setText(t => t || 'Voice input is not supported in this browser — please type.'); return; }
    if (listening) { recRef.current?.stop(); return; }
    const r = new SR();
    r.lang = 'en-US'; r.interimResults = true; r.continuous = false;
    r.onresult = (e: any) => { const tr = Array.from(e.results).map((x: any) => x[0].transcript).join(' '); setText(tr); if (e.results[e.results.length - 1].isFinal) { setListening(false); send(tr); } };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recRef.current = r; setListening(true); onRaiseHand();
    try { r.start(); } catch { setListening(false); }
  };

  return (
    <aside className={`flex min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0e1526]/95 shadow-2xl ${className}`} aria-label="Live chat with your teacher">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <TeacherFace id={teacher.id} name={teacher.name} color={teacher.color} className="h-10 w-10 ring-2" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">Live chat · {teacher.name}</p>
          <p className="flex items-center gap-1.5 text-[11px] text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />{thinking ? `${teacher.name} is thinking…` : lessonPaused ? 'Lesson paused — ask away' : 'In class · replies instantly'}</p>
        </div>
        <button onClick={() => { onRaiseHand(); ref.current?.focus(); }} className="flex items-center gap-1 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25" title="Pause the lesson and ask a question">
          <Hand className="h-3.5 w-3.5" />Raise hand
        </button>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4" aria-live="polite">
        {messages.map(m => {
          if (m.from === 'system') return (
            <div key={m.id} className="flex justify-center"><span className="rounded-full bg-white/5 px-3 py-1 text-[11px] text-slate-400">{m.text}</span></div>
          );
          const mine = m.from === 'student';
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
              {!mine && (
                <TeacherFace id={teacher.id} name={teacher.name} color={teacher.color} className="mt-0.5 h-7 w-7" />
              )}
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${mine ? 'rounded-br-md bg-indigo-600 text-white' : 'rounded-bl-md bg-white/[0.06] text-slate-200 ring-1 ring-white/5'}`}>
                {mine ? m.text : <TypeOut text={m.text} animate={m.animate} onTick={toBottom} />}
                {m.code && (
                  <div className="mt-2 overflow-hidden rounded-lg ring-1 ring-slate-800">
                    <pre className="max-h-48 overflow-auto bg-[#0b1222] p-2.5 font-mono text-[11.5px] leading-5"><HighlightedCode code={m.code} /></pre>
                    {m.output && <pre className="border-t border-slate-800 bg-[#080d18] p-2 font-mono text-[11px] text-emerald-300 whitespace-pre-wrap">{m.output}</pre>}
                  </div>
                )}
                {!mine && m.answer && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button onClick={() => onShowOnBoard(m)} className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"><Presentation className="h-3 w-3" />Show on board</button>
                    {m.code && <button onClick={() => { navigator.clipboard?.writeText(m.code!); setCopied(m.id); setTimeout(() => setCopied(null), 1400); }} className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10">{copied === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}Copy</button>}
                  </div>
                )}
                {!mine && m.followUp && (
                  <button onClick={() => send(m.followUp)} className="mt-2 block w-full rounded-lg border border-white/10 px-2 py-1.5 text-left text-[11.5px] text-indigo-200 hover:bg-white/5"><Sparkles className="mr-1 inline h-3 w-3" />{m.followUp}</button>
                )}
              </div>
            </div>
          );
        })}
        {thinking && (
          <div className="flex items-center gap-2 pl-9 text-xs text-slate-400">
            <span className="flex gap-1">{[0, 1, 2].map(i => <span key={i} className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}</span>
            {teacher.name} is thinking
          </div>
        )}
      </div>

      {lessonPaused && !thinking && (
        <button onClick={onResume} className="mx-3 mb-2 flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-white" style={{ background: teacher.color }}>
          <Play className="h-3.5 w-3.5 fill-current" />Resume the lesson
        </button>
      )}

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2">
        {CHIPS.map(c => (
          <button key={c} onClick={() => send(c)} disabled={thinking} className="whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-40">{c}</button>
        ))}
      </div>

      <form onSubmit={e => { e.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-white/10 p-3">
        <textarea
          ref={ref}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          onFocus={onRaiseHand}
          rows={1}
          placeholder={`Ask ${teacher.name} anything…`}
          aria-label={`Message ${teacher.name}`}
          className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-indigo-400/60"
        />
        <button type="button" onClick={toggleMic} aria-label={listening ? 'Stop voice input' : 'Ask by voice'} className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${listening ? 'bg-rose-500 text-white animate-pulse' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button type="submit" disabled={!text.trim() || thinking} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white disabled:opacity-40" style={{ background: teacher.color }}>
          <Send className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
