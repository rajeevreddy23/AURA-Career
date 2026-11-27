'use client';

/**
 * Real 3D teacher: loads /teachers/3d/<id>.glb (rigged + animated), plays skeleton animations that match
 * what is happening on the board and drives the mouth from the voice. Falls back to the photo teacher
 * (ExactTeacher3D) when the model file is missing or fails to load.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getSpeechFrame } from '@/lib/ai/voice';
import ExactTeacher3D from './ExactTeacher3D';
import TeacherAvatar3D from './TeacherAvatar3D';
import type { Avatar3DGesture, Avatar3DState } from './avatarTypes';

interface Props {
  teacherStyle: string;
  gesture?: Avatar3DGesture;
  state?: Avatar3DState;
  boardSide?: 'left' | 'right';
  className?: string;
  framing?: 'full' | 'half';
}

const CLIP_HINTS: Record<Avatar3DGesture, string[]> = {
  idle: ['idle', 'stand', 'breath'],
  explain: ['talk', 'explain', 'speak', 'gestur'],
  point: ['point'],
  write: ['write', 'type', 'draw'],
  count: ['count', 'list', 'enumer'],
  think: ['think', 'ponder', 'scratch'],
  wave: ['wave', 'greet', 'hello'],
  listen: ['listen', 'idle'],
  celebrate: ['celebrat', 'cheer', 'clap', 'victor'],
};

function pickClip(clips: THREE.AnimationClip[], g: Avatar3DGesture): THREE.AnimationClip | undefined {
  const find = (hints: string[]) => clips.find(c => hints.some(h => c.name.toLowerCase().includes(h)));
  return find(CLIP_HINTS[g]) || find(CLIP_HINTS.explain) || find(CLIP_HINTS.idle) || clips[0];
}

function Model3D({ teacherStyle, gesture = 'idle', state = 'idle', boardSide = 'left', className = '', framing = 'full', onFail }: Props & { onFail: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ gesture, state, boardSide });
  live.current = { gesture, state, boardSide };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8890b0, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3.5, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0xaab8ff, 1.0); rim.position.set(-3, 2, -2); scene.add(rim);

    const root = new THREE.Group(); scene.add(root);
    let mixer: THREE.AnimationMixer | null = null;
    let clips: THREE.AnimationClip[] = [];
    let current: THREE.AnimationAction | null = null, currentG: Avatar3DGesture | null = null;
    const morphMeshes: THREE.SkinnedMesh[] = [];
    let jaw: THREE.Object3D | null = null;
    let height = 1.7;

    const fit = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      const target = framing === 'half' ? height * 0.55 : height * 1.08;
      const dist = (target / 2) / Math.tan((camera.fov * Math.PI) / 360);
      camera.position.set(0, framing === 'half' ? height * 0.72 : height * 0.5, dist * Math.max(1, 0.9 / camera.aspect + 0.25));
      camera.lookAt(0, framing === 'half' ? height * 0.72 : height * 0.5, 0);
      camera.updateProjectionMatrix();
    };

    new GLTFLoader().load(
      `/teachers/3d/${teacherStyle}.glb`,
      gltf => {
        if (disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const s = 1.75 / (size.y || 1);
        model.scale.setScalar(s);
        const b2 = new THREE.Box3().setFromObject(model);
        model.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
        height = b2.max.y - b2.min.y;
        root.add(model);
        model.traverse(o => {
          const m = o as THREE.SkinnedMesh;
          if (m.isSkinnedMesh && m.morphTargetDictionary) morphMeshes.push(m);
          if (/jaw/i.test(o.name) && (o as THREE.Bone).isBone) jaw = o;
        });
        clips = gltf.animations || [];
        if (clips.length) mixer = new THREE.AnimationMixer(model);
        fit();
      },
      undefined,
      () => { if (!disposed) onFail(); },
    );

    const ro = new ResizeObserver(fit); ro.observe(host); fit();
    const clock = new THREE.Clock();
    let turn = 0, shift = 0;
    const MOUTH = ['jawOpen', 'mouthOpen', 'viseme_aa', 'viseme_AA', 'A'];

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
      const { gesture: g, state: st, boardSide: side } = live.current;
      const dir = side === 'left' ? -1 : 1;
      if (mixer && g !== currentG) {
        const clip = pickClip(clips, g);
        if (clip) {
          const next = mixer.clipAction(clip).reset().setEffectiveWeight(1).fadeIn(0.35).play();
          current?.fadeOut(0.35);
          current = next;
        }
        currentG = g;
      }
      mixer?.update(dt);
      // body language that works with or without clips: turn to the board and step toward it
      const pointing = g === 'point' || g === 'write';
      const tTurn = pointing ? 0.55 * dir : g === 'explain' ? Math.sin(t * 0.8) * 0.12 : 0;
      const tShift = pointing ? 0.35 * dir : 0;
      turn += (tTurn - turn) * Math.min(1, dt * 3.5); shift += (tShift - shift) * Math.min(1, dt * 2.5);
      root.rotation.y = turn; root.position.x = shift;
      if (!mixer) root.position.y = Math.sin(t * 1.6) * 0.006; // breathing when there are no clips
      // lip-sync
      const sf = getSpeechFrame();
      const open = st === 'speaking' && sf?.active ? Math.min(1, Math.max(0, sf.mouth)) : 0;
      for (const m of morphMeshes) for (const n of MOUTH) {
        const i = m.morphTargetDictionary?.[n];
        if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] += (open - m.morphTargetInfluences[i]) * 0.5;
      }
      if (jaw && !morphMeshes.length) jaw.rotation.x = open * 0.25;
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect();
      mixer?.stopAllAction();
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach(x => x?.dispose()); }
      });
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [teacherStyle, framing, onFail]);

  return <div ref={hostRef} className={className} />;
}

export default function Teacher3DModel(props: Props) {
  // glb (if a model file exists) → full-body 3D rig (default) → photo teacher (student's choice)
  const [mode, setMode] = useState<'checking' | 'model' | 'rig'>('checking');
  const [photo, setPhoto] = useState(false);
  useEffect(() => {
    const read = () => setPhoto(localStorage.getItem('aura_avatar_mode') === 'photo');
    read();
    window.addEventListener('aura:avatar-mode', read);
    return () => window.removeEventListener('aura:avatar-mode', read);
  }, []);
  useEffect(() => {
    let alive = true;
    setMode('checking');
    fetch(`/teachers/3d/${props.teacherStyle}.glb`, { method: 'HEAD' })
      .then(r => { if (alive) setMode(r.ok && !/text\/html/.test(r.headers.get('content-type') || '') ? 'model' : 'rig'); })
      .catch(() => { if (alive) setMode('rig'); });
    return () => { alive = false; };
  }, [props.teacherStyle]);
  if (photo) return <ExactTeacher3D {...props} />;
  if (mode === 'checking') return <div className={props.className} />;
  if (mode === 'rig') return <TeacherAvatar3D {...props} />;
  return <Model3D {...props} onFail={() => setMode('rig')} />;
}
