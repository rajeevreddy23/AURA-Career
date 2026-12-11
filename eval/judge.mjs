// Step 2: baseline + automatic LLM-judge scoring. Run after run-eval.mjs.
// Reads OPENROUTER_API_KEY from .env.local (never printed). Writes eval/summary_full.json.
import fs from 'node:fs';
const env = fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : '';
const KEY = process.env.OPENROUTER_API_KEY || (env.match(/^OPENROUTER_API_KEY\s*=\s*"?([^"\r\n]+)/m) || [])[1];
if (!KEY) { console.error('OPENROUTER_API_KEY not found in .env.local'); process.exit(1); }
const MODEL = process.env.JUDGE_MODEL || 'google/gemini-2.5-flash';
const tasks = JSON.parse(fs.readFileSync('eval/tasks.json', 'utf8'));
const results = JSON.parse(fs.readFileSync('eval/results.json', 'utf8'));
const chat = async (system, user, json = false) => {
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
        headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: MODEL, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
        signal: AbortSignal.timeout(60000) });
      const d = await r.json(); const t = d?.choices?.[0]?.message?.content; if (!t && d?.error && !globalThis.__judgeErr) { globalThis.__judgeErr = 1; console.error('\nJudge API error:', JSON.stringify(d.error).slice(0, 300)); } if (t) return t;
    } catch {}
  }
  return '';
};
const parse = t => { try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { return null; } };
const RUBRIC = 'You grade answers to programming-student questions. Correctness 1-5: 5 fully correct, 3 partly correct or with a notable error, 1 wrong. Relevance 1-5: 5 directly answers the question at the right level for a student of the stated topic, 1 off-topic. Return JSON {"correctness":n,"relevance":n}.';
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const boot = d => { if (!d.length) return [null, null]; const m = []; for (let i = 0; i < 2000; i++) { let s = 0; for (let j = 0; j < d.length; j++) s += d[Math.floor(Math.random() * d.length)]; m.push(s / d.length); } m.sort((a, b) => a - b); return [m[49], m[1949]]; };
const out = { judge_model: MODEL, run_date: new Date().toISOString().slice(0, 10), concept: {}, coding: {}, resume: {} };
// Concept: AURA with ctx, AURA without ctx, plain baseline chatbot
const sc = { with_context: [], no_context: [], baseline: [] }; const perTopic = {};
for (const q of tasks.concept) {
  const base = await chat('You are a helpful assistant.', q.question);
  const answers = { with_context: results.find(r => r.task === 'concept' && r.id === q.id && r.variant === 'with_context')?.output || '', no_context: results.find(r => r.task === 'concept' && r.id === q.id && r.variant === 'no_context')?.output || '', baseline: base };
  for (const [k, a] of Object.entries(answers)) {
    const g = a ? parse(await chat(RUBRIC, `Topic: ${q.topic}\nQuestion: ${q.question}\nAnswer:\n${a.slice(0, 6000)}`, true)) : null;
    sc[k].push({ id: q.id, topic: q.topic, c: g?.correctness ?? null, r: g?.relevance ?? null });
  }
  process.stdout.write('.');
}
const nn = a => a.filter(v => v != null);
const f2 = v => v == null ? null : +v.toFixed(2);
out.judge_failures = {};
for (const k of Object.keys(sc)) {
  out.judge_failures[k] = sc[k].filter(x => x.c == null || x.r == null).length;
  out.concept[k] = { n_graded: nn(sc[k].map(x => x.c)).length, correctness: f2(mean(nn(sc[k].map(x => x.c)))), relevance: f2(mean(nn(sc[k].map(x => x.r)))) };
}
for (const [a, b] of [['with_context', 'no_context'], ['with_context', 'baseline']]) {
  const pairs = sc[a].map((x, i) => [x, sc[b][i]]).filter(([p, q]) => p.c != null && q.c != null && p.r != null && q.r != null);
  const dc = pairs.map(([p, q]) => p.c - q.c), dr = pairs.map(([p, q]) => p.r - q.r);
  out.concept[`${a}_minus_${b}`] = { n_pairs: pairs.length, correctness: f2(mean(dc)), correctness_ci95: boot(dc).map(f2), relevance: f2(mean(dr)), relevance_ci95: boot(dr).map(f2) };
}
for (const [i, x] of sc.with_context.entries()) { const q = sc.no_context[i]; if (x.r != null && q.r != null) (perTopic[x.topic] ||= []).push(x.r - q.r); }
out.concept.relevance_gain_by_topic = Object.fromEntries(Object.entries(perTopic).map(([t, d]) => [t, f2(mean(d))]));
// Coding: did the answer identify the planted fault, and is the fix correct?
const cod = { exception: [], wrong_output: [] };
for (const k of tasks.coding) {
  const a = results.find(r => r.task === 'coding' && r.id === k.id)?.output || '';
  const g = a ? parse(await chat('You check whether a code review found a known bug. Return JSON {"identified":true|false,"fix_correct":true|false}. fix_correct means the corrected code would produce the expected behaviour.', `Code:\n${k.code}\nKnown fault: ${k.fault}\nReview:\n${a.slice(0, 6000)}`, true)) : null;
  if (g) cod[k.fault_type].push({ id: !!g.identified, fx: !!g.fix_correct }); else (out.coding.judge_failures ||= 0), out.coding.judge_failures++;
}
const pc = (a, f) => +(100 * a.filter(f).length / (a.length || 1)).toFixed(1);
for (const t of Object.keys(cod)) out.coding[t] = { identified_pct: pc(cod[t], x => x.id), fix_correct_pct: pc(cod[t], x => x.fx) };
const all = [...cod.exception, ...cod.wrong_output]; out.coding.all = { identified_pct: pc(all, x => x.id), fix_correct_pct: pc(all, x => x.fx) };
// Resume: judge relevance score vs system keyword score
const sys = [], jud = [];
for (const p of tasks.resume) {
  const s = JSON.parse(results.find(r => r.task === 'resume' && r.id === p.id)?.output || 'null');
  const g = parse(await chat('Rate how well this resume fits the job description from 0 to 100 based on required skills present and evidence of use. Return JSON {"score":n}.', `Job:\n${p.jd}\n\nResume:\n${p.resume}`, true));
  if (s != null && g?.score != null) { sys.push(s); jud.push(g.score); }
}
const corr = (a, b) => { const n = a.length; if (n < 3) return null; const ma = mean(a), mb = mean(b); let u = 0, x = 0, y = 0; for (let i = 0; i < n; i++) { u += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; } return +(u / Math.sqrt(x * y)).toFixed(2); };
out.resume = { pairs: sys.length, judge_failures: tasks.resume.length - sys.length, pearson_r_system_vs_judge: corr(sys, jud), mean_system_score: sys.length ? +mean(sys).toFixed(1) : null, mean_judge_score: jud.length ? +mean(jud).toFixed(1) : null };
out.system = JSON.parse(fs.readFileSync('eval/summary.json', 'utf8'));
fs.writeFileSync('eval/summary_full.json', JSON.stringify(out, null, 2));
fs.writeFileSync('eval/judge_scores.json', JSON.stringify({ concept: sc, coding: cod }, null, 2));
console.log('\nDone. Wrote eval/summary_full.json');
