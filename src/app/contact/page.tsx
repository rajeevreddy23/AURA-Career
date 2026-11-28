'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { InfoPage } from '@/components/layout/InfoPage';
import { Button } from '@/components/ui/Button';
import { Github, MessageCircle, Send } from 'lucide-react';

const REPO = 'https://github.com/rajeevreddy23/AURA-Career';
const TOPICS = ['Bug report', 'Feature request', 'Account help', 'Feedback', 'Other'];

export default function ContactPage() {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) { toast.error('Add a subject and a message.'); return; }
    const body = `**Topic:** ${topic}\n**Page:** ${typeof document !== 'undefined' ? document.referrer || 'n/a' : 'n/a'}\n**Browser:** ${navigator.userAgent}\n\n${message.trim()}`;
    const url = `${REPO}/issues/new?title=${encodeURIComponent(`[${topic}] ${subject.trim()}`)}&body=${encodeURIComponent(body)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    toast.success('Opened GitHub with your message — press "Submit new issue" there to send it.');
  };

  return (
    <InfoPage title="Contact" intro="Report a problem, ask for help with your account, or send feedback.">
      <section className="grid sm:grid-cols-2 gap-4">
        <Link href="/help" className="!no-underline rounded-2xl border border-border p-5 hover:border-primary/50 transition">
          <MessageCircle className="h-6 w-6 text-primary mb-2" />
          <p className="font-semibold text-foreground !mb-1">Help Center</p>
          <p className="text-sm !mb-0">Answers to common questions and an AI assistant that replies instantly.</p>
        </Link>
        <a href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer" className="!no-underline rounded-2xl border border-border p-5 hover:border-primary/50 transition">
          <Github className="h-6 w-6 text-primary mb-2" />
          <p className="font-semibold text-foreground !mb-1">GitHub Issues</p>
          <p className="text-sm !mb-0">See known issues or follow up on something you reported.</p>
        </a>
      </section>

      <section>
        <h2>Send a message</h2>
        <p>Messages are sent as a GitHub issue on the AuraCareer project (you need a free GitHub account). Issues are public, so don&apos;t include passwords or personal details.</p>
        <form onSubmit={send} className="space-y-4">
          <div>
            <label htmlFor="topic" className="block text-sm font-medium mb-1">Topic</label>
            <select id="topic" value={topic} onChange={e => setTopic(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-border bg-background">
              {TOPICS.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="subject" className="block text-sm font-medium mb-1">Subject</label>
            <input id="subject" value={subject} onChange={e => setSubject(e.target.value)} maxLength={120} placeholder="Short summary" className="w-full h-11 px-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div>
            <label htmlFor="message" className="block text-sm font-medium mb-1">Message</label>
            <textarea id="message" value={message} onChange={e => setMessage(e.target.value)} rows={6} placeholder="What happened, and what did you expect?" className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-y" />
          </div>
          <Button type="submit" variant="primary"><Send className="h-4 w-4 mr-2" /> Continue on GitHub</Button>
        </form>
      </section>
    </InfoPage>
  );
}
