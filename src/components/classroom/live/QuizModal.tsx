'use client';

import React, { useEffect, useState } from 'react';
import { X, Loader2, CheckCircle2, XCircle, Trophy, RotateCcw } from 'lucide-react';

export interface QuizQ { question: string; options: string[]; correctIndex: number; explanation: string }

interface Props {
  open: boolean;
  onClose: () => void;
  topic: string;
  courseTitle: string;
  lessonContext: string;
  fallback: () => QuizQ[];
  accent: string;
  onFinished: (score: number, total: number) => void;
}

export default function QuizModal({ open, onClose, topic, courseTitle, lessonContext, fallback, accent, onFinished }: Props) {
  const [qs, setQs] = useState<QuizQ[]>([]);
  const [loading, setLoading] = useState(false);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const load = async () => {
    setLoading(true); setI(0); setPicked(null); setScore(0); setDone(false);
    try {
      const res = await fetch('/api/generate-quiz', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, courseTitle, count: 5, lessonContext }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await res.json();
      const list: QuizQ[] = (data?.questions || []).filter((q: any) => q?.question && Array.isArray(q.options) && q.options.length >= 2);
      const generic = list.length && list.every((q: QuizQ) => /core objective|traffic spikes|modular code design/i.test(q.question));
      setQs(list.length >= 3 && !generic ? list.slice(0, 5) : fallback());
    } catch {
      setQs(fallback());
    } finally { setLoading(false); }
  };

  useEffect(() => { if (open) void load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const q = qs[i];
  const choose = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    if (k === q.correctIndex) setScore(s => s + 1);
  };
  const next = () => {
    if (i + 1 < qs.length) { setI(i + 1); setPicked(null); return; }
    setDone(true);
    onFinished(score, qs.length);
  };

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Lesson quiz">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#0f1729] p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400">Quick check</p>
            <h3 className="text-lg font-bold">{topic}</h3>
          </div>
          <button onClick={onClose} aria-label="Close quiz" className="rounded-lg p-2 text-slate-400 hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>

        {loading && <div className="flex items-center gap-3 py-10 justify-center text-slate-300"><Loader2 className="h-5 w-5 animate-spin" />Writing your questions…</div>}

        {!loading && !done && q && (
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs text-slate-400">
              <span>Question {i + 1} of {qs.length}</span>
              <div className="h-1.5 flex-1 rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${((i + (picked !== null ? 1 : 0)) / qs.length) * 100}%`, background: accent }} /></div>
            </div>
            <p className="mb-4 font-medium leading-relaxed">{q.question.replace(/^\d+\.\s*/, '')}</p>
            <div className="space-y-2">
              {q.options.map((o, k) => {
                const state = picked === null ? '' : k === q.correctIndex ? 'border-emerald-400 bg-emerald-400/10' : k === picked ? 'border-rose-400 bg-rose-400/10' : 'opacity-60';
                return (
                  <button key={k} onClick={() => choose(k)} disabled={picked !== null}
                    className={`flex w-full items-start gap-3 rounded-xl border border-white/10 px-3 py-2.5 text-left text-sm hover:bg-white/5 ${state}`}>
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/10 text-[11px]">{String.fromCharCode(65 + k)}</span>
                    <span className="flex-1">{o.replace(/^[A-D][.)]\s*/, '')}</span>
                    {picked !== null && k === q.correctIndex && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                    {picked === k && k !== q.correctIndex && <XCircle className="h-4 w-4 text-rose-400" />}
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className="mt-4 rounded-xl bg-white/5 p-3 text-sm text-slate-300">{q.explanation}</div>
            )}
            <div className="mt-5 flex justify-end">
              <button onClick={next} disabled={picked === null} className="rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" style={{ background: accent }}>
                {i + 1 < qs.length ? 'Next question' : 'See my score'}
              </button>
            </div>
          </div>
        )}

        {done && (
          <div className="py-6 text-center">
            <Trophy className="mx-auto mb-3 h-10 w-10 text-amber-300" />
            <p className="text-3xl font-bold">{score} / {qs.length}</p>
            <p className="mt-1 text-sm text-slate-400">{score === qs.length ? 'Perfect! You really got this.' : score >= qs.length / 2 ? 'Nice work — review the board for the ones you missed.' : 'Let’s go over this lesson again together.'}</p>
            <p className="mt-1 text-xs text-emerald-300">+{score * 10} XP added to your dashboard</p>
            <div className="mt-5 flex justify-center gap-2">
              <button onClick={() => void load()} className="flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5"><RotateCcw className="h-4 w-4" />New quiz</button>
              <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-white" style={{ background: accent }}>Back to class</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
