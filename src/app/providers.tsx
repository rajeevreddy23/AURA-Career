'use client';

import React, { useEffect } from 'react';
import { applyFontSize } from '@/lib/preferences';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AIProvider } from '@/contexts/AIContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { Toaster } from 'react-hot-toast';

export const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Text size from Settings applies to every page
  useEffect(() => { applyFontSize(); }, []);
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <AIProvider>
            {children}
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 4000,
                style: {
                  background: 'hsl(var(--card))',
                  color: 'hsl(var(--foreground))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                },
              }}
            />
          </AIProvider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
};
