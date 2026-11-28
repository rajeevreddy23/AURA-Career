import { MOCK_COURSES } from '@/lib/constants';
import { CAREER_ROADMAPS } from '@/lib/constants/roadmaps';
import { COURSE_SYLLABI } from '@/lib/constants/syllabi';
import { getActivityLedger } from '@/lib/utils/userData';

export type SearchKind = 'course' | 'lesson' | 'code' | 'roadmap' | 'activity';

export interface SearchResult {
  id: string;
  kind: SearchKind;
  title: string;
  snippet: string;
  meta: string;
  href: string;
  score: number;
}

interface Doc extends Omit<SearchResult, 'score'> { fields: { text: string; weight: number }[] }

let staticIndex: Doc[] | null = null;

/** Courses, lessons, code examples and roadmaps (built once). */
function buildStaticIndex(): Doc[] {
  const docs: Doc[] = [];
  for (const c of MOCK_COURSES) {
    docs.push({
      id: `course-${c.id}`, kind: 'course', title: c.title, snippet: c.description,
      meta: `Course • ${c.level} • ${c.totalLessons} lessons`, href: `/courses/${c.id}`,
      fields: [{ text: c.title, weight: 6 }, { text: c.tags.join(' '), weight: 4 }, { text: `${c.description} ${c.category}`, weight: 2 }],
    });
  }
  for (const syl of Object.values(COURSE_SYLLABI)) {
    for (const mod of syl.modules || []) {
      for (const sl of mod.slides || []) {
        const lessonHref = `/classroom?courseId=${encodeURIComponent(syl.courseId)}&topic=${encodeURIComponent(sl.title)}`;
        docs.push({
          id: `lesson-${sl.slideId}`, kind: 'lesson', title: sl.title,
          snippet: sl.explanation || sl.speech || mod.chapterSummary || '',
          meta: `Lesson • ${syl.courseTitle} • ${mod.moduleTitle.replace(/^\d+\.\s*/, '')}`, href: lessonHref,
          fields: [{ text: sl.title, weight: 6 }, { text: `${sl.conceptTag || ''} ${(sl.keyPoints || []).join(' ')}`, weight: 3 }, { text: `${sl.speech || ''} ${sl.explanation || ''} ${mod.moduleTitle}`, weight: 1 }],
        });
        if (sl.code && sl.code.trim()) {
          docs.push({
            id: `code-${sl.slideId}`, kind: 'code', title: sl.exampleTitle ? `${sl.exampleTitle} — ${sl.title}` : sl.title,
            snippet: sl.code.split('\n').slice(0, 3).join('\n'),
            meta: `Code example • ${syl.courseTitle}`,
            href: `/coding-lab?snippet=${encodeURIComponent(sl.code)}&lang=${guessLang(sl.code, syl.courseTitle)}`,
            fields: [{ text: `${sl.title} ${sl.exampleTitle || ''}`, weight: 4 }, { text: sl.code, weight: 2 }],
          });
        }
      }
    }
  }
  for (const r of CAREER_ROADMAPS) {
    docs.push({
      id: `roadmap-${r.id}`, kind: 'roadmap', title: `${r.title} Roadmap`, snippet: r.description,
      meta: `Career roadmap • ${r.duration} • ${r.difficulty}`, href: `/roadmap?path=${r.id}`,
      fields: [{ text: r.title, weight: 6 }, { text: r.nodes.map(n => `${n.title} ${n.concepts.join(' ')}`).join(' '), weight: 3 }, { text: `${r.description} ${r.category}`, weight: 2 }],
    });
  }
  return docs;
}

function guessLang(code: string, course: string): string {
  const c = course.toLowerCase();
  if (/select |insert into|create table/i.test(code)) return 'sql';
  if (c.includes('web') || /const |let |=>|console\.log/.test(code)) return 'javascript';
  return 'python';
}

/** The student's own questions and lessons from this browser. */
function activityDocs(uid?: string | null): Doc[] {
  if (typeof window === 'undefined') return [];
  return getActivityLedger(uid).log
    .filter(e => e.type === 'question' || e.type === 'study' || e.type === 'lesson' || e.type === 'quiz')
    .map(e => {
      // "Asked Pravalika: what is a list" -> "what is a list"
      const topic = e.title.replace(/^Asked [^:]+:\s*/i, '').replace(/^(Quiz|Studied):\s*/i, '');
      const label = e.type === 'quiz' ? 'Your quiz' : e.type === 'lesson' ? 'Your lesson' : 'Your question';
      return {
        id: `act-${e.id}`, kind: 'activity' as const, title: e.title, snippet: e.detail || '',
        meta: `${label} • ${new Date(e.at).toLocaleDateString()}`,
        href: `/classroom?topic=${encodeURIComponent(topic)}`,
        fields: [{ text: e.title, weight: 5 }, { text: e.detail || '', weight: 2 }],
      };
    });
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9+#.\s]/g, ' ');

export function search(query: string, opts: { kind?: SearchKind | 'all'; uid?: string | null; limit?: number } = {}): SearchResult[] {
  const terms = norm(query).split(/\s+/).filter(t => t.length > 0);
  if (!terms.length) return [];
  if (!staticIndex) staticIndex = buildStaticIndex();
  const docs = [...staticIndex, ...activityDocs(opts.uid)];
  const phrase = norm(query).trim();
  const out: SearchResult[] = [];
  for (const d of docs) {
    if (opts.kind && opts.kind !== 'all' && d.kind !== opts.kind) continue;
    let score = 0; let matchedAll = true;
    for (const t of terms) {
      let best = 0;
      for (const f of d.fields) {
        const text = norm(f.text);
        if (new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text)) best = Math.max(best, f.weight);
        else if (text.includes(t)) best = Math.max(best, f.weight * 0.5);
      }
      if (!best) { matchedAll = false; break; }
      score += best;
    }
    if (!matchedAll) continue;
    if (phrase.length > 3 && norm(d.title).includes(phrase)) score += 8;
    out.push({ id: d.id, kind: d.kind, title: d.title, snippet: d.snippet, meta: d.meta, href: d.href, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 60);
}

export function countByKind(results: SearchResult[]): Record<SearchKind | 'all', number> {
  const c = { all: results.length, course: 0, lesson: 0, code: 0, roadmap: 0, activity: 0 };
  for (const r of results) c[r.kind]++;
  return c;
}
