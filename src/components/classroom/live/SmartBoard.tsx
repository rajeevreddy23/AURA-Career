'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  PenLine, Highlighter, Eraser, Play, Loader2, Code2, Lightbulb, MessageCircleQuestion,
  Pencil, Check, Copy, Maximize2, Minimize2, TerminalSquare, RotateCcw, ExternalLink,
} from 'lucide-react';
import type { LessonSlide } from '@/hooks/useClassroomState';
import { HighlightedCode } from './codeHighlight';
import { InteractiveDiagram } from '@/components/classroom/InteractiveDiagram';

export type BoardPage = 'concept' | 'code' | 'answer';
export interface RunState { status: 'idle' | 'running' | 'done'; output: string; ms?: number; simulated?: boolean; ok?: boolean }
export interface BoardAnswer { question: string; text: string; code?: string; output?: string; textProgress: number; codeChars: number }

interface Props {
  page: BoardPage;
  onPageChange: (p: BoardPage) => void;
  slide: LessonSlide;
  moduleTitle: string;
  lessonLabel: string;
  titleProgress: number;
  speechProgress: number;
  pointsRevealed: number;
  code: string;
  codeChars: number;
  codeTyping: boolean;
  onCodeChange: (code: string) => void;
  onResetCode: () => void;
  run: RunState;
  onRun: (code: string) => void;
  answer?: BoardAnswer | null;
  accent: string;
  live: boolean;
  courseId: string;
  fileName: string;
}

function Written({ text, progress, className = '', pen = true }: { text: string; progress: number; className?: string; pen?: boolean }) {
  const n = Math.round(Math.max(0, Math.min(1, progress)) * text.length);
  const writing = n > 0 && n < text.length;
  return (
    <span className={className}>
      <span>{text.slice(0, n)}</span>
      {writing && pen && <PenLine aria-hidden className="inline-block -mt-2 ml-0.5 h-5 w-5 text-slate-500 rotate-[-12deg]" />}
      <span aria-hidden className="opacity-0">{text.slice(n)}</span>
    </span>
  );
}

const MARKERS = ['#1d4ed8', '#dc2626', '#16a34a', '#0f172a'];

export default function SmartBoard(props: Props) {
  const {
    page, onPageChange, slide, moduleTitle, lessonLabel, titleProgress, speechProgress, pointsRevealed,
    code, codeChars, codeTyping, onCodeChange, onResetCode, run, onRun, answer, accent, live, courseId, fileName,
  } = props;
  const [tool, setTool] = useState<'none' | 'pen' | 'highlight'>('none');
  const [color, setColor] = useState(MARKERS[0]);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [full, setFull] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const [clock, setClock] = useState('');

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  // Clear student ink when the lesson changes
  useEffect(() => { clearInk(); setEditing(false); }, [slide.slideId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Size the ink layer to the board
  useEffect(() => {
    const cv = canvasRef.current, host = boardRef.current;
    if (!cv || !host) return;
    const fit = () => {
      const r = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const prev = cv.width ? cv.toDataURL() : null;
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      cv.style.width = `${r.width}px`; cv.style.height = `${r.height}px`;
      const ctx = cv.getContext('2d')!;
      ctx.scale(dpr, dpr);
      if (prev) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = prev; }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    return () => ro.disconnect();
  }, [full]);

  function clearInk() {
    const cv = canvasRef.current;
    if (!cv) return;
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
  }
  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: React.PointerEvent) => {
    if (tool === 'none') return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drawing.current = pos(e);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drawing.current || tool === 'none') return;
    const ctx = canvasRef.current!.getContext('2d')!;
    const p = pos(e);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'highlight' ? `${color}55` : color;
    ctx.lineWidth = tool === 'highlight' ? 16 : 3;
    ctx.beginPath(); ctx.moveTo(drawing.current.x, drawing.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    drawing.current = p;
  };
  const onUp = () => { drawing.current = null; };

  const codeDone = codeChars >= code.length;
  const tabs: { id: BoardPage; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'concept', label: 'Concept', icon: <Lightbulb className="h-3.5 w-3.5" />, show: true },
    { id: 'code', label: 'Live Code', icon: <Code2 className="h-3.5 w-3.5" />, show: !!code },
    { id: 'answer', label: 'Q&A', icon: <MessageCircleQuestion className="h-3.5 w-3.5" />, show: !!answer },
  ];

  const keyPoints = slide.keyPoints || [];

  return (
    <div className={full ? 'fixed inset-0 z-[80] bg-[#0b1020] p-3 sm:p-6' : 'absolute inset-0'}>
      {/* Bezel */}
      <div className="relative h-full w-full rounded-[22px] p-[10px] sm:p-[14px] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.75),0_0_0_1px_rgba(255,255,255,0.08)]"
        style={{ background: 'linear-gradient(160deg,#3a3f47 0%,#1e2228 45%,#2b3037 100%)' }}>
        <div className="absolute bottom-[3px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 text-[9px] tracking-[0.3em] text-slate-400/70 select-none">
          <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-500'}`} />AURA BOARD
        </div>

        {/* Screen */}
        <div ref={boardRef} className="relative h-full w-full overflow-hidden rounded-[12px] bg-[#fbfcfe]"
          style={{ backgroundImage: 'radial-gradient(circle at 70% -20%, rgba(255,255,255,0.9), transparent 55%), linear-gradient(rgba(15,23,42,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(15,23,42,0.035) 1px, transparent 1px)', backgroundSize: 'auto, 28px 28px, 28px 28px' }}>
          {/* glass glare */}
          <div aria-hidden className="pointer-events-none absolute -top-1/2 -left-1/4 h-[140%] w-1/3 rotate-12 bg-gradient-to-r from-transparent via-white/40 to-transparent" />

          {/* Toolbar */}
          <div className="relative z-20 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/80 px-3 py-1.5 backdrop-blur">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {tabs.filter(t => t.show).map(t => (
                <button key={t.id} onClick={() => onPageChange(t.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${page === t.id ? 'text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}
                  style={page === t.id ? { background: accent } : undefined}>
                  {t.icon}{t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <span className="hidden md:inline text-[11px] text-slate-400 mr-2 whitespace-nowrap">{lessonLabel} · {clock}</span>
              <button aria-label="Pen" aria-pressed={tool === 'pen'} onClick={() => setTool(t => t === 'pen' ? 'none' : 'pen')} className={`rounded-md p-1.5 ${tool === 'pen' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}><Pencil className="h-3.5 w-3.5" /></button>
              <button aria-label="Highlighter" aria-pressed={tool === 'highlight'} onClick={() => setTool(t => t === 'highlight' ? 'none' : 'highlight')} className={`rounded-md p-1.5 ${tool === 'highlight' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}><Highlighter className="h-3.5 w-3.5" /></button>
              {tool !== 'none' && MARKERS.map(c => (
                <button key={c} aria-label={`Ink colour ${c}`} onClick={() => setColor(c)} className={`h-4 w-4 rounded-full border-2 ${color === c ? 'border-slate-900 scale-110' : 'border-white'}`} style={{ background: c }} />
              ))}
              <button aria-label="Clear ink" onClick={clearInk} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Eraser className="h-3.5 w-3.5" /></button>
              <button aria-label={full ? 'Exit full screen' : 'Full screen board'} onClick={() => setFull(f => !f)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">{full ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}</button>
            </div>
          </div>

          {/* Pages */}
          <div className="relative z-10 h-[calc(100%-38px)] overflow-y-auto px-4 sm:px-7 py-4 sm:py-5 text-slate-900">
            {page === 'concept' && (
              <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,0.85fr)] items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    {slide.conceptTag && <span className="text-[10px] font-bold tracking-[0.18em] uppercase px-2 py-0.5 rounded-md" style={{ color: accent, background: `${accent}14` }}>{slide.conceptTag}</span>}
                    <span className="text-[11px] text-slate-400 truncate">{moduleTitle}</span>
                  </div>
                  <h2 className="font-hand text-[clamp(1.6rem,2.6vw,2.6rem)] leading-[1.1] text-[#1e3a8a]">
                    <Written text={slide.title} progress={titleProgress} />
                  </h2>
                  <svg aria-hidden viewBox="0 0 300 10" className="h-2.5 w-[60%] mt-0.5" preserveAspectRatio="none">
                    <path d="M2 7 C 60 2, 120 9, 180 4 S 270 6, 298 3" fill="none" stroke="#dc2626" strokeWidth="2.4" strokeLinecap="round"
                      strokeDasharray="320" strokeDashoffset={320 - 320 * Math.min(1, titleProgress * 1.2)} />
                  </svg>
                  <p className="font-hand text-[clamp(1.1rem,1.55vw,1.5rem)] leading-snug text-slate-800 mt-3">
                    <Written text={slide.explanation} progress={speechProgress} pen={false} />
                  </p>

                  {keyPoints.length > 0 && (
                    <div className="mt-4">
                      <p className="font-hand text-xl text-[#b91c1c] mb-1">Key points</p>
                      <ol className="space-y-1.5">
                        {keyPoints.map((kp, i) => (
                          <li key={i} className={`flex gap-2 font-hand text-[clamp(1.05rem,1.4vw,1.4rem)] leading-snug transition-all duration-500 ${i < pointsRevealed ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2'}`}>
                            <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 border-[#16a34a] text-[#16a34a]"><Check className="h-3 w-3" strokeWidth={3} /></span>
                            <span className="text-slate-800">{kp}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
                <div className="space-y-3 min-w-0">
                  {slide.diagramType !== 'none' && <InteractiveDiagram type={slide.diagramType} className="min-h-[180px] shadow-lg" />}
                  {code && (
                    <button onClick={() => onPageChange('code')} className="group w-full text-left rounded-xl bg-[#0d1424] p-3 shadow-lg ring-1 ring-slate-800">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5"><span className="font-mono">{fileName}</span><span className="group-hover:text-cyan-300">Open live code →</span></div>
                      <pre className="font-mono text-[11px] leading-5 max-h-36 overflow-hidden"><HighlightedCode code={code} chars={codeChars} /></pre>
                    </button>
                  )}
                </div>
              </div>
            )}

            {page === 'code' && (
              <CodeWindow
                code={code} chars={codeChars} typing={codeTyping} done={codeDone}
                editing={editing} setEditing={setEditing} onCodeChange={onCodeChange} onResetCode={onResetCode}
                run={run} onRun={onRun} fileName={fileName} exampleTitle={slide.exampleTitle}
                copied={copied} onCopy={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                courseId={courseId}
              />
            )}

            {page === 'answer' && answer && (
              <div className="space-y-3">
                <p className="font-hand text-2xl text-[#b91c1c]">Q: <span className="text-slate-800">{answer.question}</span></p>
                <p className="font-hand text-[clamp(1.05rem,1.45vw,1.45rem)] leading-snug text-slate-800 whitespace-pre-line">
                  <Written text={answer.text} progress={answer.textProgress} pen={false} />
                </p>
                {answer.code && (
                  <div className="rounded-xl bg-[#0d1424] p-3 shadow-lg ring-1 ring-slate-800">
                    <pre className="font-mono text-[12px] leading-5 overflow-x-auto"><HighlightedCode code={answer.code} chars={answer.codeChars} caret={answer.codeChars < answer.code.length} /></pre>
                    {answer.output && answer.codeChars >= answer.code.length && (
                      <pre className="mt-2 border-t border-slate-700 pt-2 font-mono text-[11.5px] text-emerald-300 whitespace-pre-wrap">{answer.output}</pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Student ink layer */}
          <canvas
            ref={canvasRef}
            aria-label="Annotation layer"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
            className={`absolute inset-0 z-30 ${tool === 'none' ? 'pointer-events-none' : 'cursor-crosshair touch-none'}`}
          />
        </div>
      </div>
    </div>
  );
}

function CodeWindow(p: {
  code: string; chars: number; typing: boolean; done: boolean; editing: boolean; setEditing: (v: boolean) => void;
  onCodeChange: (c: string) => void; onResetCode: () => void; run: RunState; onRun: (c: string) => void;
  fileName: string; exampleTitle: string; copied: boolean; onCopy: () => void; courseId: string;
}) {
  const lines = p.code.split('\n').length;
  return (
    <div className="flex h-full min-h-[300px] flex-col overflow-hidden rounded-xl bg-[#0d1424] shadow-2xl ring-1 ring-slate-800">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#111a2e] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex gap-1"><i className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" /><i className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" /><i className="h-2.5 w-2.5 rounded-full bg-[#28c840]" /></span>
          <span className="ml-2 font-mono text-[11px] text-slate-300 truncate">{p.fileName}</span>
          <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-slate-500 truncate">· {p.exampleTitle}</span>
          {p.typing && <span className="flex items-center gap-1 text-[10px] text-cyan-300"><span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse" />teacher typing</span>}
        </div>
        <div className="flex items-center gap-1">
          <button onClick={p.onCopy} className="rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 flex items-center gap-1">{p.copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}<span className="hidden sm:inline">{p.copied ? 'Copied' : 'Copy'}</span></button>
          <button onClick={() => p.setEditing(!p.editing)} disabled={!p.done} className="rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1"><Pencil className="h-3 w-3" /><span className="hidden sm:inline">{p.editing ? 'Done' : 'Edit'}</span></button>
          {p.editing && <button onClick={p.onResetCode} className="rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 flex items-center gap-1"><RotateCcw className="h-3 w-3" /></button>}
          <button onClick={() => p.onRun(p.code)} disabled={!p.done || p.run.status === 'running'} className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-emerald-950 hover:bg-emerald-400 disabled:opacity-40 flex items-center gap-1">
            {p.run.status === 'running' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}Run
          </button>
        </div>
      </div>
      <div className="relative flex-1 min-h-0 overflow-auto">
        {p.editing ? (
          <textarea
            aria-label="Edit code"
            value={p.code}
            spellCheck={false}
            onChange={e => p.onCodeChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget; const s = t.selectionStart; p.onCodeChange(p.code.slice(0, s) + '    ' + p.code.slice(t.selectionEnd)); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 4; }); }
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') p.onRun(p.code);
            }}
            className="absolute inset-0 h-full w-full resize-none bg-transparent p-3 pl-12 font-mono text-[12.5px] leading-6 text-slate-100 outline-none caret-cyan-300"
          />
        ) : (
          <div className="flex p-3 font-mono text-[12.5px] leading-6">
            <div aria-hidden className="select-none pr-3 text-right text-slate-600">{Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}</div>
            <pre className="min-w-0 flex-1"><HighlightedCode code={p.code} chars={p.chars} caret={p.typing || !p.done} /></pre>
          </div>
        )}
      </div>
      <div className="border-t border-slate-800 bg-[#0a101d]">
        <div className="flex items-center justify-between px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-500">
          <span className="flex items-center gap-1.5"><TerminalSquare className="h-3 w-3" />Output</span>
          <span className="flex items-center gap-2 normal-case tracking-normal">
            {p.run.status === 'done' && p.run.ms !== undefined && <span>{p.run.simulated ? 'expected output' : `ran in ${Math.round(p.run.ms)} ms`}</span>}
            <Link href={`/coding-lab?courseId=${encodeURIComponent(p.courseId)}`} className="flex items-center gap-1 text-slate-400 hover:text-cyan-300">Coding Lab <ExternalLink className="h-3 w-3" /></Link>
          </span>
        </div>
        <pre className={`max-h-32 min-h-[52px] overflow-auto px-3 pb-3 font-mono text-[12px] whitespace-pre-wrap ${p.run.ok === false ? 'text-rose-300' : 'text-emerald-300'}`}>
          {p.run.status === 'idle' && <span className="text-slate-500">Press Run (or Ctrl + Enter while editing) to execute this code.</span>}
          {p.run.status === 'running' && <span className="text-slate-400">Running…</span>}
          {p.run.status === 'done' && p.run.output}
        </pre>
      </div>
    </div>
  );
}
