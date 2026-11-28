import Link from 'next/link';
import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';
import { TEACHERS } from '@/lib/ai/teachers';

export const metadata: Metadata = { title: 'About — AuraCareer' };

export default function AboutPage() {
  return (
    <InfoPage title="About AuraCareer" intro="A personal AI university and career platform: learn with AI teachers, practise in a real code editor, and get your resume job-ready.">
      <section>
        <h2>What it does</h2>
        <ul>
          <li><Link href="/classroom">Live Classroom</Link> — ask any question and an AI teacher explains it on a board, out loud, in their own teaching style.</li>
          <li><Link href="/courses">12 structured courses</Link> from Python to Physics, at beginner, intermediate and advanced levels.</li>
          <li><Link href="/coding-lab">Coding Lab</Link> that really runs Python, JavaScript, SQL, Java, C++, Go and Rust.</li>
          <li><Link href="/resume-hub">Resume Hub</Link> for ATS scoring, cover letters, live job search and a skill plan.</li>
          <li><Link href="/roadmap">Career roadmaps</Link>, <Link href="/certificates">certificates</Link> on course completion, and a <Link href="/dashboard">dashboard</Link> of your progress.</li>
        </ul>
      </section>
      <section>
        <h2>The teachers</h2>
        <ul>
          {TEACHERS.map(t => <li key={t.id}><strong className="text-foreground">{t.name}</strong> ({t.role}) — {t.approach}</li>)}
        </ul>
      </section>
      <section>
        <h2>How it is built</h2>
        <p>AuraCareer is a Next.js app deployed on Vercel. Answers come from large language models through OpenRouter, with Google Gemini and Groq as fallbacks. Sign-in uses Firebase Authentication. A FastAPI service handles some agent features.</p>
        <p>It started as a college capstone project at Annamacharya Institute of Technology &amp; Science and is developed by Rajeev Reddy. The source code is on <a href="https://github.com/rajeevreddy23/AURA-Career" target="_blank" rel="noopener noreferrer">GitHub</a>.</p>
      </section>
    </InfoPage>
  );
}
