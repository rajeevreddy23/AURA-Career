import { NextRequest } from 'next/server';
import { streamLLMText } from '@/lib/ai/llmStream';
import { buildClassroomSystem, TEACHING_FORMATS } from '@/lib/ai/teacherStyles';
import { getTeacher } from '@/lib/ai/teachers';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

interface Body {
  question?: string;
  teacherId?: string;
  courseTitle?: string;
  lessonContext?: string;
  history?: Array<{ role: 'student' | 'teacher'; text: string }>;
  /** App language code from Settings, e.g. 'hi' or 'te' */
  language?: string;
}

const LANGUAGE_NAMES: Record<string, string> = { es: 'Spanish', fr: 'French', de: 'German', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada', zh: 'Simplified Chinese', ja: 'Japanese', ar: 'Arabic', pt: 'Portuguese', ru: 'Russian', it: 'Italian', ko: 'Korean' };

export async function POST(req: NextRequest) {
  let body: Body;
  try { body = await req.json(); } catch { return new Response('Bad request', { status: 400 }); }
  const question = (body.question || '').trim().slice(0, 1500);
  if (!question) return new Response('Question is required', { status: 400 });

  const teacher = getTeacher(body.teacherId || 'professor');
  const format = TEACHING_FORMATS[teacher.id];
  const course = (body.courseTitle || 'this course').slice(0, 120);
  const langName = LANGUAGE_NAMES[String(body.language || '').toLowerCase()];
  const system = buildClassroomSystem(teacher.id, teacher.name, course)
    + (langName ? `\n\nLANGUAGE: Write the whole answer in ${langName}, keeping the same Markdown structure. Keep code, code comments, and technical terms such as function names in English.` : '');
  const history = (body.history || []).slice(-4).map(h => `${h.role === 'student' ? 'Student' : teacher.name}: ${String(h.text).replace(/```[\s\S]*?```/g, '[code]').slice(0, 400)}`).join('\n');
  const user = [
    body.lessonContext ? `Current lesson on the board (use it only if relevant):\n${body.lessonContext.slice(0, 1500)}\n` : '',
    history ? `Recent conversation:\n${history}\n` : '',
    `Student's question: ${question}`,
  ].filter(Boolean).join('\n');

  const encoder = new TextEncoder();
  // aborted on timeout, when the student presses Stop, or when the tab closes, so the model stops generating
  const ac = new AbortController();
  req.signal?.addEventListener('abort', () => ac.abort());
  const stream = new ReadableStream<Uint8Array>({
    cancel() { ac.abort(); },
    async start(controller) {
      const kill = setTimeout(() => ac.abort(), 55000);
      let any = false;
      try {
        const variety = ['Pick a fresh example, not the most common one.', 'Vary the wording and analogy from a typical textbook answer.', 'Start from a different angle than usual.', 'Use a concrete everyday example this time.'][Math.floor(Math.random() * 4)];
        for await (const chunk of streamLLMText(system, `${user}\n\n(${variety})`, { temperature: 0.9, maxTokens: format.maxTokens }, ac.signal)) {
          any = true;
          controller.enqueue(encoder.encode(chunk));
        }
      } catch { /* handled below */ }
      clearTimeout(kill);
      try {
        // never pass off a prewritten text as an answer: fail, and the classroom says the AI is unreachable
        if (!any && !req.signal?.aborted) controller.error(new Error('ai_unavailable'));
        else controller.close();
      } catch { /* the reader already went away */ }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Teacher': teacher.id } });
}
