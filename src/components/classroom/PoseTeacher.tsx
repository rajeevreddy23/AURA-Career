'use client';

/**
 * The live teacher: real character-sheet poses (explaining, pointing, writing, thinking, counting…)
 * switched to match what is on the board, with crossfades, breathing/weight-shift body motion,
 * talking bob and voice-driven lip-sync on each pose's mouth.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSpeechFrame } from '@/lib/ai/voice';
import { ACTIONS, actionFor, bodyPose, step, type Playhead, type Pose } from '@/lib/classroom/lipsync';
import { MOUTH_OPEN } from '@/lib/classroom/mouth-open';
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

/* Real motion: frame sequences cut from the teacher videos (hands, arms and legs move between frames).
 * Keyed by teacher id. The mouth in each frame is the artwork's own; see lib/classroom/lipsync. */
const FRAME_SET: Record<string, { dir: string; n: number; a: number }> = {
  professor: { dir: 'pravalika', n: 80, a: 360 / 576 },
  expert: { dir: 'rajeev', n: 80, a: 310 / 565 },
  simplifier: { dir: 'srihita', n: 80, a: 315 / 542 },
  coach: { dir: 'madhu', n: 80, a: 293 / 558 },
  friend: { dir: 'navya', n: 80, a: 351 / 605 },
};


/* ---------- WebGL mesh-warp: the pose image is drawn on a grid so arms/hands, head and jaw can move smoothly ---------- */
const VERT = `
attribute vec2 a_uv;
uniform float u_a, u_cx, u_pad, u_amp, u_open, u_talk, u_ph, u_ph2, u_head, u_leg;
uniform vec2 u_mouth;
varying vec2 v_uv;
void main(){
  vec2 uv=a_uv;
  float xh=(uv.x-u_cx)*u_a;
  float side=xh<0.0?-1.0:1.0;
  float ax=abs(xh);
  float w=smoothstep(0.095,0.19,ax)*smoothstep(0.0,0.09,uv.y)*(1.0-smoothstep(0.60,0.70,uv.y));
  float far=smoothstep(0.10,0.32,ax);
  float ph=side>0.0?u_ph:u_ph2;
  float lift=0.55*sin(ph)+0.45*sin(ph*1.63+1.1);
  vec2 d=vec2(0.0);
  d.y-=u_amp*w*(0.35+0.65*far)*(lift*0.5+0.12);
  d.x+=side*u_amp*0.30*w*far*sin(ph*1.3+0.6);
  float head=(1.0-smoothstep(0.095,0.15,uv.y))*(1.0-smoothstep(0.07,0.12,ax));
  d.y+=head*u_head*0.0035;
  d.x+=head*u_head*0.0022*(1.0-uv.y*6.0);
  // legs: hips sway, feet step alternately (feet stay planted at the bottom)
  float legZone=smoothstep(0.56,0.64,uv.y)*(1.0-smoothstep(0.92,0.99,uv.y));
  d.x+=legZone*u_leg*0.55*sin(u_ph*0.5);
  float footZone=smoothstep(0.80,0.88,uv.y)*(1.0-smoothstep(0.97,1.0,uv.y));
  float st=side>0.0?max(0.0,sin(u_ph)):max(0.0,sin(u_ph2));
  d.y-=footZone*st*u_leg*0.9*smoothstep(0.02,0.08,ax);
  vec2 q=uv-u_mouth; q.x*=u_a;
  float g=exp(-dot(q,q)/(2.0*0.017*0.017));
  d.y+=g*u_open*0.0055;
  vec2 pos=uv+vec2(d.x/u_a,d.y);
  pos=(pos+u_pad)/(1.0+2.0*u_pad);
  gl_Position=vec4(pos.x*2.0-1.0,1.0-pos.y*2.0,0.0,1.0);
  v_uv=uv;
}`;
const FRAG = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
void main(){ gl_FragColor=texture2D(u_tex,v_uv); }`;

interface WarpParams { amp: number; open: number; talk: number; ph: number; ph2: number; head: number; leg: number }
interface Warp { draw: (p: WarpParams) => void; dispose: () => void }

function createWarp(canvas: HTMLCanvasElement, src: string, a: number, m: [number, number, number] | undefined, pad: number): Warp | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const sh = (type: number, code: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, code); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.warn('shader', gl.getShaderInfoLog(o)); return null; } return o; };
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!; gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('link', gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  // grid mesh
  const NX = 64, NY = Math.min(220, Math.round(64 / Math.max(0.2, a)));
  const uv: number[] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) uv.push(i / NX, j / NY);
  const idx: number[] = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * (NX + 1) + i; idx.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); }
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a_uv'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const u = { a: U('u_a'), cx: U('u_cx'), pad: U('u_pad'), amp: U('u_amp'), open: U('u_open'), talk: U('u_talk'), ph: U('u_ph'), ph2: U('u_ph2'), head: U('u_head'), leg: U('u_leg'), mouth: U('u_mouth') };
  gl.uniform1f(u.a, a); gl.uniform1f(u.cx, m ? m[0] : 0.5); gl.uniform1f(u.pad, pad); gl.uniform2f(u.mouth, m ? m[0] : 0.5, m ? m[1] : 0.1);
  const tex = gl.createTexture(); let ready = false, dead = false;
  const img = new Image();
  img.onload = () => {
    if (dead) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    ready = true;
  };
  img.src = src;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    draw: p => {
      if (!ready || dead) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(u.amp, p.amp); gl.uniform1f(u.open, p.open); gl.uniform1f(u.talk, p.talk);
      gl.uniform1f(u.ph, p.ph); gl.uniform1f(u.ph2, p.ph2); gl.uniform1f(u.head, p.head); gl.uniform1f(u.leg, p.leg);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose: () => { dead = true; setTimeout(() => { if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext(); }, 50); },
  };
}

/** One pose layer: a WebGL canvas (with a plain <img> fallback). Registers its draw function with the parent loop. */
function WarpImage({ src, a, m, w, h, id, reg }: { src: string; a: number; m?: [number, number, number]; w: number; h: number; id: string; reg: React.MutableRefObject<Record<string, Warp | null>> }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const PAD = 0.08;
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(2, Math.round(w * (1 + 2 * PAD) * dpr)); c.height = Math.max(2, Math.round(h * (1 + 2 * PAD) * dpr));
    const warp = createWarp(c, src, a, m, PAD);
    if (!warp) { setFallback(true); return; }
    reg.current[id] = warp;
    return () => { warp.dispose(); reg.current[id] = null; };
  }, [src, a, m, w, h, id, reg]);
  if (fallback) /* eslint-disable-next-line @next/next/no-img-element */ return <img src={src} alt="" draggable={false} className="h-full w-full select-none object-fill" />;
  return <canvas key={src} ref={cv} aria-hidden className="pointer-events-none absolute select-none"
    style={{ left: -w * PAD, top: -h * PAD, width: w * (1 + 2 * PAD), height: h * (1 + 2 * PAD) }} />;
}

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
  const warps = useRef<Record<string, Warp | null>>({});
  const live = useRef<{ state: Avatar3DState; gesture: Avatar3DGesture; forceMouth?: number }>({ state, gesture, forceMouth });
  live.current = { state, gesture, forceMouth };

  useEffect(() => {
    let raf = 0, open = 0, bob = 0, env = 0, talkAmt = 0, ph = 0, frameClock = 0, last = performance.now();
    const t0 = last;
    let head: Playhead | null = null, headDir = '', lastGesture = '', since = 0;
    const pose: Pose = { x: 0, y: 0, rot: 0, scale: 1 };
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const time = (now - t0) / 1000;
      const { state: st, gesture: asked, forceMouth: fm } = live.current;
      // a wave or a cheer is a moment, not a loop: after a few seconds carry on explaining or resting
      if (asked !== lastGesture) { lastGesture = asked; since = time; }
      const g = (asked === 'wave' || asked === 'celebrate') && time - since > 2.5 ? (st === 'speaking' ? 'explain' : 'idle') : asked;
      const sf = getSpeechFrame();
      const target = fm !== undefined ? fm : st === 'speaking' && sf?.active ? Math.max(0, Math.min(1, sf.mouth)) : 0;
      open += (target - open) * 0.45;
      bob += ((st === 'speaking' ? open : 0) - bob) * 0.2;
      const talking = st === 'speaking';
      env += (open - env) * 0.06;                       // slow speech-energy envelope
      talkAmt += ((talking ? 1 : 0) - talkAmt) * 0.05;  // fades gestures in/out
      ph += dt * (1.1 + talkAmt * (1.6 + env * 5));      // gesture rhythm speeds up with the voice
      const amp = 0.004 + talkAmt * (0.016 + env * 0.03) * (g === 'point' || g === 'write' ? 0.55 : 1);
      const leg = 0.006 + talkAmt * (0.014 + env * 0.02);
      const wp = { amp, open, talk: talkAmt, ph, ph2: ph + 3.1, head: Math.sin(time * 2.3) * talkAmt + Math.sin(time * 0.7) * 0.3, leg };
      for (const wk of Object.values(warps.current)) wk?.draw(wp);
      const fs = fsRef.current;
      if (fs && frameRef.current) {
        if (headDir !== fs.dir) { headDir = fs.dir; head = { i: ACTIONS[fs.dir].rest[1], dir: -1, held: 0 }; }
        // speaking runs at 12 frames a second, waiting and thinking are calmer
        frameClock += dt;
        const action = actionFor(st, g);
        const lively = talking || action === 'wave' || action === 'celebrate';
        if (!still && frameClock >= (lively ? 1 / 12 : 1 / 6)) {
          frameClock = 0;
          head = step(head!, ACTIONS[fs.dir][action], MOUTH_OPEN[fs.dir], talking ? (sf?.active ? open : 0) : null);
        }
        const idx = head!.i;
        const src = `/teachers/frames/${fs.dir}/${String(idx).padStart(3, '0')}.webp`;
        if (frameRef.current.getAttribute('data-src') !== src) { frameRef.current.setAttribute('data-src', src); frameRef.current.src = src; }
      }
      if (!still) {
        // ease toward the target so changes of mood are never abrupt
        const target = bodyPose(st, g, time, talking ? open : 0);
        for (const k of ['x', 'y', 'rot', 'scale'] as const) pose[k] += (target[k] - pose[k]) * 0.12;
        if (bodyRef.current) bodyRef.current.style.transform = `translate(${pose.x}px, ${pose.y}px) rotate(${pose.rot}deg) scale(${pose.scale})`;
      }
      for (const el of Object.values(mouthRefs.current)) {
        if (!el) continue;
        const rounded = sf?.rounded ?? 0;
        el.style.opacity = open > 0.06 ? '1' : '0';
        el.style.marginTop = `${open * 0.55}%`;
        el.style.transform = `translate(-50%, -38%) scaleX(${1 - rounded * 0.3 - open * 0.08}) scaleY(${0.1 + open * 0.78})`;
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const fset = FRAME_SET[t];
  const fsRef = useRef(fset);
  fsRef.current = fset;
  const frameRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!fset) return;
    for (let i = 0; i < fset.n; i++) { const im = new Image(); im.src = `/teachers/frames/${fset.dir}/${String(i).padStart(3, '0')}.webp`; }
  }, [fset]);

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
        <WarpImage src={poseSrc(t, p)} a={a} m={info?.m} w={w} h={h} id={key + ':' + p} reg={warps} />
        {info?.m && (
          <div ref={el => { mouthRefs.current[key] = el; }} aria-hidden
            className="pointer-events-none absolute"
            style={{
              left: `${info.m[0] * 100}%`, top: `${info.m[1] * 100}%`, width: `${info.m[2] * 52}%`, aspectRatio: '1.9',
              borderRadius: '45% 45% 55% 55% / 35% 35% 65% 65%',
              background: 'radial-gradient(ellipse at 50% 92%, #c9626a 0 26%, transparent 28%), linear-gradient(to bottom, #f4eeea 0 13%, #4a1517 15% 100%)',
              boxShadow: '0 0 0 1.5px rgba(196,104,104,0.85), 0 0 3px 1px rgba(120,40,40,0.35)',
              opacity: 0, transformOrigin: '50% 38%',
            }} />
        )}
      </div>
    );
  };

  if (fset) {
    let h = box.h * 0.97, w = h * fset.a;
    if (w > box.w * 0.98) { w = box.w * 0.98; h = w / fset.a; }
    return (
      <div ref={boxRef} className={`${/\babsolute\b/.test(className) ? "" : "relative "}overflow-hidden ${className}`}>
        <div aria-hidden className="absolute bottom-[1.5%] left-1/2 h-[3%] w-[46%] -translate-x-1/2 rounded-[50%] bg-black/15 blur-md" />
        <div ref={bodyRef} className="absolute inset-0 origin-bottom will-change-transform">
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2" style={{ width: w, height: h }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={frameRef} src={`/teachers/frames/${fset.dir}/000.webp`} alt="" draggable={false} className="h-full w-full select-none object-contain" />
          </div>
        </div>
      </div>
    );
  }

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
