import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';

export const metadata: Metadata = { title: 'API Reference — AuraCareer' };

interface Endpoint { method: 'GET' | 'POST'; path: string; summary: string; body?: string; returns: string }

const groups: { title: string; endpoints: Endpoint[] }[] = [
  { title: 'Status', endpoints: [
    { method: 'GET', path: '/api/health', summary: 'Which AI providers are configured and whether each answers a live test prompt. Add ?deep=1 to also run one classroom answer end to end.', returns: '{ ok, providers: [{ name, configured, ok, model, ms, error? }], classroom? }' },
  ] },
  { title: 'Classroom & tutoring', endpoints: [
    { method: 'POST', path: '/api/classroom/answer', summary: 'Streams a teacher’s answer as plain text (Markdown).', body: '{ question, teacherId?: "professor"|"friend"|"simplifier"|"coach"|"expert", courseTitle?, lessonContext?, history?: [{ role, text }] }', returns: 'text/plain stream' },
    { method: 'POST', path: '/api/ask-professor', summary: 'Multi-stage tutoring answer with explanation, code and diagram.', body: '{ question, topic?, courseTitle?, teacherId?, difficulty?, history? }', returns: '{ success, answer, speech, ... }' },
    { method: 'POST', path: '/api/doubt', summary: 'Diagnoses a misconception and compares a wrong and a correct approach.', body: '{ doubt, topic?, level?, codeSnippet? }', returns: '{ success, data: { title, breakdown[], codeComparison, summary, proTip } }' },
    { method: 'POST', path: '/api/generate-lesson', summary: 'Generates lesson slides for a course or topic.', body: '{ courseId?, topic?, level?, persona?, depth? }', returns: '{ success, data: { courseTitle, modules[] } }' },
    { method: 'POST', path: '/api/generate-quiz', summary: 'Generates 3–20 multiple-choice questions.', body: '{ topic?, courseTitle?, count?, lessonContext?, chatHistory? }', returns: '{ success, quizTitle, questions[] }' },
    { method: 'POST', path: '/api/coding-challenge', summary: 'Creates a coding challenge with starter code.', body: '{ topic?, level? }', returns: '{ success, data: challenge }' },
    { method: 'POST', path: '/api/teacher-voice', summary: 'Text to speech in the selected teacher’s voice (needs a Google TTS key).', body: '{ text (1–4500 chars), teacherId?, speed? }', returns: 'audio/mpeg or { error }' },
  ] },
  { title: 'Coding & help', endpoints: [
    { method: 'POST', path: '/api/explain-code', summary: 'Explains code line by line, or answers a question about it.', body: '{ code, language?, question? }', returns: '{ success, explanation }' },
    { method: 'POST', path: '/api/help-chat', summary: 'Help Center assistant that answers questions about using AuraCareer.', body: '{ message, history?: [{ role: "user"|"assistant", content }] }', returns: '{ success, reply }' },
  ] },
  { title: 'Resume Hub', endpoints: [
    { method: 'POST', path: '/api/resume/analyze', summary: 'ATS score and analysis of resume text.', body: '{ resumeText, targetRole?, targetJobDescription? }', returns: '{ success, analysis }' },
    { method: 'POST', path: '/api/resume/chat', summary: 'Career-coach chat about your resume.', body: '{ message, resumeText?, history? }', returns: '{ success, response }' },
    { method: 'POST', path: '/api/resume-hub/analyze', summary: 'Resume analysis from extracted resume text.', body: '{ text }', returns: '{ success, data: { analysis, rawText } }' },
    { method: 'POST', path: '/api/resume-hub/score', summary: 'Scores a resume.', body: '{ resume_text, job_description? }', returns: '{ success, data }' },
    { method: 'POST', path: '/api/resume-hub/improve', summary: 'Rewrites a resume section.', body: '{ section, content, mode?, background? }', returns: '{ success, data: { improved } }' },
    { method: 'POST', path: '/api/resume-hub/cover-letter', summary: 'Writes a cover letter.', body: '{ resumeText, jobTitle, company?, location?, jobDescription?, tone? }', returns: '{ success, coverLetter }' },
    { method: 'POST', path: '/api/resume-hub/jobs', summary: 'Live job search (Adzuna when configured).', body: '{ roles[], skills[], location? }', returns: '{ success, data: { jobs[] } }' },
  ] },
];

export default function ApiReferencePage() {
  return (
    <InfoPage title="API Reference" intro="HTTP endpoints served by this deployment. All request and response bodies are JSON unless noted.">
      {groups.map(g => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          <div className="space-y-3">
            {g.endpoints.map(e => (
              <div key={e.path} className="rounded-xl border border-border p-4">
                <p className="font-mono text-sm mb-1.5">
                  <span className={e.method === 'GET' ? 'text-green-600 font-bold' : 'text-blue-600 font-bold'}>{e.method}</span>{' '}
                  <span className="text-foreground">{e.path}</span>
                </p>
                <p className="!mb-2">{e.summary}</p>
                {e.body && <p className="!mb-1 text-xs"><span className="font-semibold text-foreground">Body:</span> <code>{e.body}</code></p>}
                <p className="!mb-0 text-xs"><span className="font-semibold text-foreground">Returns:</span> <code>{e.returns}</code></p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </InfoPage>
  );
}
