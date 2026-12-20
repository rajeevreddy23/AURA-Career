'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { HELP_FAQS, HELP_CATEGORIES } from '@/lib/siteGuide';
import {
  Search, MessageCircle, BookOpen, User, Shield, Code2, FileText, Headphones,
  ChevronRight, Bot, Send, X, Loader2, Briefcase,
} from 'lucide-react';
import { errorText } from '@/lib/utils';

const CATEGORY_META: Record<string, { icon: React.ElementType; desc: string; color: string }> = {
  'Getting Started': { icon: BookOpen, desc: 'Learn the basics of AuraCareer', color: 'bg-blue-500/10 text-blue-500' },
  'Account & Profile': { icon: User, desc: 'Sign in, password, your data', color: 'bg-green-500/10 text-green-500' },
  'AI Features': { icon: Bot, desc: 'AI teachers and voice', color: 'bg-purple-500/10 text-purple-500' },
  'Coding Lab': { icon: Code2, desc: 'Running and saving code', color: 'bg-cyan-500/10 text-cyan-500' },
  Certificates: { icon: FileText, desc: 'Earning and sharing certificates', color: 'bg-yellow-500/10 text-yellow-500' },
  'Resume Hub': { icon: Briefcase, desc: 'Resume analysis and jobs', color: 'bg-orange-500/10 text-orange-500' },
  'Privacy & Security': { icon: Shield, desc: 'Keep your data safe', color: 'bg-red-500/10 text-red-500' },
};

interface Msg { role: 'user' | 'assistant'; content: string }

function HelpChat({ onClose }: { onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'assistant', content: 'Hi! Ask me anything about using AuraCareer — courses, the AI teachers, the Coding Lab, certificates or your account.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const send = async (text = input) => {
    const message = text.trim();
    if (!message || busy) return;
    const history = msgs.slice(1);
    setMsgs(m => [...m, { role: 'user', content: message }]);
    setInput(''); setBusy(true);
    try {
      const res = await fetch('/api/help-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, history }) });
      const data = await res.json().catch(() => null);
      setMsgs(m => [...m, { role: 'assistant', content: res.ok && data?.reply ? data.reply : `Sorry — ${errorText(data?.error, 'I could not answer just now.')} You can also browse the FAQ below or use the [Contact page](/contact).` }]);
    } catch {
      setMsgs(m => [...m, { role: 'assistant', content: 'I could not reach the server. Check your connection and try again.' }]);
    } finally { setBusy(false); }
  };

  return (
    <motion.div role="dialog" aria-label="Help assistant" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[400px] h-[560px] max-h-[80vh] z-50 bg-card border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden">
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-primary to-purple-500 grid place-items-center"><Bot className="h-4 w-4 text-white" /></div>
          <div><p className="font-semibold text-sm">AuraCareer Assistant</p><p className="text-xs text-muted-foreground">AI answers can be wrong</p></div>
        </div>
        <button onClick={onClose} aria-label="Close chat" className="p-2 rounded-lg hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {msgs.map((m, i) => (
          <div key={i} className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm', m.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-accent')}>
            <div className="[&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_a]:underline [&_code]:font-mono [&_code]:text-xs"><ReactMarkdown>{m.content}</ReactMarkdown></div>
          </div>
        ))}
        {busy && <div className="bg-accent rounded-2xl px-4 py-2.5 text-sm w-fit flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Thinking…</div>}
        {msgs.length === 1 && !busy && (
          <div className="flex flex-wrap gap-2 pt-1">
            {['How do I get a certificate?', 'Which languages run in the Coding Lab?', 'How do I reset my password?'].map(s => (
              <button key={s} onClick={() => send(s)} className="text-xs px-3 py-1.5 rounded-full border border-border hover:bg-accent">{s}</button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form className="p-3 border-t border-border flex gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
        <input value={input} onChange={e => setInput(e.target.value)} placeholder="Type your question…" autoFocus aria-label="Your question"
          className="flex-1 h-10 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
        <Button type="submit" variant="primary" size="icon" disabled={busy || !input.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
      </form>
    </motion.div>
  );
}

export default function HelpCenterPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [selectedFaq, setSelectedFaq] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const faqRef = useRef<HTMLDivElement>(null);

  const faqs = useMemo(() => {
    const terms = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    return HELP_FAQS.map((f, i) => ({ ...f, i })).filter(f =>
      (!category || f.category === category) &&
      terms.every(t => `${f.q} ${f.a} ${f.category}`.toLowerCase().includes(t)));
  }, [searchQuery, category]);

  const pickCategory = (c: string) => {
    setCategory(prev => (prev === c ? null : c));
    setSelectedFaq(null);
    setTimeout(() => faqRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-20 pb-10">
        <div className="bg-gradient-to-b from-primary/5 to-background border-b border-border">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <Badge variant="primary" size="md" className="mb-4"><Headphones className="h-3.5 w-3.5 mr-1" /> Help Center</Badge>
              <h1 className="text-3xl sm:text-4xl font-bold mb-4">How Can We <span className="text-gradient">Help</span> You?</h1>
              <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto">Search the answers below, browse a category, or ask the assistant</p>
              <div className="max-w-2xl mx-auto relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                <input type="search" aria-label="Search help" placeholder="Search for answers..." value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setSelectedFaq(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') faqRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                  className="w-full h-14 pl-12 pr-4 rounded-2xl border border-border bg-card text-base focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
            </motion.div>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
          <Card variant="elevated" className="bg-gradient-to-r from-primary/5 via-purple-500/5 to-cyan-500/5">
            <CardContent className="flex flex-col sm:flex-row items-center gap-6">
              <div className="h-16 w-16 rounded-full bg-gradient-to-br from-primary to-purple-500 flex items-center justify-center shadow-lg shrink-0"><Bot className="h-8 w-8 text-white" /></div>
              <div className="flex-1 text-center sm:text-left">
                <h3 className="text-lg font-semibold mb-1">Ask Our AI Assistant</h3>
                <p className="text-sm text-muted-foreground">Get instant answers about using AuraCareer, any time</p>
              </div>
              <Button variant="primary" onClick={() => setChatOpen(true)}><MessageCircle className="h-4 w-4 mr-2" /> Start Chat</Button>
            </CardContent>
          </Card>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {HELP_CATEGORIES.map((c, i) => {
              const meta = CATEGORY_META[c];
              const n = HELP_FAQS.filter(f => f.category === c).length;
              return (
                <motion.button key={c} type="button" onClick={() => pickCategory(c)} aria-pressed={category === c}
                  initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                  className={cn('text-center space-y-3 py-6 px-4 rounded-2xl border bg-card transition hover:border-primary/50 hover:shadow-md', category === c ? 'border-primary ring-2 ring-primary/30' : 'border-border')}>
                  <div className={`h-12 w-12 rounded-xl ${meta.color} flex items-center justify-center mx-auto`}><meta.icon className="h-6 w-6" /></div>
                  <h3 className="font-semibold">{c}</h3>
                  <p className="text-xs text-muted-foreground">{meta.desc} · {n} answer{n === 1 ? '' : 's'}</p>
                </motion.button>
              );
            })}
            <Link href="/contact" className="text-center space-y-3 py-6 px-4 rounded-2xl border border-border bg-card transition hover:border-primary/50 hover:shadow-md">
              <div className="h-12 w-12 rounded-xl bg-pink-500/10 text-pink-500 flex items-center justify-center mx-auto"><Headphones className="h-6 w-6" /></div>
              <h3 className="font-semibold">Contact Support</h3>
              <p className="text-xs text-muted-foreground">Report a problem or send feedback</p>
            </Link>
          </div>

          <div ref={faqRef} className="scroll-mt-24">
            <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
              <h2 className="text-2xl font-bold">{category ? `${category} — Questions` : 'Frequently Asked Questions'}</h2>
              {(category || searchQuery) && <button onClick={() => { setCategory(null); setSearchQuery(''); }} className="text-sm text-primary underline">Show all questions</button>}
            </div>
            {faqs.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-border rounded-2xl space-y-3">
                <p className="text-muted-foreground">No answers match &ldquo;{searchQuery}&rdquo;.</p>
                <Button variant="outline" onClick={() => setChatOpen(true)}><MessageCircle className="h-4 w-4 mr-2" /> Ask the assistant</Button>
              </div>
            ) : (
              <div className="space-y-3">
                {faqs.map((faq) => (
                  <div key={faq.i} className="rounded-xl border border-border overflow-hidden">
                    <button onClick={() => setSelectedFaq(selectedFaq === faq.i ? null : faq.i)} aria-expanded={selectedFaq === faq.i}
                      className="w-full flex items-center justify-between p-5 text-left hover:bg-accent/50 transition-colors">
                      <span className="font-medium">{faq.q}</span>
                      <ChevronRight className={`h-5 w-5 text-muted-foreground transition-transform shrink-0 ${selectedFaq === faq.i ? 'rotate-90' : ''}`} />
                    </button>
                    {selectedFaq === faq.i && <div className="px-5 pb-5 text-sm text-muted-foreground">{faq.a}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <AnimatePresence>{chatOpen && <HelpChat onClose={() => setChatOpen(false)} />}</AnimatePresence>
      <Footer />
    </main>
  );
}
