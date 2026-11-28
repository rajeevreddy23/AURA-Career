'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import dynamic from 'next/dynamic';
import { Navbar } from '@/components/layout/Navbar';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { MOCK_COURSES, TEACHER_STYLES } from '@/lib/constants';
import { playAuraVoice, stopAllVoicePlayback } from '@/lib/ai/voice';
import { TEACHERS, getTeacher } from '@/lib/ai/teachers';
import { TEACHING_FORMATS } from '@/lib/ai/teacherStyles';
import { ArrowLeft, ChevronRight, Check, Sparkles, Volume2, MessageSquareText, Code2, PenLine } from 'lucide-react';

const PoseTeacher = dynamic(() => import('@/components/classroom/PoseTeacher'), { ssr: false });

function SelectTeacherInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseId = searchParams.get('courseId') || searchParams.get('course');
  const topic = searchParams.get('topic');
  const [selected, setSelected] = useState<string>('professor');
  const [speaking, setSpeaking] = useState(false);
  React.useEffect(() => () => stopAllVoicePlayback(), []);
  // Start on the teacher chosen last time (or in Settings)
  React.useEffect(() => { const t = localStorage.getItem('aura_teacher'); if (t && TEACHERS.some(x => x.id === t)) setSelected(t); }, []);

  const course = courseId ? MOCK_COURSES.find(c => c.id === courseId) : null;
  const teacher = getTeacher(selected);
  const fmt = TEACHING_FORMATS[teacher.id];
  const style = TEACHER_STYLES.find(s => s.id === selected);

  const pick = (id: string) => { stopAllVoicePlayback(); setSpeaking(false); setSelected(id); };
  const start = () => {
    stopAllVoicePlayback();
    localStorage.setItem('aura_teacher', selected);
    const p = new URLSearchParams();
    if (courseId) p.set('course', courseId);
    if (topic) p.set('topic', topic);
    p.set('teacher', selected);
    router.push(`/classroom?${p.toString()}`);
  };

  return (
    <main className="min-h-screen bg-background">
      <Navbar />
      <div className="relative overflow-hidden pt-20 pb-12">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(60%_60%_at_50%_0%,hsl(var(--primary)/0.14),transparent_70%)]" />
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <button onClick={() => router.back()} className="mb-6 mt-6 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back</button>

          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mb-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" />Choose your AI teacher</span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">Five teachers. <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text text-transparent dark:from-indigo-300 dark:via-violet-300 dark:to-fuchsia-300">Five ways of teaching.</span></h1>
            <p className="mx-auto mt-3 max-w-2xl text-base text-muted-foreground">
              {course ? `You're learning “${course.title}”. ` : topic ? `You want to learn “${topic}”. ` : ''}Each teacher explains on the smart board in a completely different format, so pick the one that clicks with you.
            </p>
          </motion.div>

          {/* Teachers */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {TEACHERS.map((t, i) => {
              const f = TEACHING_FORMATS[t.id];
              const on = selected === t.id;
              return (
                <motion.button
                  key={t.id} type="button" onClick={() => pick(t.id)} aria-pressed={on}
                  initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}
                  className={cn('group relative flex flex-col overflow-hidden rounded-3xl border-2 bg-card text-left transition-all duration-300', on ? 'border-primary shadow-xl shadow-primary/15 -translate-y-1' : 'border-border hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg')}
                >
                  <div className="relative h-72 overflow-hidden" style={{ background: `linear-gradient(180deg, ${t.color}22, ${t.color}0d 70%, transparent)` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/teachers/poses/${t.id}/idle.webp`} alt={`${t.name}, ${t.role}`} className="absolute inset-0 h-full w-full object-contain object-bottom px-2 pt-2 transition-transform duration-500 group-hover:scale-[1.04]" />
                    {on && <span className="absolute right-2.5 top-2.5 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground shadow"><Check className="h-3.5 w-3.5" /></span>}
                  </div>
                  <div className="space-y-1.5 p-3.5">
                    <div className="flex items-baseline justify-between gap-2"><h3 className="text-lg font-bold leading-none">{t.name}</h3><span className="text-[11px] font-semibold" style={{ color: t.color }}>{t.role}</span></div>
                    <p className="text-[12.5px] font-semibold text-foreground">{f.format}</p>
                    <p className="text-[12px] leading-5 text-muted-foreground">{f.blurb}</p>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Selected teacher preview */}
          <AnimatePresence mode="wait">
            <motion.section
              key={selected} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mt-8 grid gap-6 overflow-hidden rounded-[32px] border border-border bg-card p-5 shadow-sm sm:p-7 md:grid-cols-[260px_1fr]"
            >
              <div className="relative h-[360px] overflow-hidden rounded-3xl border border-border bg-gradient-to-b from-sky-50 to-violet-100/70 dark:from-slate-900 dark:to-indigo-950/70">
                <PoseTeacher key={selected} teacherStyle={selected} gesture={speaking ? 'explain' : 'idle'} state={speaking ? 'speaking' : 'idle'} className="absolute inset-0 top-3" />
              </div>
              <div className="flex flex-col justify-center gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: teacher.color }}>{teacher.role} · {fmt.format}</p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{teacher.name}</h2>
                  <p className="mt-2 text-[15px] leading-7 text-muted-foreground">{style?.description || teacher.approach}</p>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">How the board looks when {teacher.name} teaches</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {fmt.blurb.split(/\s*[→,]\s*/).filter(Boolean).map((step, i, a) => (
                      <React.Fragment key={step}>
                        <span className="rounded-xl border border-border bg-muted/50 px-3 py-1.5 text-[12.5px] font-medium">{step}</span>
                        {i < a.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                <div className="grid gap-2 text-[13px] text-muted-foreground sm:grid-cols-3">
                  <span className="flex items-center gap-2"><MessageSquareText className="h-4 w-4 text-primary" />Answers every question like ChatGPT</span>
                  <span className="flex items-center gap-2"><Code2 className="h-4 w-4 text-primary" />Writes runnable code on the board</span>
                  <span className="flex items-center gap-2"><PenLine className="h-4 w-4 text-primary" />Explains aloud, point by point</span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => playAuraVoice({ teacherId: selected, text: `Hi, I'm ${teacher.name}. ${teacher.approach} Let's learn together.`, onStart: () => setSpeaking(true), onEnd: () => setSpeaking(false) })}
                    className="flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-medium transition hover:bg-accent"
                  ><Volume2 className="h-4 w-4 text-primary" />Hear {teacher.name}&apos;s voice</button>
                  <Button variant="primary" size="lg" onClick={start} className="group px-7">
                    Start class with {teacher.name}<ChevronRight className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Button>
                </div>
              </div>
            </motion.section>
          </AnimatePresence>
        </div>
      </div>
    </main>
  );
}

export default function SelectTeacherPage() {
  return <Suspense fallback={null}><SelectTeacherInner /></Suspense>;
}
