import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';

/** Shared layout for About, Docs, Privacy, Terms and other text pages. */
export function InfoPage({ title, intro, updated, children }: { title: string; intro?: string; updated?: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-24 pb-16">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <header className="mb-10">
            <h1 className="text-3xl sm:text-4xl font-bold mb-3">{title}</h1>
            {intro && <p className="text-lg text-muted-foreground">{intro}</p>}
            {updated && <p className="text-xs text-muted-foreground mt-3">Last updated {updated}</p>}
          </header>
          <div className="space-y-8 leading-relaxed text-[15px] [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mb-3 [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1 [&_p]:text-muted-foreground [&_p]:mb-3 [&_li]:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_a]:text-primary [&_a]:underline [&_code]:font-mono [&_code]:text-xs [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded">
            {children}
          </div>
        </article>
      </div>
      <Footer />
    </main>
  );
}
