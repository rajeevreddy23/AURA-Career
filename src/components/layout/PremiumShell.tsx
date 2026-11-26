import React from 'react';

/** Theme-aware page canvas (white in light mode, the site's night mode in dark) with a soft aurora tint. */
export function PremiumShell({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <main className={`premium-shell min-h-screen bg-background ${className}`}>
      <div aria-hidden className="premium-aurora" />
      {children}
    </main>
  );
}
