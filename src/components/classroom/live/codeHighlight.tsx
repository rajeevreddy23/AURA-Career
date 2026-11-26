'use client';

import React from 'react';

export interface Token { text: string; cls: string }

const KW = new Set([
  'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'import', 'from', 'as', 'with',
  'try', 'except', 'finally', 'raise', 'lambda', 'yield', 'pass', 'break', 'continue', 'async', 'await', 'is', 'None', 'True', 'False',
  'const', 'let', 'var', 'function', 'new', 'this', 'typeof', 'null', 'undefined', 'true', 'false', 'export', 'default', 'extends',
  'public', 'private', 'static', 'void', 'int', 'string', 'bool', 'SELECT', 'FROM', 'WHERE', 'JOIN', 'GROUP', 'BY', 'ORDER',
]);
const BUILTIN = new Set(['print', 'len', 'range', 'list', 'dict', 'set', 'tuple', 'str', 'int', 'float', 'sum', 'map', 'filter', 'sorted', 'enumerate', 'zip', 'console', 'Math', 'JSON', 'Object', 'Array', 'Promise', 'self', 'super']);

const RE = /(#[^\n]*|\/\/[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|f?"(?:\\.|[^"\\\n])*"|f?'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(@\w+)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)|(\s+)|([^\sA-Za-z_0-9])/g;

export function tokenize(code: string): Token[] {
  const out: Token[] = [];
  let m: RegExpExecArray | null;
  RE.lastIndex = 0;
  while ((m = RE.exec(code))) {
    const [t, comment, str, num, deco, call, word, ws] = m;
    let cls = 'text-slate-200';
    if (comment) cls = 'text-slate-500 italic';
    else if (str) cls = 'text-emerald-300';
    else if (num) cls = 'text-amber-300';
    else if (deco) cls = 'text-pink-300';
    else if (call) cls = KW.has(call) ? 'text-violet-300 font-semibold' : BUILTIN.has(call) ? 'text-cyan-300' : 'text-sky-300';
    else if (word) cls = KW.has(word) ? 'text-violet-300 font-semibold' : BUILTIN.has(word) ? 'text-cyan-300' : 'text-slate-100';
    else if (ws) cls = '';
    else cls = 'text-slate-400';
    out.push({ text: t, cls });
  }
  return out;
}

/** Renders highlighted code, revealing only the first `chars` characters (for live typing). */
export function HighlightedCode({ code, chars, caret }: { code: string; chars?: number; caret?: boolean }) {
  const tokens = React.useMemo(() => tokenize(code), [code]);
  const limit = chars ?? code.length;
  let used = 0;
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < tokens.length && used < limit; i++) {
    const tk = tokens[i];
    const take = Math.min(tk.text.length, limit - used);
    nodes.push(<span key={i} className={tk.cls}>{tk.text.slice(0, take)}</span>);
    used += take;
  }
  return (
    <code className="whitespace-pre">
      {nodes}
      {caret && <span className="inline-block w-[7px] h-[1.1em] -mb-[3px] bg-cyan-300/90 animate-pulse ml-px" />}
    </code>
  );
}
