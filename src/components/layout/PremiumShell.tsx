import React from 'react';

/** Dark premium canvas used by the Dashboard and Resume Hub (independent of the site theme). */
export function PremiumShell({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <main className={`dark premium-shell min-h-screen ${className}`}>
      <div aria-hidden className="premium-aurora" />
      {children}
    </main>
  );
}
