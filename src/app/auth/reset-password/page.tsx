'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/Card';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { resetPassword, authErrorMessage } from '@/lib/firebase/auth';
import { Mail, ArrowLeft, CheckCircle } from 'lucide-react';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { toast.error('Enter your email address.'); return; }
    setIsLoading(true);
    try {
      await resetPassword(email.trim());
      setSent(true);
    } catch (error) {
      // Don't reveal whether an account exists for this email
      const code = String((error as { code?: string })?.code || '');
      if (code === 'auth/user-not-found') setSent(true);
      else toast.error(authErrorMessage(error, 'Could not send the reset email. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="min-h-screen flex items-center justify-center px-4 pt-20 pb-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <Card variant="elevated">
            <CardHeader className="text-center">
              <CardTitle className="text-2xl">Reset your password</CardTitle>
              <CardDescription>
                {sent ? 'Check your inbox' : 'Enter the email you signed up with and we will send you a reset link.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sent ? (
                <div className="text-center space-y-4 py-2">
                  <CheckCircle className="h-12 w-12 text-green-500 mx-auto" />
                  <p className="text-sm text-muted-foreground">
                    If an account exists for <span className="font-medium text-foreground">{email}</span>, a password reset link is on its way. Check your spam folder if it does not arrive in a few minutes.
                  </p>
                  <Button variant="outline" onClick={() => setSent(false)}>Use a different email</Button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <Input type="email" label="Email" placeholder="you@example.com" value={email}
                    onChange={(e) => setEmail(e.target.value)} leftIcon={<Mail className="h-4 w-4" />} required autoFocus />
                  <Button type="submit" variant="primary" className="w-full" size="lg" isLoading={isLoading}>Send reset link</Button>
                </form>
              )}
            </CardContent>
            <CardFooter className="justify-center">
              <Link href="/auth/login" className="text-sm text-primary hover:underline inline-flex items-center gap-1">
                <ArrowLeft className="h-4 w-4" /> Back to login
              </Link>
            </CardFooter>
          </Card>
        </motion.div>
      </div>
      <Footer />
    </main>
  );
}
