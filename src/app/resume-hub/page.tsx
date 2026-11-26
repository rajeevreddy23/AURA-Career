'use client';

import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { PremiumShell } from '@/components/layout/PremiumShell';
import { ResumeHub } from '@/components/resume/ResumeHub';

export default function ResumeHubPage() {
  return (
    <PremiumShell>
      <Navbar />
      <div className="pt-20 pb-10">
        <ResumeHub />
      </div>
      <Footer />
    </PremiumShell>
  );
}
