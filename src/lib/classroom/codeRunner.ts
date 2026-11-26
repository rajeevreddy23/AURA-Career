'use client';

/** Runs lesson code in the browser: Python via Pyodide (WebAssembly), JavaScript in a sandboxed Worker. */

export type RunLanguage = 'python' | 'javascript' | 'other';
export interface RunResult { ok: boolean; output: string; ms: number; language: RunLanguage; simulated?: boolean }

const PYODIDE_VERSION = '0.26.2';
let pyodidePromise: Promise<any> | null = null;

export function detectLanguage(code: string, hint?: string): RunLanguage {
  const h = (hint || '').toLowerCase();
  if (/python|py\b/.test(h)) return 'python';
  if (/javascript|js|typescript|node|react/.test(h)) return 'javascript';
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
export function warmPython() { if (typeof window !== 'undefined') loadPyodide().catch(() => {}); }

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

function runJavaScript(code: string): Promise<string> {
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
    const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); resolve('Error: timed out after 5s'); }, 5000);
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
      const output = await runPython(code);
      return { ok: !/Error|Traceback/.test(output), output: output || '(no output)', ms: performance.now() - start, language };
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
