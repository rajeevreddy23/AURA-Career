'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, ReferenceLine, Cell } from 'recharts';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { PremiumShell } from '@/components/layout/PremiumShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { MOCK_COURSES } from '@/lib/constants';
import { getCourseSyllabus } from '@/lib/constants/syllabi';
import { getTeacher, TEACHERS } from '@/lib/ai/teachers';
import {
  getUserStats, getUserEnrollments, getUserCertificates, getActivityLedger, getRecentStudyMinutes, dayKey,
  saveUserEnrollment, type UserDynamicStats, type UserEnrollment, type UserCertificate, type UserActivityLedger, type ActivityEntry,
} from '@/lib/utils/userData';
import {
  BookOpen, Clock, Flame, Trophy, Zap, Play, ArrowRight, GraduationCap, Award, Compass, FileText, Map,
  Sparkles, Plus, Target, Brain, MessageCircle, Briefcase, PenLine, CheckCircle2, Users, Settings, Bell,
} from 'lucide-react';
import toast from 'react-hot-toast';

const ACTIVITY_ICON: Record<string, { icon: React.ElementType; color: string }> = {
  lesson: { icon: CheckCircle2, color: 'text-emerald-500 bg-emerald-500/10' },
  question: { icon: MessageCircle, color: 'text-sky-500 bg-sky-500/10' },
  quiz: { icon: Brain, color: 'text-violet-500 bg-violet-500/10' },
  resume: { icon: FileText, color: 'text-pink-500 bg-pink-500/10' },
  enroll: { icon: BookOpen, color: 'text-blue-500 bg-blue-500/10' },
  certificate: { icon: Award, color: 'text-amber-500 bg-amber-500/10' },
  study: { icon: GraduationCap, color: 'text-indigo-500 bg-indigo-500/10' },
  'cover-letter': { icon: PenLine, color: 'text-teal-500 bg-teal-500/10' },
  jobs: { icon: Briefcase, color: 'text-cyan-500 bg-cyan-500/10' },
};

function timeAgo(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
}

function fmtMinutes(min: number) {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

const GOALS = [15, 30, 45, 60];

export default function DashboardPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const uid = user?.uid || 'guest';
  // formatted after mount: the server and the browser format dates differently, which broke hydration
  const [todayLabel, setTodayLabel] = useState('');
  useEffect(() => { setTodayLabel(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })); }, []);

  const [stats, setStats] = useState<UserDynamicStats>({ enrolledCount: 0, inProgressCount: 0, completedCount: 0, studyHours: 0, xpPoints: 0, level: 1, dailyStreak: 0 });
  const [enrollments, setEnrollments] = useState<UserEnrollment[]>([]);
  const [certs, setCerts] = useState<UserCertificate[]>([]);
  const [ledger, setLedger] = useState<UserActivityLedger | null>(null);
  const [week, setWeek] = useState<{ day: string; label: string; minutes: number }[]>([]);
  const [goal, setGoal] = useState(30);
  const [teacherId, setTeacherId] = useState('professor');
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    if (authLoading) return; // wait for sign-in, so guest numbers don't flash before the real ones
    setStats(getUserStats(uid));
    setEnrollments(Object.values(getUserEnrollments(uid)).sort((a, b) => new Date(b.lastActive || b.enrolledAt).getTime() - new Date(a.lastActive || a.enrolledAt).getTime()));
    setCerts(getUserCertificates(uid));
    setLedger(getActivityLedger(uid));
    setWeek(getRecentStudyMinutes(7, uid));
    const g = Number(localStorage.getItem(`aura_user_${uid}_daily_goal`));
    if (GOALS.includes(g)) setGoal(g);
    const t = localStorage.getItem('aura_teacher');
    if (t && TEACHERS.some(x => x.id === t)) setTeacherId(t);
    setReady(true);
  }, [uid, authLoading]);

  useEffect(() => {
    refresh();
    const onFocus = () => document.visibilityState === 'visible' && refresh();
    window.addEventListener('aura:activity', refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', onFocus);
    const id = window.setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('aura:activity', refresh);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', onFocus);
      window.clearInterval(id);
    };
  }, [refresh]);

  const teacher = getTeacher(teacherId);
  const name = user?.displayName || profile?.displayName || user?.email?.split('@')[0] || 'Learner';
  const todayMinutes = Math.round((ledger?.daily[dayKey()] || 0) / 60);
  const goalPct = Math.min(100, Math.round((todayMinutes / goal) * 100));
  const levelFloor = (stats.level - 1) * 1000;
  const levelPct = Math.round(((stats.xpPoints - levelFloor) / 1000) * 100);
  const quizAvg = useMemo(() => {
    const q = ledger?.quizzes || [];
    if (!q.length) return null;
    return Math.round((q.reduce((s, x) => s + x.score / Math.max(1, x.total), 0) / q.length) * 100);
  }, [ledger]);
  const weekTotal = week.reduce((s, d) => s + d.minutes, 0);

  const continueList = enrollments.map(e => {
    const course = MOCK_COURSES.find(c => c.id === e.courseId);
    const syl = getCourseSyllabus(e.courseId, (e.level as any) || 'beginner');
    const mod = syl.modules[e.currentModuleIndex] || syl.modules[0];
    const slide = mod?.slides[e.currentSlideIndex] || mod?.slides[0];
    return { e, course, title: course?.title || e.courseTitle, moduleTitle: mod?.moduleTitle, lessonTitle: slide?.title };
  });

  const enroll = (course: (typeof MOCK_COURSES)[number]) => {
    saveUserEnrollment(course.id, { courseId: course.id, courseTitle: course.title, level: 'beginner', enrolledAt: new Date().toISOString(), currentModuleIndex: 0, currentSlideIndex: 0, progress: 0 }, uid);
    toast.success(`Enrolled in ${course.title}`);
    router.push(`/select-teacher?course=${course.id}`);
  };
  const setDailyGoal = (g: number) => { setGoal(g); localStorage.setItem(`aura_user_${uid}_daily_goal`, String(g)); };

  const enrolledIds = new Set(enrollments.map(e => e.courseId));
  const recommendations = MOCK_COURSES.filter(c => !enrolledIds.has(c.id)).slice(0, 3);

  const statCards = [
    { icon: Clock, label: 'Study time', value: fmtMinutes(Math.round(stats.studyHours * 60)), sub: `${fmtMinutes(todayMinutes)} today`, color: 'from-violet-500 to-indigo-500' },
    { icon: Flame, label: 'Day streak', value: `${stats.dailyStreak} ${stats.dailyStreak === 1 ? 'day' : 'days'}`, sub: stats.dailyStreak ? 'Keep it going!' : 'Study today to start', color: 'from-amber-400 to-orange-500' },
    { icon: Zap, label: `Level ${stats.level}`, value: `${stats.xpPoints.toLocaleString()} XP`, sub: `${1000 - (stats.xpPoints - levelFloor)} XP to level ${stats.level + 1}`, color: 'from-fuchsia-500 to-violet-500' },
    { icon: Trophy, label: 'Courses', value: `${stats.completedCount}/${stats.enrolledCount}`, sub: `${ledger?.lessonsCompleted || 0} lessons completed`, color: 'from-emerald-400 to-teal-500' },
  ];

  const quickActions = [
    { icon: GraduationCap, label: 'AI Teacher', path: '/select-teacher' },
    { icon: FileText, label: 'Resume Hub', path: '/resume-hub' },
    { icon: Compass, label: 'Courses', path: '/courses' },
    { icon: Map, label: 'Roadmap', path: '/roadmap' },
    { icon: Award, label: 'Certificates', path: '/certificates' },
    { icon: Users, label: 'Community', path: '/community' },
    { icon: Bell, label: 'Alerts', path: '/notifications' },
    { icon: Settings, label: 'Settings', path: '/settings' },
  ];

  return (
    <PremiumShell>
      <Navbar />
      <div className="pt-20 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Welcome */}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4">
              <Avatar src={profile?.photoURL || user?.photoURL || undefined} fallback={name} size="xl" />
              <div>
                <p className="premium-eyebrow mb-1">{todayLabel || '\u00a0'}</p>
                <h1 className="text-3xl font-semibold tracking-tight lg:text-4xl"><span className="text-silk">{user ? 'Welcome back, ' : 'Welcome, '}</span><span className="text-gold">{name}</span></h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {todayMinutes >= goal ? `Daily goal reached — ${fmtMinutes(todayMinutes)} studied today 🎉` : `${fmtMinutes(Math.max(0, goal - todayMinutes))} left to hit today's ${goal}-minute goal.`}
                </p>
              </div>
            </div>
            <div className="premium-card premium-card-glow w-full max-w-sm p-5">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 font-semibold"><span className="grid h-7 w-7 place-items-center rounded-lg bg-gold text-gold-fg"><Zap className="h-4 w-4" /></span><span className="text-gold text-base">Level {stats.level}</span></span>
                <span className="font-medium text-slate-300">{stats.xpPoints.toLocaleString()} XP</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gold transition-all duration-700" style={{ width: `${levelPct}%` }} /></div>
              <p className="mt-1.5 text-xs text-muted-foreground">Earn XP by studying, finishing lessons, asking questions, quizzes and resume work.</p>
            </div>
          </motion.div>

          {/* Stats */}
          <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {statCards.map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
                <Card className="premium-card">
                  <CardContent className="py-5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{s.label}</p>
                      <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${s.color} text-white shadow-md`}><s.icon className="h-4.5 w-4.5 h-[18px] w-[18px]" /></div>
                    </div>
                    <p className="mt-3 truncate text-[28px] font-semibold leading-none tracking-tight text-silk">{ready ? s.value : '—'}</p>
                    <p className="mt-2 truncate text-xs text-muted-foreground">{s.sub}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          <div className="grid gap-8 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {/* Continue learning */}
              <Card className="premium-card">
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base font-semibold tracking-tight">Continue learning</CardTitle>
                  <Link href="/courses"><Button variant="ghost" size="sm" rightIcon={<ArrowRight className="h-3 w-3" />}>All courses</Button></Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {continueList.length === 0 ? (
                    <div className="space-y-4 rounded-2xl border border-dashed border-border p-6 text-center">
                      <BookOpen className="mx-auto h-8 w-8 text-primary" />
                      <div>
                        <h4 className="font-bold">No courses yet</h4>
                        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">Pick a course and your AI teacher will start a live class on the smart board.</p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2">
                        {MOCK_COURSES.slice(0, 3).map(c => (
                          <button key={c.id} onClick={() => enroll(c)} className="flex items-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-300/20"><Plus className="h-3.5 w-3.5" />{c.title}</button>
                        ))}
                      </div>
                    </div>
                  ) : continueList.map(({ e, title, moduleTitle, lessonTitle }, i) => (
                    <motion.div key={e.courseId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                      className="group flex flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4 transition hover:border-primary/40 hover:bg-accent sm:flex-row sm:items-center">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/25 to-fuchsia-500/20 ring-1 ring-white/10"><BookOpen className="h-5 w-5 text-indigo-700 dark:text-indigo-300" /></div>
                      <div className="min-w-0 flex-1">
                        <h4 className="truncate font-semibold tracking-tight group-hover:text-amber-200">{title}</h4>
                        <p className="truncate text-xs text-muted-foreground">{e.progress >= 100 ? 'Completed' : `Next: ${lessonTitle || moduleTitle || 'First lesson'}`}</p>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-400" style={{ width: `${e.progress}%` }} /></div>
                          <span className="text-xs font-medium">{e.progress}%</span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{e.level?.toUpperCase()} · last studied {e.lastActive ? timeAgo(e.lastActive) : 'not yet'}</p>
                      </div>
                      <Button size="sm" className="shrink-0 rounded-xl bg-gold font-semibold text-gold-fg hover:brightness-110" onClick={() => router.push(`/classroom?courseId=${e.courseId}&level=${e.level}&teacher=${teacherId}`)}>
                        <Play className="mr-2 h-4 w-4" />{e.progress >= 100 ? 'Review' : e.progress > 0 ? 'Resume class' : 'Start class'}
                      </Button>
                    </motion.div>
                  ))}
                </CardContent>
              </Card>

              {/* Weekly study chart */}
              <Card className="premium-card">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-semibold tracking-tight">This week</CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">{fmtMinutes(weekTotal)} studied in the last 7 days · goal {goal} min/day</p>
                  </div>
                  <div className="flex gap-1" role="group" aria-label="Daily goal">
                    {GOALS.map(g => (
                      <button key={g} onClick={() => setDailyGoal(g)} aria-pressed={goal === g} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${goal === g ? 'bg-gold text-gold-fg' : 'bg-muted text-muted-foreground hover:text-foreground'}`}>{g}m</button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={week} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                        <defs>
                          <linearGradient id="barViolet" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a5b4fc" /><stop offset="100%" stopColor="#6366f1" stopOpacity={0.55} /></linearGradient>
                          <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fde68a" /><stop offset="100%" stopColor="#d99a1e" stopOpacity={0.7} /></linearGradient>
                        </defs>
                        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: 'hsl(var(--muted-foreground))' }} />
                        <YAxis tickLine={false} axisLine={false} fontSize={11} allowDecimals={false} tick={{ fill: 'hsl(var(--muted-foreground))' }} />
                        <Tooltip cursor={{ fill: 'rgba(127,127,160,0.10)' }} formatter={(v: number) => [`${v} min`, 'Studied']} contentStyle={{ borderRadius: 12, fontSize: 12, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }} />
                        <ReferenceLine y={goal} stroke="#f5c542" strokeOpacity={0.6} strokeDasharray="4 4" />
                        <Bar dataKey="minutes" radius={[8, 8, 2, 2]} maxBarSize={34}>
                          {week.map(d => <Cell key={d.day} fill={d.minutes >= goal ? 'url(#barGold)' : 'url(#barViolet)'} fillOpacity={d.day === dayKey() || d.minutes >= goal ? 1 : 0.7} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {weekTotal === 0 && <p className="mt-2 text-center text-xs text-muted-foreground">Join a live class. Your study time is tracked automatically while the class is open.</p>}
                </CardContent>
              </Card>

              {/* Teacher + recommendations */}
              <div className="grid gap-6 md:grid-cols-2">
                <Card className="premium-card">
                  <CardHeader><CardTitle className="text-base font-semibold tracking-tight">Your AI teacher</CardTitle></CardHeader>
                  <CardContent className="flex items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/teachers/exact/${teacher.id}-face.webp`} alt={teacher.name} className="h-16 w-16 rounded-full object-cover ring-2" style={{ ['--tw-ring-color' as any]: teacher.color, background: `${teacher.color}22` }} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{teacher.name} <span className="text-xs font-normal text-muted-foreground">· {teacher.role}</span></p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{teacher.approach}</p>
                      <div className="mt-2 flex gap-2">
                        <Link href={`/select-teacher${enrollments[0] ? `?course=${enrollments[0].courseId}` : ''}`} className="text-xs font-semibold text-primary hover:underline">Change teacher</Link>
                        <span className="text-xs text-muted-foreground">· {ledger?.questionsAsked || 0} questions asked</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card className="premium-card">
                  <CardHeader><CardTitle className="flex items-center gap-2 text-base font-semibold tracking-tight"><Sparkles className="h-4 w-4 text-primary" />Recommended</CardTitle></CardHeader>
                  <CardContent className="space-y-2">
                    {recommendations.map(r => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-white/[0.025] px-3 py-2.5">
                        <div className="min-w-0"><p className="truncate text-sm font-medium">{r.title}</p><p className="text-[11px] text-muted-foreground">{r.category} · {r.level}</p></div>
                        <Button size="sm" variant="secondary" onClick={() => enroll(r)} className="rounded-xl border border-amber-300/30 bg-transparent text-amber-700 dark:text-amber-300 hover:bg-amber-300/10">Enroll</Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Daily goal ring */}
              <Card className="premium-card">
                <CardHeader><CardTitle className="flex items-center gap-2 text-base font-semibold tracking-tight"><Target className="h-4 w-4 text-amber-500" />Today&apos;s goal</CardTitle></CardHeader>
                <CardContent className="flex items-center gap-5">
                  <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90" aria-hidden>
                    <defs><linearGradient id="ringGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#fde68a" /><stop offset="100%" stopColor="#d99a1e" /></linearGradient></defs>
                    <circle cx="40" cy="40" r="34" fill="none" strokeWidth="7" stroke="rgba(127,127,160,0.18)" />
                    <circle cx="40" cy="40" r="34" fill="none" strokeWidth="7" strokeLinecap="round" stroke={goalPct >= 100 ? '#34d399' : 'url(#ringGold)'}
                      strokeDasharray={2 * Math.PI * 34} strokeDashoffset={2 * Math.PI * 34 * (1 - goalPct / 100)} style={{ transition: 'stroke-dashoffset .6s' }} />
                  </svg>
                  <div>
                    <p className="text-3xl font-semibold tracking-tight text-silk">{todayMinutes}<span className="text-sm font-normal text-muted-foreground"> / {goal} min</span></p>
                    <p className="text-xs text-muted-foreground">{goalPct >= 100 ? 'Goal complete!' : `${goalPct}% done`}</p>
                    <Link href={continueList[0] ? `/classroom?courseId=${continueList[0].e.courseId}&teacher=${teacherId}` : '/select-teacher'} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Study now <ArrowRight className="h-3 w-3" /></Link>
                  </div>
                </CardContent>
              </Card>

              {/* Resume score */}
              <Card className="premium-card">
                <CardHeader><CardTitle className="flex items-center gap-2 text-base font-semibold tracking-tight"><FileText className="h-4 w-4 text-amber-700 dark:text-amber-300" />Resume ATS score</CardTitle></CardHeader>
                <CardContent>
                  {ledger?.resume ? (
                    <div>
                      <div className="flex items-end gap-2">
                        <span className="text-5xl font-semibold tracking-tight text-gold">{ledger.resume.score}</span>
                        <span className="mb-1 text-sm text-muted-foreground">/ 100</span>
                        {ledger.resume.history.length > 1 && (() => {
                          const h = ledger.resume!.history; const diff = h[h.length - 1].score - h[h.length - 2].score;
                          return <span className={`mb-1 ml-auto text-xs font-semibold ${diff >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{diff >= 0 ? '▲' : '▼'} {Math.abs(diff)} vs last</span>;
                        })()}
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400" style={{ width: `${ledger.resume.score}%` }} /></div>
                      <p className="mt-2 text-xs text-muted-foreground">Analyzed {timeAgo(ledger.resume.at)}{ledger.resume.label ? ` for ${ledger.resume.label}` : ''}</p>
                      <Link href="/resume-hub" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Improve it in Resume Hub <ArrowRight className="h-3 w-3" /></Link>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm text-muted-foreground">Upload your resume to get an ATS score, missing keywords and live job matches.</p>
                      <Link href="/resume-hub"><Button size="sm" className="mt-3 rounded-xl bg-gold font-semibold text-gold-fg hover:brightness-110">Analyze my resume</Button></Link>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Quiz + certificates */}
              <div className="grid grid-cols-2 gap-4">
                <Card className="premium-card"><CardContent className="py-4">
                  <Brain className="h-5 w-5 text-violet-500" />
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-silk">{quizAvg === null ? '—' : `${quizAvg}%`}</p>
                  <p className="text-[11px] text-muted-foreground">Quiz average · {ledger?.quizzes.length || 0} taken</p>
                </CardContent></Card>
                <Link href="/certificates"><Card className="premium-card h-full transition hover:-translate-y-0.5"><CardContent className="py-4">
                  <Award className="h-5 w-5 text-amber-500" />
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-silk">{certs.length}</p>
                  <p className="text-[11px] text-muted-foreground">Certificates earned</p>
                </CardContent></Card></Link>
              </div>

              {/* Activity */}
              <Card className="premium-card">
                <CardHeader><CardTitle className="text-base font-semibold tracking-tight">Recent activity</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {(ledger?.log || []).slice(0, 8).map((a: ActivityEntry) => {
                    const meta = ACTIVITY_ICON[a.type] || ACTIVITY_ICON.study;
                    return (
                      <div key={a.id} className="flex items-start gap-3">
                        <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.color}`}><meta.icon className="h-4 w-4" /></div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-medium">{a.title}</p>
                          <p className="text-[11px] text-muted-foreground">{a.detail ? `${a.detail} · ` : ''}{timeAgo(a.at)}</p>
                        </div>
                        {!!a.xp && <span className="shrink-0 text-[11px] font-semibold text-primary">+{a.xp} XP</span>}
                      </div>
                    );
                  })}
                  {ready && !(ledger?.log || []).length && (
                    <p className="text-sm text-muted-foreground">Your lessons, questions, quizzes and resume work will show up here.</p>
                  )}
                </CardContent>
              </Card>

              {/* Quick actions */}
              <Card className="premium-card">
                <CardHeader><CardTitle className="text-base font-semibold tracking-tight">Quick actions</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-4 gap-2">
                  {quickActions.map(a => (
                    <Link key={a.path} href={a.path} className="flex flex-col items-center gap-1.5 rounded-2xl border border-transparent p-2.5 text-center transition hover:border-border hover:bg-accent">
                      <a.icon className="h-5 w-5 text-indigo-700 dark:text-indigo-300" />
                      <span className="text-[10px] font-medium leading-tight">{a.label}</span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </PremiumShell>
  );
}
