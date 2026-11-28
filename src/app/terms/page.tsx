import Link from 'next/link';
import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';

export const metadata: Metadata = { title: 'Terms of Service — AuraCareer' };

export default function TermsPage() {
  return (
    <InfoPage title="Terms of Service" intro="The rules for using AuraCareer." updated="November 28, 2026">
      <section>
        <h2>Using AuraCareer</h2>
        <p>AuraCareer is a free learning platform built as a student project. You can use it to study, practise code and prepare job applications. Keep your account details private and don&apos;t use the service to break the law, attack the site, or harass other people in the Community.</p>
      </section>
      <section>
        <h2>AI answers</h2>
        <p>Teachers, explanations, resume feedback and cover letters are produced by large language models. They can be incomplete or wrong. Check important facts, and review any resume or cover letter before you send it. AuraCareer is not professional, legal, financial or medical advice.</p>
      </section>
      <section>
        <h2>Certificates</h2>
        <p>Certificates show that a course was completed in AuraCareer on that account. They are not accredited academic qualifications.</p>
      </section>
      <section>
        <h2>Your content</h2>
        <p>You keep ownership of the code, resumes and posts you create. You give AuraCareer permission to process them to provide the features you use, as described in the <Link href="/privacy">Privacy Policy</Link>.</p>
      </section>
      <section>
        <h2>Availability</h2>
        <p>The service is provided as it is, without guarantees. Features may change, and AI or third-party services may sometimes be unavailable.</p>
      </section>
      <section>
        <h2>Questions</h2>
        <p>Use the <Link href="/contact">Contact page</Link>.</p>
      </section>
    </InfoPage>
  );
}
