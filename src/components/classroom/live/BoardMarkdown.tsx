'use client';

import { motion } from 'framer-motion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Eye, Lock, Loader2, Pencil, Play, RotateCcw, Terminal } from 'lucide-react';
import { HighlightedCode } from './codeHighlight';
import { runCode } from '@/lib/classroom/codeRunner';

export type Block =
  | { t: 'h'; level: 2 | 3; text: string; done: boolean }
  | { t: 'p'; text: string; done: boolean }
  | { t: 'ul' | 'ol'; items: string[]; done: boolean }
  | { t: 'quote'; text: string; done: boolean }
  | { t: 'table'; head: string[]; rows: string[][]; done: boolean }
  | { t: 'code'; lang: string; code: string; expected?: string; done: boolean }
  | { t: 'hr'; done: boolean };

const splitRow = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());

/** Parse (possibly partial) Markdown from the model into board blocks. */
export function parseBoard(md: string, streaming: boolean): Block[] {
  const lines = md.replace(/\r/g, '').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*```\s*([\w+-]*)/);
    if (fence) {
      const lang = (fence[1] || '').toLowerCase();
      const body: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (/^\s*```\s*$/.test(lines[i])) { closed = true; i++; break; }
        body.push(lines[i]); i++;
      }
      const code = body.join('\n');
      const prev = out[out.length - 1];
      if ((lang === 'output' || lang === 'text-output' || lang === 'stdout') && prev && prev.t === 'code' && prev.lang !== 'text') {
        prev.expected = code; prev.done = closed;
      } else out.push({ t: 'code', lang: lang || 'text', code, done: closed });
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push({ t: 'h', level: h[1].length <= 2 ? 2 : 3, text: h[2].trim(), done: true }); i++; continue; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { out.push({ t: 'hr', done: true }); i++; continue; }
    if (/^\s*>/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push({ t: 'quote', text: q.join(' ').trim(), done: i < lines.length }); continue;
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(line); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(splitRow(lines[i])); i++; }
      out.push({ t: 'table', head, rows, done: i < lines.length }); continue;
    }
    const li = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[1]);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
        if (m && /\d/.test(m[1]) === ordered) { items.push(m[2]); i++; }
        else if (/^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1] += ' ' + lines[i].trim(); i++; }
        else break;
      }
      out.push({ t: ordered ? 'ol' : 'ul', items, done: i < lines.length }); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*```|\s*>|\s*\|)/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { para.push(lines[i].trim()); i++; }
    out.push({ t: 'p', text: para.join(' '), done: i < lines.length });
  }
  // every block before the last one is finished; the last one only when the stream has ended
  return out.map((b, idx) => (idx < out.length - 1 || !streaming ? { ...b, done: true } : b)) as Block[];
}

const stripInline = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1');

const SPOKEN: Record<string, { table: string; diagram: string; code: string; output: string }> = {
  en: { table: 'I have put a comparison table on the board. Have a look at each row.', diagram: 'Here is a small picture of it on the board.', code: 'Let me write the code on the board.', output: ' And this is the output you should see.' },
  hi: { table: 'मैंने बोर्ड पर एक तुलना तालिका बनाई है। हर पंक्ति को देखिए।', diagram: 'बोर्ड पर इसका एक छोटा चित्र देखिए।', code: 'अब मैं बोर्ड पर कोड लिखता हूँ।', output: ' और आपको यह आउटपुट दिखना चाहिए।' },
  te: { table: 'నేను బోర్డు మీద ఒక పోలిక పట్టిక రాశాను. ప్రతి వరుసను చూడండి.', diagram: 'బోర్డు మీద దీని చిన్న చిత్రం చూడండి.', code: 'ఇప్పుడు బోర్డు మీద కోడ్ చూద్దాం.', output: ' మీకు ఈ అవుట్‌పుట్ కనిపించాలి.' },
  ta: { table: 'பலகையில் ஒரு ஒப்பீட்டு அட்டவணை உள்ளது. ஒவ்வொரு வரிசையையும் பாருங்கள்.', diagram: 'பலகையில் இதன் சிறிய படத்தைப் பாருங்கள்.', code: 'இப்போது பலகையில் குறியீட்டைப் பார்ப்போம்.', output: ' நீங்கள் இந்த வெளியீட்டைக் காண வேண்டும்.' },
};
// gender-neutral Hindi for the code line, since teachers of both genders use it
SPOKEN.hi.code = 'अब बोर्ड पर कोड देखते हैं।';

/** Words the teacher says for a block (no markdown, no emoji). */
export function speakable(b: Block, lang = 'en'): string {
  const say = SPOKEN[lang] || SPOKEN.en;
  const english = (SPOKEN[lang] ? lang : 'en') === 'en';
  const clean = (s: string) => stripInline(s).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
  switch (b.t) {
    case 'h': return b.level === 2 ? clean(b.text) : '';
    case 'p': return clean(b.text);
    case 'quote': return clean(b.text);
    case 'ul': case 'ol': return b.items.map((it, i) => {
      const t = clean(it).replace(/\.$/, '');
      const soft = /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
      if (!english) return `${t}.`;
      return `${b.t === 'ol' ? ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][i] || 'Next' : 'Also'}, ${soft}.`;
    }).join(' ');
    case 'table': return say.table;
    case 'code': return b.lang === 'text' ? say.diagram : `${say.code}${b.expected ? say.output : ''}`;
    default: return '';
  }
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i} className="font-semibold text-foreground">{p.slice(2, -2)}</strong>;
        if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-primary">{p.slice(1, -1)}</code>;
        if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}

export function CodeBlock({ block, active, accent, onRun }: { block: Extract<Block, { t: 'code' }>; active: boolean; accent: string; onRun?: () => void }) {
  const [code, setCode] = useState(block.code);
  const [edited, setEdited] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [run, setRun] = useState<{ status: 'idle' | 'running' | 'done'; output: string; ms?: number; ok?: boolean; simulated?: boolean }>({ status: 'idle', output: '' });
  useEffect(() => { if (!edited) setCode(block.code); }, [block.code, edited]);
  const lang = block.lang === 'py' ? 'python' : block.lang === 'js' ? 'javascript' : block.lang;
  const runnable = lang !== 'text' && block.done;

  const doRun = async () => {
    onRun?.();
    setRun({ status: 'running', output: '' });
    const r = await runCode(code, { hint: lang, expectedOutput: block.expected });
    setRun({ status: 'done', output: r.output, ms: r.ms, ok: r.ok, simulated: r.simulated });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* ignore */ } };

  return (
    <div className={`overflow-hidden rounded-2xl border bg-[#0b1020] shadow-sm transition ${active ? 'border-primary/60 ring-2 ring-primary/20' : 'border-slate-800/80'}`}>
      <div className="flex items-center justify-between gap-2 border-b border-white/5 bg-white/[0.03] px-3 py-1.5">
        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
          <span className="flex gap-1"><i className="h-2.5 w-2.5 rounded-full bg-rose-400/80" /><i className="h-2.5 w-2.5 rounded-full bg-amber-300/80" /><i className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" /></span>
          <span className="ml-1 font-mono">{lang === 'text' ? 'picture' : lang}</span>
          {edited && <span className="rounded bg-amber-400/15 px-1.5 text-amber-300">edited</span>}
        </div>
        <div className="flex items-center gap-1">
          {lang !== 'text' && block.done && (
            <button onClick={() => setEditing(e => !e)} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 transition hover:bg-white/10"><Pencil className="h-3 w-3" />{editing ? 'Done' : 'Edit'}</button>
          )}
          {edited && <button onClick={() => { setCode(block.code); setEdited(false); }} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"><RotateCcw className="h-3 w-3" />Reset</button>}
          <button onClick={copy} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10">{copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}{copied ? 'Copied' : 'Copy'}</button>
          {runnable && (
            <button onClick={doRun} disabled={run.status === 'running'} className="flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60" style={{ background: `color-mix(in srgb, ${accent} 82%, #000)` }}>
              {run.status === 'running' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}Run
            </button>
          )}
        </div>
      </div>
      {editing ? (
        <textarea
          value={code} spellCheck={false}
          onChange={e => { setCode(e.target.value); setEdited(true); }}
          className="block w-full resize-y bg-transparent px-4 py-3 font-mono text-[12.5px] leading-6 text-slate-100 outline-none"
          rows={Math.min(24, Math.max(5, code.split('\n').length + 1))}
        />
      ) : (
        <pre className="overflow-x-auto px-4 py-3 font-mono text-[12.5px] leading-6 text-slate-100">
          <HighlightedCode code={code} caret={!block.done} />
        </pre>
      )}
      {(run.status !== 'idle' || block.expected) && (
        <div className="border-t border-white/5 bg-black/30 px-4 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            <Terminal className="h-3 w-3" />
            {run.status === 'idle' ? 'Expected output' : run.status === 'running' ? 'Running…' : `Output${run.ms ? ` · ${Math.round(run.ms)}ms` : ''}${run.simulated ? ' · simulated' : ''}`}
          </div>
          <pre className={`whitespace-pre-wrap font-mono text-[12.5px] leading-6 ${run.status === 'done' && run.ok === false ? 'text-rose-300' : 'text-emerald-300'}`}>
            {run.status === 'idle' ? block.expected : run.status === 'running' ? '' : run.output || '(no output)'}
          </pre>
        </div>
      )}
    </div>
  );
}

interface ViewProps {
  blocks: Block[];
  activeIdx: number;
  streaming: boolean;
  accent: string;
  /** coach style: hint/solution sections start hidden until revealed */
  gated: boolean;
  revealed: Set<number>;
  onReveal: (headingIdx: number) => void;
  onRunCode?: () => void;
  setBlockRef?: (idx: number, el: HTMLDivElement | null) => void;
}

const GATE = /^(hint\s*\d*|solution|answer)\b/i;

/** Index ranges of hidden (gated) sections for the coach teaching style. */
export function hiddenIndexes(blocks: Block[], gated: boolean, revealed: Set<number>): Set<number> {
  const hidden = new Set<number>();
  if (!gated) return hidden;
  let gate = -1;
  blocks.forEach((b, i) => {
    if (b.t === 'h') gate = GATE.test(stripInline(b.text).replace(/^[^\w]+/, '')) ? i : -1;
    if (gate >= 0 && !revealed.has(gate) && i > gate) hidden.add(i);
  });
  return hidden;
}

export function BoardAnswerView({ blocks, activeIdx, streaming, accent, gated, revealed, onReveal, onRunCode, setBlockRef }: ViewProps) {
  const hidden = useMemo(() => hiddenIndexes(blocks, gated, revealed), [blocks, gated, revealed]);
  let gateOpen = -1;
  return (
    <div className="space-y-4">
      {blocks.map((b, i) => {
        if (b.t === 'h') gateOpen = gated && GATE.test(stripInline(b.text).replace(/^[^\w]+/, '')) ? i : -1;
        if (hidden.has(i)) return null;
        const active = i === activeIdx;
        const wrap = (child: React.ReactNode) => (
          <motion.div key={i} ref={el => setBlockRef?.(i, el)}
            initial={{ opacity: 0, y: 14, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.45, ease: 'easeOut' }}
            className={`relative scroll-mt-24 rounded-xl transition-all duration-300 ${active ? 'bg-primary/[0.07] pl-3 -ml-3 shadow-[0_0_0_1px_hsl(var(--primary)/0.18),0_8px_30px_-12px_hsl(var(--primary)/0.35)] before:absolute before:left-0 before:top-1 before:bottom-1 before:w-[3px] before:rounded-full before:bg-primary' : ''}`}>{child}</motion.div>
        );
        const last = i === blocks.length - 1 && streaming;
        switch (b.t) {
          case 'h':
            if (gateOpen === i && !revealed.has(i)) {
              return wrap(
                <button onClick={() => onReveal(i)} className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-muted/40 px-4 py-3 text-left transition hover:border-primary/50 hover:bg-primary/5">
                  <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><Lock className="h-4 w-4 text-muted-foreground" />{stripInline(b.text)}</span>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-primary"><Eye className="h-3.5 w-3.5" />Tap to reveal</span>
                </button>
              );
            }
            return wrap(b.level === 2
              ? <div><h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl"><motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.4 }} className="mr-2 inline-block h-5 w-1 origin-bottom rounded-full align-[-3px]" style={{ background: accent }} /><Inline text={b.text} /></h2><motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8, delay: 0.15, ease: 'easeOut' }} className="mt-1.5 h-[3px] w-24 origin-left rounded-full" style={{ background: `linear-gradient(90deg, ${accent}, transparent)` }} /></div>
              : <h3 className="text-[15px] font-semibold tracking-tight" style={{ color: `color-mix(in srgb, ${accent} 62%, hsl(var(--foreground)))` }}><Inline text={b.text} /></h3>);
          case 'p':
            return wrap(<p className="text-[15px] leading-7 text-foreground/90"><Inline text={b.text} />{last && <span className="ml-0.5 inline-block h-4 w-[3px] animate-pulse bg-primary align-middle" />}</p>);
          case 'ul': case 'ol': {
            const List = b.t;
            return wrap(
              <List className={`space-y-1.5 pl-1 text-[15px] leading-7 text-foreground/90 ${b.t === 'ol' ? 'list-none' : 'list-none'}`}>
                {b.items.map((it, k) => (
                  <motion.li key={k} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: Math.min(k, 8) * 0.09 }} className="flex gap-3">
                    <span className="mt-[3px] grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: `color-mix(in srgb, ${accent} 82%, #000)` }}>{b.t === 'ol' ? k + 1 : '•'}</span>
                    <span><Inline text={it} /></span>
                  </motion.li>
                ))}
              </List>
            );
          }
          case 'quote':
            return wrap(<div className="rounded-2xl border border-primary/20 bg-primary/[0.06] px-4 py-3 text-[15px] leading-7 text-foreground/90"><Inline text={b.text} /></div>);
          case 'table':
            return wrap(
              <div className="overflow-x-auto rounded-2xl border border-border">
                <table className="w-full min-w-[420px] border-collapse text-left text-[13.5px]">
                  <thead><tr className="bg-muted/70">{b.head.map((c, k) => <th key={k} className="px-3 py-2 font-semibold text-foreground"><Inline text={c} /></th>)}</tr></thead>
                  <tbody>{b.rows.map((r, k) => <tr key={k} className="border-t border-border">{r.map((c, j) => <td key={j} className="px-3 py-2 text-foreground/85"><Inline text={c} /></td>)}</tr>)}</tbody>
                </table>
              </div>
            );
          case 'code':
            return wrap(<CodeBlock block={b} active={active} accent={accent} onRun={onRunCode} />);
          case 'hr':
            return <hr key={i} className="border-border" />;
        }
      })}
    </div>
  );
}
