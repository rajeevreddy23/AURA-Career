'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { MOCK_COURSES } from '@/lib/constants';
import { COURSE_SYLLABI } from '@/lib/constants/syllabi';
import { CAREER_ROADMAPS } from '@/lib/constants/roadmaps';
import { TEACHERS } from '@/lib/ai/teachers';
import { getActivityLedger, getUserCertificates, getUserEnrollments } from '@/lib/utils/userData';
import { Users, BookOpen, BarChart3, Server, Zap, RefreshCw, CheckCircle, XCircle, Play, Loader2, ExternalLink } from 'lucide-react';

interface ModelCheck { model: string; ok: boolean; ms: number; status?: number; error?: string }
interface ProviderCheck { name: string; configured: boolean; ok: boolean; models: ModelCheck[] }
interface Health {
  ok: boolean; checkedAt: string; providers: ProviderCheck[];
  services: { googleTts: boolean; adzunaJobs: boolean; firebase: boolean; backendUrl: string | null };
  classroom?: { question: string; ok: boolean; ms: number; answer: string };
  textPath?: { ok: boolean; ms: number; answer: string };
}

const tabs = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'ai', label: 'AI Providers', icon: Zap },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'users', label: 'Account & Data', icon: Users },
  { id: 'system', label: 'System', icon: Server },
] as const;
type TabId = typeof tabs[number]['id'];

const Dot = ({ ok }: { ok: boolean }) => <span className={cn('inline-block h-2 w-2 rounded-full', ok ? 'bg-green-500' : 'bg-red-500')} />;

export default function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [health, setHealth] = useState<Health | null>(null);
  const [loading, setLoading] = useState(false);
  const [deepLoading, setDeepLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState({ enrollments: 0, certificates: 0, xp: 0, minutes: 0, questions: 0, quizzes: 0 });

  const load = useCallback(async (opts: { fresh?: boolean; deep?: boolean } = {}) => {
    opts.deep ? setDeepLoading(true) : setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (opts.fresh) qs.set('fresh', '1');
      if (opts.deep) qs.set('deep', '1');
      const headers: Record<string, string> = {};
      if (opts.deep && user) headers.Authorization = `Bearer ${await user.getIdToken()}`;
      const res = await fetch(`/api/health${qs.toString() ? `?${qs}` : ''}`, { cache: 'no-store', headers });
      if (res.status === 401) throw new Error('Log in to run the full AI check.');
      if (!res.ok) throw new Error(`Health check returned ${res.status}`);
      setHealth(await res.json());
    } catch (e) {
      setError((e as Error).message || 'Health check failed');
    } finally {
      opts.deep ? setDeepLoading(false) : setLoading(false);
    }
  }, [user]);

  useEffect(() => { if (user) load(); }, [load, user]);
  useEffect(() => {
    const led = getActivityLedger(user?.uid);
    setLocal({
      enrollments: Object.keys(getUserEnrollments(user?.uid)).length,
      certificates: getUserCertificates(user?.uid).length,
      xp: led.xp, minutes: Math.round(led.studySeconds / 60), questions: led.log.filter(e => e.type === 'study' || e.type === 'question').length, quizzes: led.quizzes.length,
    });
  }, [user?.uid]);

  const courseRows = useMemo(() => MOCK_COURSES.map(c => {
    const syl = COURSE_SYLLABI[c.id];
    const modules = syl?.modules?.length || 0;
    const slides = syl?.modules?.reduce((n, m) => n + (m.slides?.length || 0), 0) || 0;
    return { ...c, modules, slides };
  }), []);
  const totalSlides = courseRows.reduce((n, c) => n + c.slides, 0);
  const workingModels = health?.providers.flatMap(p => p.models).filter(m => m.ok).length ?? 0;
  const totalModels = health?.providers.flatMap(p => p.models).length ?? 0;

  const stats = [
    { icon: BookOpen, label: 'Courses', value: String(MOCK_COURSES.length), sub: `${totalSlides} lesson slides`, color: 'bg-blue-500/10 text-blue-500' },
    { icon: Users, label: 'AI Teachers', value: String(TEACHERS.length), sub: TEACHERS.map(t => t.name).join(', '), color: 'bg-purple-500/10 text-purple-500' },
    { icon: Zap, label: 'AI Models Answering', value: health ? `${workingModels}/${totalModels}` : '…', sub: health ? `${health.providers.filter(p => p.ok).length} of ${health.providers.length} providers up` : 'checking', color: 'bg-cyan-500/10 text-cyan-500' },
    { icon: BarChart3, label: 'Career Roadmaps', value: String(CAREER_ROADMAPS.length), sub: `${CAREER_ROADMAPS.reduce((n, r) => n + r.nodes.length, 0)} milestones`, color: 'bg-green-500/10 text-green-500' },
  ];

  const statusBadge = !health ? <Badge variant="secondary">{loading ? 'Checking…' : 'Unknown'}</Badge>
    : health.ok && health.providers.every(p => !p.configured || p.ok) ? <Badge variant="success" dot>All AI providers answering</Badge>
    : health.ok ? <Badge variant="warning" dot>AI working (some providers down)</Badge>
    : <Badge variant="danger" dot>AI not answering</Badge>;

  if (!user) {
    return (
      <main className="min-h-screen">
        <Navbar />
        <div className="pt-32 pb-20 max-w-md mx-auto px-4 text-center">
          <h1 className="text-2xl font-bold mb-2">Admin Panel</h1>
          <p className="text-muted-foreground mb-6">{authLoading ? 'Checking your sign-in…' : 'Log in to see the live status of this deployment.'}</p>
          {!authLoading && <Link href="/auth/login"><Button variant="primary">Log In</Button></Link>}
        </div>
        <Footer />
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-20 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center justify-between mb-8 gap-4 flex-wrap">
              <div>
                <h1 className="text-3xl font-bold">Admin Panel</h1>
                <p className="text-muted-foreground">Live status of this deployment{health ? ` · checked ${new Date(health.checkedAt).toLocaleTimeString()}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                {statusBadge}
                <Button variant="outline" size="sm" onClick={() => load({ fresh: true })} disabled={loading}>
                  <RefreshCw className={cn('h-4 w-4 mr-2', loading && 'animate-spin')} /> Refresh
                </Button>
              </div>
            </div>
            {error && <p className="mb-6 text-sm text-red-500">{error}</p>}

            <div className="flex gap-1 mb-8 p-1 rounded-xl bg-accent/50 overflow-x-auto" role="tablist">
              {tabs.map((tab) => (
                <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}
                  className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors',
                    activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  <tab.icon className="h-4 w-4" /> {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'overview' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {stats.map((stat) => (
                    <Card key={stat.label}>
                      <CardContent className="flex items-start justify-between py-4 gap-3">
                        <div className="min-w-0">
                          <p className="text-sm text-muted-foreground">{stat.label}</p>
                          <p className="text-2xl font-bold mt-1">{stat.value}</p>
                          <p className="text-xs text-muted-foreground mt-1 truncate">{stat.sub}</p>
                        </div>
                        <div className={`h-10 w-10 rounded-xl ${stat.color} flex items-center justify-center shrink-0`}><stat.icon className="h-5 w-5" /></div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <Card>
                  <CardHeader><CardTitle>AI providers</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    {!health && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Calling every provider…</p>}
                    {health?.providers.map((p, i) => (
                      <div key={p.name} className="flex items-center justify-between p-3 rounded-xl bg-accent/30">
                        <span className="flex items-center gap-3"><Dot ok={p.ok} /><span className="font-medium">{i + 1}. {p.name}</span></span>
                        <span className="text-sm text-muted-foreground">{!p.configured ? 'No API key set' : `${p.models.filter(m => m.ok).length}/${p.models.length} models answering`}</span>
                      </div>
                    ))}
                    <button onClick={() => setActiveTab('ai')} className="text-sm text-primary underline">Model details and end-to-end test →</button>
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === 'ai' && (
              <div className="space-y-6">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-4 flex-wrap">
                    <CardTitle>End-to-end answer test</CardTitle>
                    <Button variant="primary" size="sm" onClick={() => load({ deep: true, fresh: true })} disabled={deepLoading}>
                      {deepLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />} Ask a real question
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    {!health?.classroom ? (
                      <p className="text-muted-foreground">Sends &ldquo;What is a Python list and how is it different from a tuple?&rdquo; through the classroom (streaming) path and the plain text path, and checks the answer is on topic.</p>
                    ) : (
                      <>
                        {[{ label: 'Classroom (streaming)', r: health.classroom }, { label: 'Text (explain, help chat, resume)', r: health.textPath! }].map(({ label, r }) => (
                          <div key={label} className="rounded-xl border border-border p-4">
                            <p className="font-medium flex items-center gap-2 mb-2">{r.ok ? <CheckCircle className="h-4 w-4 text-green-500" /> : <XCircle className="h-4 w-4 text-red-500" />} {label} · {(r.ms / 1000).toFixed(1)}s</p>
                            <p className="text-muted-foreground whitespace-pre-wrap">{r.answer || 'No answer returned.'}</p>
                          </div>
                        ))}
                      </>
                    )}
                  </CardContent>
                </Card>
                {health?.providers.map((p, i) => (
                  <Card key={p.name}>
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle className="flex items-center gap-2"><Dot ok={p.ok} /> {i + 1}. {p.name}</CardTitle>
                      <Badge variant={!p.configured ? 'secondary' : p.ok ? 'success' : 'danger'} size="sm">{!p.configured ? 'Not configured' : p.ok ? 'Answering' : 'Failing'}</Badge>
                    </CardHeader>
                    <CardContent>
                      {!p.configured ? <p className="text-sm text-muted-foreground">Add the API key in Vercel → Settings → Environment Variables to enable this provider.</p> : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-4">Model (tried in this order)</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Time</th><th className="py-2">Detail</th></tr></thead>
                            <tbody>
                              {p.models.map(m => (
                                <tr key={m.model} className="border-t border-border">
                                  <td className="py-2 pr-4 font-mono text-xs">{m.model}</td>
                                  <td className="py-2 pr-4">{m.ok ? <span className="text-green-600">OK</span> : <span className="text-red-500">Failed{m.status ? ` (${m.status})` : ''}</span>}</td>
                                  <td className="py-2 pr-4">{(m.ms / 1000).toFixed(1)}s</td>
                                  <td className="py-2 text-xs text-muted-foreground">{m.error || ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {activeTab === 'courses' && (
              <Card>
                <CardHeader><CardTitle>Course catalogue</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-4">Course</th><th className="py-2 pr-4">Category</th><th className="py-2 pr-4">Level</th><th className="py-2 pr-4">Modules</th><th className="py-2 pr-4">Lesson slides</th><th className="py-2"></th></tr></thead>
                    <tbody>
                      {courseRows.map(c => (
                        <tr key={c.id} className="border-t border-border">
                          <td className="py-2 pr-4 font-medium">{c.emoji} {c.title}</td>
                          <td className="py-2 pr-4 capitalize">{String(c.category).replace(/-/g, ' ')}</td>
                          <td className="py-2 pr-4 capitalize">{c.level}</td>
                          <td className="py-2 pr-4">{c.modules}</td>
                          <td className={cn('py-2 pr-4', c.slides === 0 && 'text-red-500')}>{c.slides || 'none'}</td>
                          <td className="py-2"><Link href={`/courses/${c.id}`} className="text-primary inline-flex items-center gap-1">Open <ExternalLink className="h-3 w-3" /></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            )}

            {activeTab === 'users' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader><CardTitle>Signed-in account</CardTitle></CardHeader>
                  <CardContent className="text-sm space-y-2">
                    {user ? (<>
                      <p><span className="text-muted-foreground">Name:</span> {user.displayName || '—'}</p>
                      <p><span className="text-muted-foreground">Email:</span> {user.email || '—'} {user.emailVerified ? <Badge variant="success" size="sm">verified</Badge> : <Badge variant="warning" size="sm">not verified</Badge>}</p>
                      <p><span className="text-muted-foreground">Sign-in method:</span> {user.providerData.map(p => p.providerId).join(', ') || 'password'}</p>
                      <p><span className="text-muted-foreground">Created:</span> {user.metadata.creationTime || '—'}</p>
                    </>) : (
                      <p className="text-muted-foreground">Not signed in. <Link href="/auth/login" className="text-primary underline">Log in</Link> to see your account.</p>
                    )}
                    <p className="text-xs text-muted-foreground pt-2">The full user list lives in the Firebase console (Authentication → Users); browsers cannot list other users.</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>Learning data in this browser</CardTitle></CardHeader>
                  <CardContent className="grid grid-cols-2 gap-3 text-sm">
                    {[['Enrolled courses', local.enrollments], ['Certificates', local.certificates], ['XP', local.xp], ['Study minutes', local.minutes], ['Questions asked', local.questions], ['Quizzes taken', local.quizzes]].map(([k, v]) => (
                      <div key={k as string} className="rounded-xl bg-accent/30 p-3"><p className="text-muted-foreground">{k}</p><p className="text-xl font-bold">{v}</p></div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === 'system' && (
              <Card>
                <CardHeader><CardTitle>Services on this deployment</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {!health ? <p className="text-muted-foreground">Loading…</p> : ([
                    ['Firebase Authentication', health.services.firebase, 'Sign up, log in, password reset'],
                    ['Google Text-to-Speech', health.services.googleTts, 'Natural teacher voices (falls back to the browser voice)'],
                    ['Adzuna jobs API', health.services.adzunaJobs, 'Live job search in Resume Hub'],
                    ...health.providers.map(p => [`${p.name} API key`, p.configured, 'AI answers'] as [string, boolean, string]),
                  ] as [string, boolean, string][]).map(([name, on, what]) => (
                    <div key={name} className="flex items-center justify-between p-3 rounded-xl bg-accent/30 gap-4">
                      <span className="flex items-center gap-3"><Dot ok={on} /><span><span className="font-medium">{name}</span><span className="block text-xs text-muted-foreground">{what}</span></span></span>
                      <span className="text-muted-foreground shrink-0">{on ? 'Configured' : 'Not set'}</span>
                    </div>
                  ))}
                  {health?.services.backendUrl && <p className="text-xs text-muted-foreground pt-2">FastAPI backend: <code>{health.services.backendUrl}</code> (proxied at <code>/api/v1/*</code>)</p>}
                  <p className="text-xs text-muted-foreground">Raw JSON: <a href="/api/health" target="_blank" className="text-primary underline">/api/health</a></p>
                </CardContent>
              </Card>
            )}
          </motion.div>
        </div>
      </div>
      <Footer />
    </main>
  );
}
