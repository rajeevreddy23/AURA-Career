import Link from 'next/link';
import type { Metadata } from 'next';
import { InfoPage } from '@/components/layout/InfoPage';

export const metadata: Metadata = { title: 'Cookie Policy — AuraCareer' };

export default function CookiesPage() {
  return (
    <InfoPage title="Cookie Policy" intro="AuraCareer uses browser storage only to make the site work." updated="November 28, 2026">
      <section>
        <h2>What is stored in your browser</h2>
        <ul>
          <li><strong className="text-foreground">Sign-in:</strong> Firebase Authentication keeps your session in browser storage so you stay logged in.</li>
          <li><strong className="text-foreground">Your learning data:</strong> progress, certificates, roadmap milestones, notes, community posts and activity, in local storage.</li>
          <li><strong className="text-foreground">Preferences:</strong> theme, language, teacher, voice and other settings.</li>
        </ul>
      </section>
      <section>
        <h2>What we do not use</h2>
        <p>No advertising cookies and no cross-site tracking.</p>
      </section>
      <section>
        <h2>Removing it</h2>
        <p>Log out to end your session. Clear this site&apos;s data in your browser settings to remove everything stored locally; this also removes your saved progress. More in the <Link href="/privacy">Privacy Policy</Link>.</p>
      </section>
    </InfoPage>
  );
}
