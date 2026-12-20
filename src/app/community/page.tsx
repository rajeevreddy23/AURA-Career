'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { MessageSquare, ThumbsUp, ThumbsDown, Copy, Plus, X, Users, CheckCircle, Hash, Clock, Trash2 } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useAuth } from '@/contexts/AuthContext';
import { copyText } from '@/lib/utils/clipboard';
import { formatTimeAgo } from '@/lib/utils';

const CATEGORIES = ['All', 'Programming', 'AI', 'Career', 'General'];
const STORE_KEY = 'aura_community_v2';
const JOINED_KEY = 'aura_community_joined';

interface Reply { id: number; author: string; content: string; at: string }
interface Discussion {
  id: number; title: string; content: string; author: string; mine?: boolean; authorUid?: string;
  at: string; category: string; likes: number; vote?: 1 | -1 | 0; replies: Reply[];
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const SEED: Discussion[] = [
  {
    id: 1, title: 'How to learn Next.js effectively?', category: 'Programming', author: 'Ananya', at: hoursAgo(2), likes: 12,
    content: 'I know React basics. Should I start with the App Router docs or build a project first?',
    replies: [
      { id: 101, author: 'Kiran', content: 'Read the App Router "Learn" course first, then build something small like a notes app.', at: hoursAgo(1.5) },
      { id: 102, author: 'Meera', content: 'Build a small project first and look things up as you hit them.', at: hoursAgo(1) },
    ],
  },
  {
    id: 2, title: 'What is the future of AI in web development?', category: 'AI', author: 'Arjun', at: hoursAgo(5), likes: 34,
    content: 'Will AI coding tools change what junior developers are expected to know?',
    replies: [],
  },
];

function load(): Discussion[] {
  try { const raw = localStorage.getItem(STORE_KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return SEED;
}

function CommunityInner() {
  const params = useSearchParams();
  const { user } = useAuth();
  const me = user?.displayName || user?.email?.split('@')[0] || 'You';

  const [discussions, setDiscussions] = useState<Discussion[]>(SEED);
  const [ready, setReady] = useState(false);
  const [activeCategory, setActiveCategory] = useState('All');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Programming');
  const [newContent, setNewContent] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [hasJoined, setHasJoined] = useState(false);

  useEffect(() => {
    setDiscussions(load());
    setHasJoined(!!localStorage.getItem(JOINED_KEY));
    const invite = params.get('invite');
    if (invite) setJoinCode(invite.toUpperCase().slice(0, 8));
    setReady(true);
  }, [params]);

  useEffect(() => { if (ready) { try { localStorage.setItem(STORE_KEY, JSON.stringify(discussions)); } catch { /* full */ } } }, [discussions, ready]);

  const filtered = useMemo(() => activeCategory === 'All' ? discussions : discussions.filter(d => d.category === activeCategory), [discussions, activeCategory]);

  const handleCreateInvite = () => setInviteCode(Math.random().toString(36).substring(2, 10).toUpperCase().padEnd(8, 'X'));
  const handleCopyInvite = async () => {
    const url = `${window.location.origin}/community?invite=${inviteCode}`;
    if (await copyText(url)) toast.success('Invite link copied');
    else toast.error('Could not copy. Share this code instead: ' + inviteCode);
  };
  const handleJoin = () => {
    const code = joinCode.trim();
    if (!/^[A-Z0-9]{8}$/.test(code)) { toast.error('Enter the 8-character invite code (letters and numbers).'); return; }
    localStorage.setItem(JOINED_KEY, code);
    setHasJoined(true); setJoinCode('');
    toast.success('You joined the community');
  };

  const vote = (id: number, dir: 1 | -1) => setDiscussions(prev => prev.map(d => {
    if (d.id !== id) return d;
    const current = d.vote || 0;
    const next = current === dir ? 0 : dir;           // clicking the same vote again removes it
    return { ...d, vote: next, likes: d.likes - current + next };
  }));

  const reply = (id: number) => {
    const text = (replyDraft[id] || '').trim();
    if (!text) { toast.error('Write a reply first.'); return; }
    setDiscussions(prev => prev.map(d => d.id === id ? { ...d, replies: [...d.replies, { id: Date.now(), author: me, content: text, at: new Date().toISOString() }] } : d));
    setReplyDraft(r => ({ ...r, [id]: '' }));
  };

  const create = () => {
    if (!newTitle.trim()) { toast.error('Add a title.'); return; }
    if (!newContent.trim()) { toast.error('Add some details.'); return; }
    const d: Discussion = { id: Date.now(), title: newTitle.trim(), content: newContent.trim(), category: newCategory, author: me, mine: true, authorUid: user?.uid || 'guest', at: new Date().toISOString(), likes: 0, replies: [] };
    setDiscussions(prev => [d, ...prev]);
    setActiveCategory('All'); setExpandedId(d.id);
    setShowCreateModal(false); setNewTitle(''); setNewContent('');
    toast.success('Discussion posted');
  };

  const remove = (id: number) => { setDiscussions(prev => prev.filter(d => d.id !== id)); toast('Discussion deleted'); };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-card p-6 rounded-2xl border border-border">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><Users className="text-primary" /> Community Hub</h1>
          <p className="text-muted-foreground mt-2 flex items-center gap-2 flex-wrap">
            Ask questions, share what you are learning, and help others.
            {hasJoined && <span className="px-2 py-1 bg-green-500/10 text-green-600 text-xs font-bold rounded-full inline-flex items-center gap-1"><CheckCircle size={12} /> Joined</span>}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Posts are saved in this browser.</p>
        </div>
        <button onClick={() => setShowCreateModal(true)} className="mt-4 md:mt-0 px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition flex items-center gap-2 font-medium">
          <Plus size={18} /> Start a Discussion
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-card p-6 rounded-2xl border border-border space-y-4">
          <h2 className="text-xl font-bold">Invite Friends</h2>
          <p className="text-muted-foreground text-sm">Create an invite link and send it to a friend.</p>
          <div className="flex gap-2 flex-wrap">
            <button onClick={handleCreateInvite} className="px-4 py-2 bg-foreground text-background rounded-lg font-medium hover:opacity-90 transition">
              {inviteCode ? 'New Invite' : 'Create Invite'}
            </button>
            {inviteCode && (
              <div className="flex items-center gap-2 bg-accent px-4 py-2 rounded-lg flex-1">
                <span className="font-mono font-bold tracking-wider">{inviteCode}</span>
                <button onClick={handleCopyInvite} aria-label="Copy invite link" className="ml-auto text-muted-foreground hover:text-foreground"><Copy size={18} /></button>
              </div>
            )}
          </div>
        </div>

        {!hasJoined ? (
          <div className="bg-card p-6 rounded-2xl border border-border space-y-4">
            <h2 className="text-xl font-bold">Join with Code</h2>
            <p className="text-muted-foreground text-sm">Have an invite code? Enter it below to join.</p>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); handleJoin(); }}>
              <input type="text" value={joinCode} maxLength={8} onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="e.g. A1B2C3D4"
                className="flex-1 border border-border bg-background rounded-lg px-4 py-2 focus:ring-2 focus:ring-primary outline-none font-mono uppercase" />
              <button type="submit" className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition">Join</button>
            </form>
          </div>
        ) : (
          <div className="bg-card p-6 rounded-2xl border border-border space-y-2">
            <h2 className="text-xl font-bold flex items-center gap-2"><CheckCircle className="text-green-500" size={20} /> You are a member</h2>
            <p className="text-muted-foreground text-sm">Start a discussion or reply to one below.</p>
            <button onClick={() => { localStorage.removeItem(JOINED_KEY); setHasJoined(false); }} className="text-xs text-muted-foreground underline">Leave community</button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map(cat => {
          const n = cat === 'All' ? discussions.length : discussions.filter(d => d.category === cat).length;
          return (
            <button key={cat} onClick={() => setActiveCategory(cat)}
              className={`px-4 py-2 rounded-full font-medium text-sm transition-colors border ${activeCategory === cat ? 'bg-foreground text-background border-foreground' : 'bg-card text-muted-foreground hover:bg-accent border-border'}`}>
              {cat} <span className="opacity-60">({n})</span>
            </button>
          );
        })}
      </div>

      <div className="space-y-4">
        {filtered.length === 0 && (
          <div className="text-center py-16 bg-card rounded-2xl border border-dashed border-border">
            <p className="text-muted-foreground mb-4">No discussions in {activeCategory} yet.</p>
            <button onClick={() => { setNewCategory(activeCategory); setShowCreateModal(true); }} className="px-5 py-2 bg-primary text-primary-foreground rounded-lg font-medium">Start the first one</button>
          </div>
        )}
        {filtered.map(d => (
          <motion.div layout key={d.id} className="bg-card rounded-2xl border border-border overflow-hidden">
            <div className="p-6 cursor-pointer hover:bg-accent/40 transition" role="button" tabIndex={0}
              onClick={() => setExpandedId(expandedId === d.id ? null : d.id)}
              onKeyDown={e => { if (e.key === 'Enter') setExpandedId(expandedId === d.id ? null : d.id); }}>
              <div className="flex justify-between items-start gap-4">
                <div className="space-y-2 min-w-0">
                  <span className="px-3 py-1 bg-primary/10 text-primary text-xs font-bold rounded-full inline-flex items-center gap-1"><Hash size={12} /> {d.category}</span>
                  <h3 className="text-xl font-bold">{d.title}</h3>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-gradient-to-tr from-blue-500 to-purple-500 grid place-items-center text-[10px] text-white font-bold">{d.author[0]?.toUpperCase()}</span>{d.author}</span>
                    <span className="flex items-center gap-1"><Clock size={14} /> {formatTimeAgo(d.at)}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <div className="flex gap-1 items-center">
                    <button aria-label="Upvote" aria-pressed={d.vote === 1} onClick={e => { e.stopPropagation(); vote(d.id, 1); }} className={`p-2 rounded-lg hover:bg-accent ${d.vote === 1 ? 'text-primary' : 'text-muted-foreground'}`}><ThumbsUp size={18} /></button>
                    <span className="font-bold w-6 text-center">{d.likes}</span>
                    <button aria-label="Downvote" aria-pressed={d.vote === -1} onClick={e => { e.stopPropagation(); vote(d.id, -1); }} className={`p-2 rounded-lg hover:bg-accent ${d.vote === -1 ? 'text-rose-500' : 'text-muted-foreground'}`}><ThumbsDown size={18} /></button>
                  </div>
                  <span className="text-sm text-muted-foreground flex items-center gap-1"><MessageSquare size={14} /> {d.replies.length} {d.replies.length === 1 ? 'reply' : 'replies'}</span>
                </div>
              </div>
            </div>

            <AnimatePresence>
              {expandedId === d.id && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="border-t border-border bg-accent/30 p-6 space-y-4">
                  {d.content && <p className="whitespace-pre-wrap">{d.content}</p>}
                  {d.mine && (d.authorUid ?? 'guest') === (user?.uid || 'guest') && <button onClick={() => remove(d.id)} className="text-xs text-rose-500 inline-flex items-center gap-1"><Trash2 size={12} /> Delete my post</button>}
                  {d.replies.length === 0 && <p className="text-sm text-muted-foreground">No replies yet. Be the first to answer.</p>}
                  {d.replies.map(r => (
                    <div key={r.id} className="bg-card p-4 rounded-xl border border-border">
                      <div className="flex justify-between mb-2">
                        <span className="font-bold text-sm">{r.author}</span>
                        <span className="text-xs text-muted-foreground">{formatTimeAgo(r.at)}</span>
                      </div>
                      <p className="whitespace-pre-wrap">{r.content}</p>
                    </div>
                  ))}
                  <form className="flex gap-2 mt-4" onSubmit={e => { e.preventDefault(); reply(d.id); }}>
                    <input type="text" value={replyDraft[d.id] || ''} onChange={e => setReplyDraft(r => ({ ...r, [d.id]: e.target.value }))} placeholder="Write a reply..."
                      className="flex-1 border border-border bg-background rounded-lg px-4 py-2 focus:ring-2 focus:ring-primary outline-none" />
                    <button type="submit" className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition">Reply</button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={() => setShowCreateModal(false)}>
            <motion.div role="dialog" aria-modal="true" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="bg-card rounded-2xl w-full max-w-lg overflow-hidden border border-border" onClick={e => e.stopPropagation()}>
              <div className="flex justify-between items-center p-6 border-b border-border">
                <h2 className="text-2xl font-bold">Start a Discussion</h2>
                <button onClick={() => setShowCreateModal(false)} aria-label="Close" className="text-muted-foreground hover:bg-accent p-2 rounded-lg transition"><X size={20} /></button>
              </div>
              <form className="p-6 space-y-4" onSubmit={e => { e.preventDefault(); create(); }}>
                <div>
                  <label className="block text-sm font-medium mb-1">Title</label>
                  <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)} autoFocus className="w-full border border-border bg-background rounded-lg px-4 py-2 focus:ring-2 focus:ring-primary outline-none" placeholder="What do you want to ask?" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Category</label>
                  <select value={newCategory} onChange={e => setNewCategory(e.target.value)} className="w-full border border-border bg-background rounded-lg px-4 py-2 focus:ring-2 focus:ring-primary outline-none">
                    {CATEGORIES.filter(c => c !== 'All').map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Details</label>
                  <textarea value={newContent} onChange={e => setNewContent(e.target.value)} rows={4} className="w-full border border-border bg-background rounded-lg px-4 py-2 focus:ring-2 focus:ring-primary outline-none resize-none" placeholder="Provide more details..." />
                </div>
                <button type="submit" className="w-full py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:opacity-90 transition">Post Discussion</button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function CommunityPage() {
  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-24 pb-12 px-4 sm:px-6 lg:px-8">
        <Suspense fallback={null}><CommunityInner /></Suspense>
      </div>
      <Footer />
    </main>
  );
}
