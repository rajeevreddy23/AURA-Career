import Link from 'next/link';
import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';

export const metadata: Metadata = { title: 'Privacy Policy — AuraCareer' };

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy Policy" intro="What AuraCareer collects, where it goes, and how to remove it." updated="November 28, 2026">
      <section>
        <h2>What we collect</h2>
        <ul>
          <li><strong className="text-foreground">Account:</strong> your name, email address and sign-in provider, handled by Firebase Authentication. A basic profile record is kept in Firebase Firestore.</li>
          <li><strong className="text-foreground">Learning data:</strong> course progress, certificates, roadmap milestones, quiz scores, study time, community posts and settings. These are saved in your browser&apos;s local storage, not on our servers.</li>
          <li><strong className="text-foreground">What you send to AI features:</strong> questions, code, and resume text you submit.</li>
        </ul>
      </section>
      <section>
        <h2>Who processes it</h2>
        <ul>
          <li>AI answers: your question, code or resume text is sent to OpenRouter, Google Gemini or Groq to generate the reply.</li>
          <li>Teacher voice: answer text may be sent to Google Cloud Text-to-Speech.</li>
          <li>Coding Lab: Java, C++, Go and Rust code is sent to Compiler Explorer (godbolt.org) to compile and run. Python and SQL run in your browser.</li>
          <li>Job search: the roles, skills and location you enter are sent to the Adzuna jobs API.</li>
          <li>Hosting: the site runs on Vercel, which keeps standard request logs.</li>
        </ul>
        <p>We do not sell your data and we do not show ads.</p>
      </section>
      <section>
        <h2>Your choices</h2>
        <ul>
          <li>Clear your browser&apos;s site data for AuraCareer to delete your locally saved learning data.</li>
          <li>To delete your account, contact us through the <Link href="/contact">Contact page</Link>.</li>
          <li>Don&apos;t paste passwords or other secrets into the AI features.</li>
        </ul>
      </section>
      <section>
        <h2>Changes</h2>
        <p>If this policy changes, the date at the top of this page is updated. See also the <Link href="/cookies">Cookie Policy</Link> and <Link href="/terms">Terms of Service</Link>.</p>
      </section>
    </InfoPage>
  );
}
