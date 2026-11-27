'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Mic, Pencil, MousePointer2, Brain, Hand, Sparkles, MessageSquare } from 'lucide-react';
import type { TeacherProfile } from '@/lib/ai/teachers';
import type { TeachingFormat } from '@/lib/ai/teacherStyles';
import type { Avatar3DGesture, Avatar3DState } from '../avatarTypes';

const ExactTeacher3D = dynamic(() => import('../Teacher3DModel'), { ssr: false, loading: () => <div className="h-full w-full animate-pulse rounded-3xl bg-muted/40" /> });

interface Props {
  teacher: TeacherProfile;
  format: TeachingFormat;
  gesture: Avatar3DGesture;
  state: Avatar3DState;
  action: string;
  caption: string;
  className?: string;
}

const ACTION_ICON: Record<Avatar3DGesture, React.ReactNode> = {
  idle: <MessageSquare className="h-3.5 w-3.5" />, explain: <Mic className="h-3.5 w-3.5" />, point: <MousePointer2 className="h-3.5 w-3.5" />,
  write: <Pencil className="h-3.5 w-3.5" />, count: <Hand className="h-3.5 w-3.5" />, think: <Brain className="h-3.5 w-3.5" />,
  wave: <Hand className="h-3.5 w-3.5" />, listen: <MessageSquare className="h-3.5 w-3.5" />, celebrate: <Sparkles className="h-3.5 w-3.5" />,
};

/** The classroom floor: the full-body teacher standing beside the smart board. */
export default function TeacherStage({ teacher, format, gesture, state, action, caption, className = '' }: Props) {
  const speaking = state === 'speaking';
  const [photo, setPhoto] = useState(false);
  useEffect(() => { setPhoto(localStorage.getItem('aura_avatar_mode') === 'photo'); }, []);
  const toggleLook = () => {
    const next = photo ? 'rig' : 'photo';
    localStorage.setItem('aura_avatar_mode', next); setPhoto(next === 'photo');
    window.dispatchEvent(new Event('aura:avatar-mode'));
  };
  return (
    <div className={`relative isolate overflow-hidden rounded-[28px] border border-border bg-gradient-to-b from-sky-50 via-indigo-50/70 to-violet-100/70 shadow-sm dark:from-slate-900 dark:via-indigo-950/60 dark:to-slate-950 ${className}`}>
      {/* classroom wall */}
      <div aria-hidden className="absolute inset-0 -z-10 opacity-70 [background-image:linear-gradient(to_right,rgba(99,102,241,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(99,102,241,0.07)_1px,transparent_1px)] [background-size:32px_32px]" />
      <div aria-hidden className="absolute -right-10 top-6 -z-10 h-40 w-40 rounded-full blur-3xl" style={{ background: `${teacher.color}33` }} />
      {/* floor */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[16%] bg-gradient-to-b from-transparent to-indigo-200/60 dark:to-black/50" />

      {/* name plate */}
      <div className="absolute left-3 top-3 z-10 hidden lg:flex items-center gap-2 rounded-2xl border border-border bg-card/90 px-3 py-1.5 shadow-sm backdrop-blur">
        <span className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-white" style={{ background: `color-mix(in srgb, ${teacher.color} 80%, #000)` }}>{teacher.initial}</span>
        <div className="leading-tight">
          <p className="text-[13px] font-semibold text-foreground">{teacher.name}</p>
          <p className="text-[10.5px] text-muted-foreground">{teacher.role} · {format.format}</p>
        </div>
      </div>
      <div className="absolute right-3 top-3 z-10 hidden items-center gap-1.5 rounded-full border border-border bg-card/90 px-2.5 py-1 text-[10.5px] font-semibold text-foreground backdrop-blur">
        <span className={`h-2 w-2 rounded-full ${speaking ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground/50'}`} />{speaking ? 'Speaking' : state === 'thinking' ? 'Thinking' : 'Live'}
      </div>

      <ExactTeacher3D key={teacher.id} teacherStyle={teacher.id} framing="full" gesture={gesture} state={state} boardSide="left" className="h-full min-h-[340px] w-full" />

      <button onClick={toggleLook} className="absolute bottom-3 right-3 z-20 hidden rounded-full border border-border bg-card/90 px-2.5 py-1 text-[10.5px] font-semibold text-foreground backdrop-blur transition hover:bg-accent lg:block" title="Switch between the moving 3D body and the photo teacher">{photo ? 'Photo' : '3D body'} ⇄</button>

      {/* what the teacher is doing, matched to the board */}
      {action && (
        <div className="absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-2 px-3">
          {caption && (
            <p className="max-w-[94%] rounded-2xl border border-border bg-card/95 px-3.5 py-2 text-center text-[12.5px] leading-5 text-foreground shadow-md backdrop-blur">{caption}</p>
          )}
          <span className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white shadow" style={{ background: `color-mix(in srgb, ${teacher.color} 78%, #000)` }}>
            {ACTION_ICON[gesture]}{action}
          </span>
        </div>
      )}
    </div>
  );
}
