// AURA evaluation harness. Usage: node eval/run-eval.mjs https://aura-career.vercel.app eval/tasks.json
// Runs every task against the live app, records latency and success, and writes eval/results.json + eval/results.csv
// plus eval/summary.json (median/P95 latency, success rate, quiz schema-valid rate, resume score correlation).
import fs from 'node:fs';
const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const tasks = JSON.parse(fs.readFileSync(process.argv[3] || 'eval/tasks.json', 'utf8'));
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
// Resume support: reuse successful results from a previous run
const prev = fs.existsSync('eval/results.json') ? JSON.parse(fs.readFileSync('eval/results.json', 'utf8')) : [];
const prevOk = (task, id, variant = '') => prev.find(r => r.task === task && r.id === id && (r.variant || '') === variant && r.ok);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const post = async (path, body) => {
  for (let a = 0; a < 4; a++) { const r = await post1(path, body); if (r.status !== 0 && r.status < 500) return r; console.log(`  retry ${a + 1} (${r.text.slice(0, 60)})`); await sleep(5000 * (a + 1)); if (a === 3) return r; }
};
const post1 = async (path, body) => {
  const t0 = Date.now();
  try {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const text = await Promise.race([r.text(), sleep(120000).then(() => { throw new Error('body timeout'); })]);
    return { ok: r.ok, ms: Date.now() - t0, status: r.status, text };
  } catch (e) { return { ok: false, ms: Date.now() - t0, status: 0, text: String(e) }; }
};
const results = [];
// 1) Conceptual questions (raters score correctness/relevance 1-5 afterwards from results.csv)
for (const q of tasks.concept || []) {
  for (const ctx of ['with_context', 'no_context']) {
    const body = { question: q.question, teacherId: q.teacherId || 'professor', courseTitle: ctx === 'with_context' ? q.course : 'this course', history: ctx === 'with_context' ? (q.history || []) : [] };
    const old = prevOk('concept', q.id, ctx); if (old) { results.push(old); continue; }
    const r = await post('/api/classroom/answer', body);
    console.log(`concept ${q.id} ${ctx} ${r.ok ? 'ok' : 'FAIL'} ${r.ms}ms`);
    results.push({ task: 'concept', id: q.id, variant: ctx, topic: q.topic, ok: r.ok && r.text.length > 40, ms: r.ms, output: r.text });
  }
}
// 2) Coding tasks (code with a known error; rater checks diagnosis and fix)
for (const c of tasks.coding || []) {
  { const old = prevOk('coding', c.id); if (old) { results.push(old); continue; } }
  const r = await post('/api/explain-code', { code: c.code, language: c.language || 'python', question: 'Find and fix the error in this code.' });
  results.push({ task: 'coding', id: c.id, ok: r.ok, ms: r.ms, output: r.text });
}
// 3) Quizzes (automatic schema check: 4 options, one valid correctIndex, no duplicate questions)
let quizValid = 0, quizTotal = 0;
for (const z of tasks.quiz || []) {
  const r = await post('/api/generate-quiz', { topic: z.topic, courseTitle: z.course || z.topic, count: z.count || 5 });
  let valid = 0, total = 0;
  try {
    const qs = JSON.parse(r.text).questions || [];
    const seen = new Set();
    for (const q of qs) { total++; const dup = seen.has(q.question); seen.add(q.question);
      if (!dup && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4 && q.explanation) valid++; }
  } catch { /* counts as invalid */ }
  quizValid += valid; quizTotal += total;
  results.push({ task: 'quiz', id: z.id, ok: r.ok && total > 0, ms: r.ms, output: `${valid}/${total} schema-valid` });
}
// 4) Resume vs job description (system score compared with the two raters' mean score 0-100)
const sys = [], hum = [];
for (const p of tasks.resume || []) {
  const r = await post('/api/resume-hub/score', { resume_text: p.resume, job_description: p.jd });
  let score = null; try { score = JSON.parse(r.text)?.data?.matchScore ?? null; } catch {}
  if (score != null && p.humanScore != null) { sys.push(score); hum.push(p.humanScore); }
  results.push({ task: 'resume', id: p.id, ok: r.ok && score != null, ms: r.ms, output: JSON.stringify(score) });
}
const corr = (a, b) => { const n = a.length; if (n < 3) return null; const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return num / Math.sqrt(da * db); };
const ms = results.map(r => r.ms);
const summary = {
  requests: results.length, success_rate_pct: +(100 * results.filter(r => r.ok).length / results.length).toFixed(1),
  median_ms: pct(ms, 50), p95_ms: pct(ms, 95),
  quiz_schema_valid_pct: quizTotal ? +(100 * quizValid / quizTotal).toFixed(1) : null,
  resume_score_pearson_r: corr(sys, hum),
  by_task: Object.fromEntries(['concept', 'coding', 'quiz', 'resume'].map(t => { const m = results.filter(r => r.task === t).map(r => r.ms); return [t, { n: m.length, median_ms: pct(m, 50), p95_ms: pct(m, 95) }]; })),
};
fs.writeFileSync('eval/results.json', JSON.stringify(results, null, 2));
fs.writeFileSync('eval/summary.json', JSON.stringify(summary, null, 2));
const esc = s => '"' + String(s).replace(/"/g, '""') + '"';
fs.writeFileSync('eval/results.csv', 'task,id,variant,topic,ok,ms,rater1_correctness,rater1_relevance,rater2_correctness,rater2_relevance,output\n' +
  results.map(r => [r.task, r.id, r.variant || '', r.topic || '', r.ok, r.ms, '', '', '', '', esc(r.output)].join(',')).join('\n'));
console.log(summary);
