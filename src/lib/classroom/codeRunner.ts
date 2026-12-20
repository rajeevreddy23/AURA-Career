'use client';

/** Runs lesson code in the browser: Python via Pyodide (WebAssembly), JavaScript in a sandboxed Worker. */

export type RunLanguage = 'python' | 'javascript' | 'other';
export interface RunResult { ok: boolean; output: string; ms: number; language: RunLanguage; simulated?: boolean }

const PYODIDE_VERSION = '0.26.2';
let pyodidePromise: Promise<any> | null = null;

export function detectLanguage(code: string, hint?: string): RunLanguage {
  const h = (hint || '').toLowerCase().trim();
  if (/^(python|py|python3)$/.test(h)) return 'python';
  if (/^(javascript|js|node|jsx|mjs)$/.test(h)) return 'javascript';
  // A block labelled with any other language (go, bash, java, ts, sql…) must not be guessed into Python or JS
  if (h && h !== 'text' && h !== 'plaintext' && h !== 'code') return 'other';
  if (/^\s*(def |class |import |from |print\(|#)/m.test(code) && !/;\s*$/m.test(code)) return 'python';
  if (/console\.log|const |let |=>|function\s*\w*\(/.test(code)) return 'javascript';
  return 'other';
}

function loadPyodide(): Promise<any> {
  if (pyodidePromise) return pyodidePromise;
  pyodidePromise = new Promise((resolve, reject) => {
    const w = window as any;
    const boot = async () => {
      try { resolve(await w.loadPyodide({ indexURL: `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/` })); }
      catch (e) { pyodidePromise = null; reject(e); }
    };
    if (w.loadPyodide) { void boot(); return; }
    const s = document.createElement('script');
    s.src = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.js`;
    s.async = true;
    s.onload = () => void boot();
    s.onerror = () => { pyodidePromise = null; reject(new Error('Could not load the Python runtime')); };
    document.head.appendChild(s);
  });
  return pyodidePromise;
}

/** Start downloading Python early (call when a lesson with Python code opens). */
export function warmPython() {
  if (typeof window === 'undefined') return;
  if (typeof Worker !== 'undefined') startPyWorker().catch(() => {});
  else loadPyodide().catch(() => {});
}

/* ── Python in a Web Worker: a "while True" loop can be stopped without freezing the page ── */
let pyWorker: Worker | null = null;
let pyReady: Promise<void> | null = null;
let pyJob = 0;
const PY_WORKER_SRC = `
  importScripts('https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.js');
  let out = [];
  const ready = loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/' }).then(py => {
    py.setStdout({ batched: s => out.push(s) });
    py.setStderr({ batched: s => out.push(s) });
    py.setStdin({ stdin: () => { throw new Error('input() is not available here. Set the value in your code instead, e.g. name = "Asha".'); } });
    return py;
  });
  ready.then(() => postMessage({ type: 'ready' }), e => postMessage({ type: 'boot-error', error: String(e && e.message || e) }));
  self.onmessage = async (e) => {
    const { id, code } = e.data;
    const py = await ready;
    out = [];
    let error = '';
    try {
      await py.loadPackagesFromImports(code).catch(() => {});
      await py.runPythonAsync(code);
    } catch (err) {
      // keep the useful end of the traceback: the line and the error message
      // keep the user's part of the traceback: from the last File "<exec>" line to the error message
      const lines = String(err && err.message || err).split('\\n').filter(Boolean);
      const at = lines.map(l => l.indexOf('File "<exec>"') >= 0).lastIndexOf(true);
      error = (at >= 0 ? lines.slice(at) : lines.slice(-3)).join('\\n');
    }
    postMessage({ type: 'done', id, output: out.join('\\n'), error });
  };`;

function startPyWorker(): Promise<void> {
  if (pyReady) return pyReady;
  pyReady = new Promise<void>((resolve, reject) => {
    try {
      const url = URL.createObjectURL(new Blob([PY_WORKER_SRC], { type: 'text/javascript' }));
      const w = new Worker(url);
      pyWorker = w;
      const bootTimer = setTimeout(() => { reject(new Error('The Python runtime took too long to load')); }, 90000);
      w.addEventListener('message', function onBoot(e: MessageEvent) {
        if (e.data?.type === 'ready') { clearTimeout(bootTimer); w.removeEventListener('message', onBoot); resolve(); }
        else if (e.data?.type === 'boot-error') { clearTimeout(bootTimer); w.removeEventListener('message', onBoot); reject(new Error(e.data.error || 'Could not load the Python runtime')); }
      });
      w.addEventListener('error', () => { clearTimeout(bootTimer); reject(new Error('Could not start the Python runtime')); });
    } catch (e) { reject(e); }
  }).catch(e => { pyWorker?.terminate(); pyWorker = null; pyReady = null; throw e; });
  return pyReady;
}

/** Runs Python off the main thread. Rejects only when the runtime itself can't load. */
export async function runPythonCode(code: string, timeoutMs = 10000): Promise<{ output: string; error: string; timedOut?: boolean }> {
  if (typeof Worker === 'undefined') {
    const text = await runPython(code);
    return { output: text, error: '' };
  }
  await startPyWorker();
  const w = pyWorker!;
  const id = ++pyJob;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      // the code is stuck (e.g. an endless loop): stop that worker; a fresh one starts next time
      w.removeEventListener('message', onDone); w.terminate();
      if (pyWorker === w) { pyWorker = null; pyReady = null; }
      resolve({ output: '', error: `Stopped after ${Math.round(timeoutMs / 1000)}s. Check for an endless loop.`, timedOut: true });
    }, timeoutMs);
    function onDone(e: MessageEvent) {
      if (e.data?.type !== 'done' || e.data.id !== id) return;
      clearTimeout(timer); w.removeEventListener('message', onDone);
      resolve({ output: String(e.data.output || ''), error: String(e.data.error || '') });
    }
    w.addEventListener('message', onDone);
    w.postMessage({ id, code });
  });
}

async function runPython(code: string): Promise<string> {
  const py = await loadPyodide();
  py.runPython('import sys, io\nsys.stdout = io.StringIO()\nsys.stderr = io.StringIO()');
  let err = '';
  try {
    await py.loadPackagesFromImports(code).catch(() => {});
    await Promise.race([
      py.runPythonAsync(code),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Timed out after 10s')), 10000)),
    ]);
  } catch (e: any) {
    err = String(e?.message || e).split('\n').filter(Boolean).slice(-3).join('\n');
  }
  const out = py.runPython('sys.stdout.getvalue()') as string;
  const stderr = py.runPython('sys.stderr.getvalue()') as string;
  return [out, stderr, err].filter(Boolean).join('\n').trimEnd();
}

export function runJavaScript(code: string, timeoutMs = 5000): Promise<string> {
  return new Promise(resolve => {
    const src = `
      const out = [];
      const fmt = v => typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
      console.log = (...a) => out.push(a.map(fmt).join(' '));
      console.error = console.warn = console.info = console.log;
      self.onmessage = async (e) => {
        try { const fn = new (Object.getPrototypeOf(async function(){}).constructor)(e.data); await fn(); }
        catch (err) { out.push('Error: ' + (err && err.message || err)); }
        postMessage(out.join('\\n'));
      };`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); resolve(`Error: stopped after ${Math.round(timeoutMs / 1000)}s. Check for an endless loop.`); }, timeoutMs);
    worker.onmessage = e => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); resolve(String(e.data)); };
    worker.onerror = e => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); resolve(`Error: ${e.message}`); };
    worker.postMessage(code);
  });
}

export async function runCode(code: string, opts: { hint?: string; expectedOutput?: string } = {}): Promise<RunResult> {
  const language = detectLanguage(code, opts.hint);
  const start = performance.now();
  try {
    if (language === 'python') {
      const r = await runPythonCode(code);
      const output = [r.output, r.error].filter(Boolean).join('\n').trimEnd();
      return { ok: !r.error, output: output || '(no output)', ms: performance.now() - start, language };
    }
    if (language === 'javascript') {
      const output = await runJavaScript(code);
      return { ok: !/^Error:/m.test(output), output: output || '(no output)', ms: performance.now() - start, language };
    }
  } catch (e: any) {
    if (opts.expectedOutput) {
      return { ok: true, output: opts.expectedOutput, ms: performance.now() - start, language, simulated: true };
    }
    return { ok: false, output: `Runtime unavailable: ${e?.message || e}`, ms: performance.now() - start, language };
  }
  return {
    ok: true,
    output: opts.expectedOutput || 'This language runs in the Coding Lab. Expected output is shown in the lesson.',
    ms: performance.now() - start, language, simulated: true,
  };
}
