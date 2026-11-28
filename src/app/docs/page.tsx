import Link from 'next/link';
import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';

export const metadata: Metadata = { title: 'Documentation — AuraCareer' };

const sections = [
  { id: 'classroom', title: 'Live Classroom', href: '/classroom', steps: [
    'Pick a teacher on the Select Teacher page, or open a course and choose a level.',
    'Type a question, or press the microphone and speak it (Chrome or Edge).',
    'The answer streams onto the board and the teacher reads it aloud. Use the speaker button to mute.',
    'Switch teacher at any time to hear the same topic in a different style.',
    'Run code blocks on the board, take a quiz on what you asked, and download your class notes as Markdown.',
  ] },
  { id: 'courses', title: 'Courses & progress', href: '/courses', steps: [
    'Open Explore Courses, filter by category or level, and switch between grid and list view.',
    'Open a course to see its modules, then press Start Learning to choose a level.',
    'Coming back to a course at the same level continues where you stopped.',
    'When every lesson is finished (100%), the certificate appears on the Certificates page.',
  ] },
  { id: 'coding-lab', title: 'Coding Lab', href: '/coding-lab', steps: [
    'Choose a language from the dropdown and press Run.',
    'Python and SQL run in your browser. Java, C++, Go and Rust are compiled by Compiler Explorer. HTML and CSS show a live preview.',
    'AI Explain gives a line-by-line explanation of your code.',
    'Open Challenges to load a practice problem with starter code.',
    'Use the toolbar to copy, reset or download your code.',
  ] },
  { id: 'resume-hub', title: 'Resume Hub', href: '/resume-hub', steps: [
    'Upload a PDF or DOCX resume, or paste the text, and choose a target role for an ATS score and feedback.',
    'Generate a cover letter for a specific job and company.',
    'Search live jobs that match your skills and location.',
    'Get a skill improvement plan for the role you want.',
  ] },
  { id: 'search', title: 'Search', href: '/search', steps: [
    'Press Ctrl+K (Cmd+K on Mac) on any page, or open the Search page.',
    'Results cover courses, lessons, code examples, roadmaps and questions you asked.',
    'Use the filter chips to narrow results. Code results open in the Coding Lab.',
  ] },
  { id: 'account', title: 'Account & data', href: '/settings', steps: [
    'Sign up with email or Google / GitHub. Use "Forgot password?" on the login page to reset your password.',
    'Progress, certificates and settings are saved in your browser for your account. They do not sync across devices yet.',
    'Change theme, language, voice and notification settings on the Settings page.',
  ] },
];

export default function DocsPage() {
  return (
    <InfoPage title="Documentation" intro="How to use each part of AuraCareer.">
      <nav aria-label="On this page" className="rounded-2xl border border-border p-4">
        <p className="text-sm font-medium mb-2">On this page</p>
        <ul className="!list-none !pl-0 grid sm:grid-cols-2 gap-1">
          {sections.map(s => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}
          <li><Link href="/api-reference">API reference</Link></li>
        </ul>
      </nav>
      {sections.map(s => (
        <section key={s.id} id={s.id} className="scroll-mt-24">
          <h2>{s.title}</h2>
          <ol className="list-decimal pl-6 space-y-1.5 text-muted-foreground">{s.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
          <p className="mt-3"><Link href={s.href}>Open {s.title} →</Link></p>
        </section>
      ))}
    </InfoPage>
  );
}
