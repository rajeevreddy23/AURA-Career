'use client';

/**
 * The live teacher: real character-sheet poses (explaining, pointing, writing, thinking, counting…)
 * switched to match what is on the board, with crossfades, breathing/weight-shift body motion,
 * talking bob and voice-driven lip-sync on each pose's mouth.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSpeechFrame } from '@/lib/ai/voice';
import { GESTURE_POSES, HALF_BODY, POSES, poseSrc } from '@/lib/classroom/poses';
import type { Avatar3DGesture, Avatar3DState } from './avatarTypes';

interface Props {
  teacherStyle: string;
  gesture?: Avatar3DGesture;
  state?: Avatar3DState;
  className?: string;
  /** kept for API compatibility */
  boardSide?: 'left' | 'right';
  framing?: 'full' | 'half';
  /** fixed pose + mouth opening, for previews */
  forcePose?: string;
  forceMouth?: number;
}

const TEACHERS = ['professor', 'friend', 'simplifier', 'coach', 'expert'];

export default function PoseTeacher({ teacherStyle, gesture = 'idle', state = 'idle', className = '', forcePose, forceMouth }: Props) {
  const t = TEACHERS.find(x => teacherStyle.includes(x)) || 'professor';
  const poses = POSES[t];
  const map = GESTURE_POSES[t];

  // choose the pose; while talking for a long time, vary between the gesture's poses
  const [variant, setVariant] = useState(0);
  useEffect(() => { setVariant(v => v + 1); }, [gesture]);
  useEffect(() => {
    if (state !== 'speaking') return;
    const id = window.setInterval(() => setVariant(v => v + 1), 3400);
    return () => window.clearInterval(id);
  }, [state, gesture]);
  const list = map[gesture] || map.idle;
  const pose = forcePose || list[variant % list.length];

  // two-layer crossfade
  const [layers, setLayers] = useState<{ a: string; b: string | null; showB: boolean }>({ a: pose, b: null, showB: false });
  useEffect(() => {
    setLayers(l => {
      const cur = l.showB ? l.b : l.a;
      if (cur === pose) return l;
      return l.showB ? { a: pose, b: l.b, showB: false } : { a: l.a, b: pose, showB: true };
    });
  }, [pose]);
  useEffect(() => { setLayers({ a: pose, b: null, showB: false }); }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  // preload this teacher's poses
  useEffect(() => { Object.keys(poses).forEach(p => { const i = new Image(); i.src = poseSrc(t, p); }); }, [t, poses]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const mouthRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const live = useRef<{ state: Avatar3DState; gesture: Avatar3DGesture; forceMouth?: number }>({ state, gesture, forceMouth });
  live.current = { state, gesture, forceMouth };

  useEffect(() => {
    let raf = 0, open = 0, bob = 0;
    const t0 = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const time = (performance.now() - t0) / 1000;
      const { state: st, gesture: g, forceMouth: fm } = live.current;
      const sf = getSpeechFrame();
      const target = fm !== undefined ? fm : st === 'speaking' && sf?.active ? Math.max(0, Math.min(1, sf.mouth)) : 0;
      open += (target - open) * 0.45;
      bob += ((st === 'speaking' ? open : 0) - bob) * 0.2;
      const talking = st === 'speaking';
      const sway = Math.sin(time * 0.9) * (talking ? 0.9 : 0.45) + (g === 'think' ? 0.6 : 0);
      const breathe = 1 + Math.sin(time * 1.7) * 0.006;
      const shift = Math.sin(time * 0.45) * (talking ? 3 : 1.5);
      if (bodyRef.current) bodyRef.current.style.transform = `translateX(${shift}px) translateY(${-bob * 3}px) rotate(${sway}deg) scaleY(${breathe})`;
      for (const el of Object.values(mouthRefs.current)) {
        if (!el) continue;
        const rounded = sf?.rounded ?? 0;
        el.style.opacity = open > 0.06 ? '1' : '0';
        el.style.transform = `translate(-50%, -38%) scaleX(${1 - rounded * 0.3 - open * 0.08}) scaleY(${0.1 + open * 0.78})`;
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const half = HALF_BODY[t];
  const layer = (p: string | null, visible: boolean, key: string) => {
    if (!p) return null;
    const info = poses[p];
    const a = info?.a || 0.35;
    // the pose box must keep the image's exact aspect, so the mouth (in %) lands on the face
    let h = box.h * (half ? 0.82 : 0.97), w = h * a;
    if (w > box.w * 0.98) { w = box.w * 0.98; h = w / a; }
    if (!box.w) return null;
    return (
      <div key={key} className="absolute bottom-0 left-1/2 transition-[opacity,transform] duration-300 ease-out"
        style={{ width: w, height: h, opacity: visible ? 1 : 0, transform: `translateX(-50%) scale(${visible ? 1 : 0.985})` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={poseSrc(t, p)} alt="" draggable={false} className="h-full w-full select-none object-fill" />
        {info?.m && (
          <div ref={el => { mouthRefs.current[key] = el; }} aria-hidden
            className="pointer-events-none absolute"
            style={{
              left: `${info.m[0] * 100}%`, top: `${info.m[1] * 100}%`, width: `${info.m[2] * 52}%`, aspectRatio: '1.9',
              borderRadius: '45% 45% 55% 55% / 35% 35% 65% 65%',
              background: 'radial-gradient(ellipse at 50% 30%, #f8f1ee 0 14%, #8a3436 15%, #561a1c 58%, #341010 100%)',
              boxShadow: '0 0 0 1.5px rgba(196,104,104,0.85), 0 0 3px 1px rgba(120,40,40,0.35)',
              opacity: 0, transformOrigin: '50% 38%',
            }} />
        )}
      </div>
    );
  };

  return (
    <div ref={boxRef} className={`${/\babsolute\b/.test(className) ? "" : "relative "}overflow-hidden ${className}`}>
      <div aria-hidden className="absolute bottom-[1.5%] left-1/2 h-[3%] w-[46%] -translate-x-1/2 rounded-[50%] bg-black/15 blur-md" />
      <div ref={bodyRef} className="absolute inset-0 origin-bottom will-change-transform">
        {layer(layers.a, !layers.showB, 'a')}
        {layer(layers.b, layers.showB, 'b')}
      </div>
    </div>
  );
}
