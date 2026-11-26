'use client';

/**
 * TeacherAvatar3D — a real-time Three.js teacher built to match the selected
 * character in /teachers/reference-portrait.png (hair, over-shirt colour,
 * lettered tee, trousers, white sneakers, glasses / watch / jewellery).
 *
 * Driven every frame by:
 *  - getSpeechFrame() → viseme-style lip-sync (jaw open + lip rounding)
 *  - `gesture` prop  → articulated shoulder / elbow / wrist / finger poses
 *  - `state` prop    → idle, speaking, thinking, listening behaviours
 * Plus breathing, weight shift, head micro-motion, natural blinks and
 * eye saccades. Drag to turn the teacher around.
 */

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getTeacher, type TeacherLook } from '@/lib/ai/teachers';
import { getSpeechFrame } from '@/lib/ai/voice';

export type Avatar3DGesture =
  | 'idle' | 'explain' | 'point' | 'write' | 'count' | 'think' | 'wave' | 'listen' | 'celebrate';
export type Avatar3DState = 'idle' | 'speaking' | 'thinking' | 'listening';

interface Props {
  teacherStyle: string;
  gesture?: Avatar3DGesture;
  state?: Avatar3DState;
  /** Which side of the teacher the board is on (screen side). */
  boardSide?: 'left' | 'right';
  className?: string;
  /** Show from the knees up (close) or full body. */
  framing?: 'full' | 'half';
}

// ── Small helpers ───────────────────────────────────────────────────────────
const mat = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...opts });

function capsule(r: number, len: number, m: THREE.Material, segs = 14) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, segs), m);
  return mesh;
}
function sphere(r: number, m: THREE.Material, w = 28, h = 20) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, w, h), m);
}
const lerp = THREE.MathUtils.lerp;
const damp = (cur: number, target: number, k: number, dt: number) => lerp(cur, target, 1 - Math.exp(-k * dt));

function letterTexture(letter: string, color: string, bg: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = color;
  g.font = '900 170px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(letter, 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Arm {
  shoulder: THREE.Group; elbow: THREE.Group; wrist: THREE.Group;
  fingers: THREE.Group[]; thumb: THREE.Group;
}

interface Rig {
  root: THREE.Group; hips: THREE.Group; spine: THREE.Group; chest: THREE.Group;
  neck: THREE.Group; head: THREE.Group;
  jaw: THREE.Group; mouthInner: THREE.Mesh; upperLip: THREE.Mesh; lowerLip: THREE.Mesh; teeth: THREE.Mesh; smile: THREE.Mesh;
  lidsL: THREE.Mesh; lidsR: THREE.Mesh; irisL: THREE.Group; irisR: THREE.Group;
  browL: THREE.Mesh; browR: THREE.Mesh;
  armL: Arm; armR: Arm;
  legL: THREE.Group; legR: THREE.Group;
  hairSwing: THREE.Group[];
}

// ── Character construction ──────────────────────────────────────────────────
function buildArm(side: 1 | -1, look: TeacherLook, M: Record<string, THREE.Material>): Arm {
  // side: +1 = character's left (screen right), -1 = character's right (screen left)
  const shoulder = new THREE.Group();
  shoulder.position.set(0.36 * side, 0.36, 0);
  // Upper arm in over-shirt sleeve
  const upper = capsule(0.085, 0.28, M.overshirt);
  upper.position.y = -0.2;
  shoulder.add(upper);
  const elbow = new THREE.Group();
  elbow.position.y = -0.38;
  shoulder.add(elbow);
  // Rolled cuff + forearm (skin)
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.09, 0.07, 18), M.overshirtDark);
  cuff.position.y = -0.03;
  elbow.add(cuff);
  const fore = capsule(0.066, 0.24, M.skin);
  fore.position.y = -0.18;
  elbow.add(fore);
  if (look.watch && side === 1) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.016, 8, 22), M.black);
    band.rotation.x = Math.PI / 2; band.position.y = -0.29; elbow.add(band);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.055), M.black);
    face.position.set(0, -0.29, 0.07); elbow.add(face);
  }
  const wrist = new THREE.Group();
  wrist.position.y = -0.34;
  elbow.add(wrist);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.045), M.skin);
  (palm.geometry as THREE.BoxGeometry).translate(0, -0.05, 0);
  palm.scale.set(1, 1, 1);
  wrist.add(palm);
  const palmRound = sphere(0.056, M.skin, 16, 12);
  palmRound.scale.set(1, 1.05, 0.55); palmRound.position.y = -0.055;
  wrist.add(palmRound);
  const fingers: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.position.set((i - 1.5) * 0.024 * side, -0.105, 0);
    const seg = capsule(0.0125, 0.05 - Math.abs(i - 1.5) * 0.006, M.skin, 8);
    seg.position.y = -0.03;
    f.add(seg);
    wrist.add(f);
    fingers.push(f);
  }
  const thumb = new THREE.Group();
  thumb.position.set(-0.05 * side, -0.05, 0.02);
  const tseg = capsule(0.014, 0.04, M.skin, 8);
  tseg.position.y = -0.026;
  thumb.add(tseg);
  thumb.rotation.z = 0.7 * side;
  wrist.add(thumb);
  return { shoulder, elbow, wrist, fingers, thumb };
}

function hairStrand(points: [number, number, number][], radius: number, m: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 40, radius, 10, false);
  // Taper towards the tip for a natural lock of hair
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const tmp = new THREE.Vector3();
  const segs = 40, radial = 11;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const c = curve.getPointAt(u);
    const taper = u < 0.15 ? 0.75 + u * 1.6 : 1 - Math.pow(Math.max(0, u - 0.55) / 0.45, 1.5) * 0.75;
    for (let j = 0; j < radial; j++) {
      const idx = i * radial + j;
      tmp.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(taper).add(c);
      pos.setXYZ(idx, tmp.x, tmp.y, tmp.z);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, m);
}

function buildHair(look: TeacherLook, head: THREE.Group, M: Record<string, THREE.Material>, swing: THREE.Group[]) {
  const hm = M.hair;
  // Scalp: upper part of the head only, so the forehead stays visible
  const scalp = new THREE.Mesh(new THREE.SphereGeometry(0.515, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.5), hm);
  scalp.scale.set(0.98, 1.02, 0.97);
  scalp.position.set(0, 0.06, -0.02);
  scalp.rotation.x = look.hairStyle.startsWith('curly') ? -0.62 : -0.42; // tip back so hairline sits high
  head.add(scalp);
  const backSkull = sphere(0.5, hm, 32, 22);
  backSkull.scale.set(0.99, 1.0, 0.9);
  backSkull.position.set(0, 0.02, -0.07);
  head.add(backSkull);

  const longHair = look.hairStyle === 'long-wavy' || look.hairStyle === 'long-side';
  if (longHair) {
    const side = look.hairStyle === 'long-side';
    // Two sweeping bangs from the parting
    const partX = side ? 0.12 : -0.04;
    head.add(hairStrand([[partX, 0.5, 0.18], [partX - 0.18, 0.42, 0.38], [-0.36, 0.3, 0.33], [-0.5, 0.12, 0.18]], 0.08, hm));
    head.add(hairStrand([[partX, 0.5, 0.18], [partX + 0.18, 0.43, 0.37], [0.36, 0.31, 0.32], [0.5, 0.12, 0.17]], 0.075, hm));
    // Wavy curtains of hair falling over the shoulders and down the back
    const lock = (x: number, z: number, len: number, wave: number, r: number, out: number) => {
      const g = new THREE.Group();
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        pts.push([x * (1 + u * out) + Math.sin(u * Math.PI * 3 + x * 7) * wave, 0.25 - u * len, z + (z > 0 ? -u * 0.15 : -u * 0.05)]);
      }
      g.add(hairStrand(pts, r, hm));
      head.add(g);
      swing.push(g);
    };
    for (const s of [-1, 1]) {
      lock(0.42 * s, 0.14, 1.35, 0.05, 0.075, 0.25);
      lock(0.46 * s, 0.0, 1.5, 0.06, 0.09, 0.3);
      lock(0.44 * s, -0.18, 1.55, 0.05, 0.1, 0.25);
      lock(0.32 * s, -0.36, 1.6, 0.05, 0.11, 0.2);
    }
    lock(0.0, -0.42, 1.6, 0.04, 0.14, 0);
    const backMass = sphere(0.5, hm, 28, 18);
    backMass.scale.set(1.0, 1.4, 0.55);
    backMass.position.set(0, -0.42, -0.3);
    head.add(backMass);
  } else if (look.hairStyle === 'bun') {
    // Pulled-back hair with a messy top bun and two loose face strands
    for (const s of [-1, 1]) {
      head.add(hairStrand([[0.0, 0.5, 0.16], [0.22 * s, 0.44, 0.3], [0.42 * s, 0.22, 0.24], [0.45 * s, 0.05, 0.05]], 0.07, hm));
    }
    const bun = sphere(0.2, hm, 24, 18);
    bun.scale.set(1.05, 0.9, 1);
    bun.position.set(0, 0.62, -0.12);
    head.add(bun);
    for (let i = 0; i < 7; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.13 + (i % 3) * 0.02, 0.035, 8, 18, Math.PI * 1.2), hm);
      t.position.set(Math.sin(i) * 0.03, 0.62 + Math.cos(i * 2) * 0.03, -0.12);
      t.rotation.set(i * 0.9, i * 1.3, i * 0.7);
      head.add(t);
    }
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.add(hairStrand([[0.4 * s, 0.12, 0.26], [0.47 * s, -0.08, 0.3], [0.43 * s, -0.3, 0.28], [0.47 * s, -0.5, 0.24]], 0.03, hm));
      head.add(g); swing.push(g);
    }
    const g2 = new THREE.Group();
    g2.add(hairStrand([[0.05, 0.75, -0.1], [0.18, 0.82, -0.02], [0.25, 0.74, 0.04]], 0.025, hm));
    head.add(g2);
  } else {
    // Curly short hair: dense volume of tight curls with a forward quiff
    const vol = sphere(0.52, hm, 32, 20);
    vol.scale.set(1.03, 0.55, 1.0);
    vol.position.set(0, 0.36, -0.06);
    head.add(vol);
    let seed = look.hairStyle === 'curly-glasses' ? 7 : 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 120; i++) {
      const a = rnd() * Math.PI * 2;
      const el = rnd() * 1.25;
      const r = 0.53;
      const x = Math.sin(el) * Math.cos(a) * r * 1.04;
      const z = Math.sin(el) * Math.sin(a) * r - 0.04;
      const y = Math.cos(el) * r * 0.6 + 0.34;
      if (z > 0.18 && y < 0.44) continue;
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.045 + rnd() * 0.02, 0.028, 8, 14), hm);
      c.position.set(x, y + 0.04, z);
      c.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      head.add(c);
    }
    // Front quiff curls falling on the forehead
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.03, 8, 14), hm);
      c.position.set(-0.24 + i * 0.08, 0.46 + Math.sin(i * 1.7) * 0.03, 0.3 - Math.abs(i - 3) * 0.02);
      c.rotation.set(1.2 + i, i * 0.6, 0);
      head.add(c);
    }
  }
}

function buildCharacter(look: TeacherLook): Rig {
  const M: Record<string, THREE.Material> = {
    skin: mat(look.skin, { roughness: 0.55 }),
    skinShade: mat(new THREE.Color(look.skin).multiplyScalar(0.88).getStyle()),
    hair: mat(look.hair, { roughness: 0.72, metalness: 0.0 }),
    hairHi: mat(new THREE.Color(look.hair).multiplyScalar(1.6).getStyle(), { roughness: 0.6 }),
    overshirt: mat(look.overshirt, { roughness: 0.8 }),
    overshirtDark: mat(new THREE.Color(look.overshirt).multiplyScalar(0.85).getStyle(), { roughness: 0.8 }),
    tee: mat(look.tee, { roughness: 0.85 }),
    pants: mat(look.pants, { roughness: 0.85 }),
    shoe: mat(look.shoes, { roughness: 0.5 }),
    sole: mat('#e6e6e6', { roughness: 0.7 }),
    white: mat('#ffffff', { roughness: 0.2 }),
    iris: mat(look.eye, { roughness: 0.25 }),
    pupil: mat('#0c0705', { roughness: 0.2 }),
    black: mat('#121212', { roughness: 0.35 }),
    lip: mat(look.lip, { roughness: 0.45 }),
    mouth: mat('#5a1c1f', { roughness: 0.7 }),
    tongue: mat('#c8575a'),
    blush: new THREE.MeshStandardMaterial({ color: '#ff8f8f', transparent: true, opacity: 0.28, roughness: 1 }),
    gold: mat('#d9b45a', { metalness: 0.7, roughness: 0.3 }),
  };

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 1.02;
  root.add(hips);

  // ── Legs (trousers + sneakers)
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0.12 * s, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.115, 0.55, 18), M.pants);
    thigh.position.y = -0.28;
    leg.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.46, 18), M.pants); // wide-leg flare
    shin.position.y = -0.76;
    leg.add(shin);
    const shoe = new THREE.Group();
    shoe.position.set(0, -1.0, 0.05);
    const upperS = sphere(0.11, M.shoe, 20, 14);
    upperS.scale.set(0.95, 0.62, 1.55);
    shoe.add(upperS);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.34), M.sole);
    sole.position.y = -0.055;
    (sole.geometry as THREE.BoxGeometry).translate(0, 0, 0.01);
    shoe.add(sole);
    leg.add(shoe);
    hips.add(leg);
    legs.push(leg);
  }
  const pelvis = sphere(0.24, M.pants, 24, 16);
  pelvis.scale.set(1.08, 0.6, 0.8);
  pelvis.position.y = 0.02;
  hips.add(pelvis);

  // ── Spine / torso
  const spine = new THREE.Group();
  spine.position.y = 0.06;
  hips.add(spine);
  const chest = new THREE.Group();
  chest.position.y = 0.3;
  spine.add(chest);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.66, 24), M.tee);
  torso.position.y = 0.02;
  chest.add(torso);
  const shoulderCap = sphere(0.28, M.tee, 24, 14);
  shoulderCap.scale.set(1.05, 0.38, 0.82);
  shoulderCap.position.y = 0.32;
  chest.add(shoulderCap);
  // Letter print on tee
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.24),
    new THREE.MeshStandardMaterial({ map: letterTexture(look.letter, look.letterColor, look.tee), roughness: 0.85 })
  );
  print.position.set(0, 0.06, 0.262);
  print.rotation.x = -0.04;
  chest.add(print);

  // Open over-shirt: two front panels + back + collar
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.268, 0.72, 20, 1, true, s === 1 ? 0.72 : Math.PI * 2 - 0.72 - 1.68, 1.68), M.overshirt);
    (panel.material as THREE.Material).side = THREE.DoubleSide;
    panel.position.y = 0.0;
    chest.add(panel);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.02), M.overshirtDark);
    collar.position.set(0.17 * s, 0.3, 0.21);
    collar.rotation.set(-0.25, 0, 0.45 * s);
    chest.add(collar);
    // Buttons on the placket
    for (let b = 0; b < 3; b++) {
      const btn = sphere(0.012, M.white, 8, 6);
      btn.position.set(0.19 * s, 0.15 - b * 0.18, 0.205);
      chest.add(btn);
    }
  }
  const backPanel = new THREE.Mesh(new THREE.CylinderGeometry(0.286, 0.269, 0.72, 20, 1, true, Math.PI * 0.74, Math.PI * 0.52), M.overshirt);
  chest.add(backPanel);
  // Over-shirt yoke over the shoulders
  const yoke = sphere(0.3, M.overshirt, 24, 14);
  yoke.geometry = new THREE.SphereGeometry(0.3, 24, 14, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.5);
  yoke.scale.set(1.12, 0.42, 0.86);
  yoke.position.y = 0.34;
  chest.add(yoke);

  // Necklace
  if (look.necklace) {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.005, 6, 30, Math.PI), M.gold);
    chain.rotation.set(Math.PI, 0, 0);
    chain.position.set(0, 0.36, 0.17);
    chest.add(chain);
    const pend = sphere(0.016, M.gold, 8, 6);
    pend.position.set(0, 0.24, 0.215);
    chest.add(pend);
  }

  // ── Arms
  const armL = buildArm(1, look, M);
  const armR = buildArm(-1, look, M);
  chest.add(armL.shoulder, armR.shoulder);

  // ── Neck + head
  const neck = new THREE.Group();
  neck.position.y = 0.4;
  chest.add(neck);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 16), M.skinShade);
  neckMesh.position.y = 0.06;
  neck.add(neckMesh);
  const head = new THREE.Group();
  head.position.y = 0.5;
  head.scale.setScalar(0.88);
  neck.add(head);

  const skull = sphere(0.5, M.skin, 40, 30);
  skull.scale.set(0.96, 1.0, 0.92);
  head.add(skull);
  // Ears
  for (const s of [-1, 1]) {
    const ear = sphere(0.075, M.skin, 14, 10);
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(0.47 * s, -0.04, -0.02);
    head.add(ear);
    if (look.earrings) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16), M.gold);
      hoop.position.set(0.48 * s, -0.12, 0);
      hoop.rotation.y = Math.PI / 2;
      head.add(hoop);
    }
  }

  // Eyes — big, glossy, Pixar-style
  const makeEye = (s: number) => {
    const eye = new THREE.Group();
    eye.position.set(0.17 * s, 0.0, 0.38);
    const white = sphere(0.105, M.white, 24, 18);
    white.scale.set(0.92, 1.05, 0.55);
    eye.add(white);
    const iris = new THREE.Group();
    iris.position.z = 0.05;
    const irisM = sphere(0.075, M.iris, 22, 16);
    irisM.scale.set(1, 1.08, 0.35);
    iris.add(irisM);
    const pupil = sphere(0.042, M.pupil, 16, 12);
    pupil.scale.set(1, 1.05, 0.3);
    pupil.position.z = 0.016;
    iris.add(pupil);
    const glint = sphere(0.018, M.white, 10, 8);
    glint.position.set(0.025 * s, 0.03, 0.032);
    iris.add(glint);
    const glint2 = sphere(0.008, M.white, 8, 6);
    glint2.position.set(-0.02 * s, -0.025, 0.032);
    iris.add(glint2);
    eye.add(iris);
    // Upper lash line
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 18, Math.PI), M.black);
    lash.position.set(0, 0.012, 0.04);
    lash.scale.set(0.95, 1.05, 1);
    eye.add(lash);
    // Eyelid (skin) — scaled to blink
    const lid = sphere(0.112, M.skin, 20, 14, );
    lid.geometry = new THREE.SphereGeometry(0.112, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    lid.scale.set(0.95, 0.12, 0.62);
    lid.position.set(0, 0.0, 0.0);
    eye.add(lid);
    head.add(eye);
    return { iris, lid };
  };
  const eL = makeEye(1), eR = makeEye(-1);

  // Brows
  const brow = (s: number) => {
    const b = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 6, 14, Math.PI * 0.7), M.hair);
    b.position.set(0.17 * s, 0.17, 0.4);
    b.rotation.set(0, 0, Math.PI / 2 - Math.PI * 0.35 + 0.08 * s);
    head.add(b);
    return b;
  };
  const browL = brow(1), browR = brow(-1);

  // Nose
  const nose = sphere(0.04, M.skinShade, 14, 10);
  nose.scale.set(1.1, 0.8, 0.9);
  nose.position.set(0, -0.12, 0.44);
  head.add(nose);
  // Blush
  for (const s of [-1, 1]) {
    const bl = sphere(0.07, M.blush, 14, 10);
    bl.scale.set(1.2, 0.6, 0.3);
    bl.position.set(0.26 * s, -0.15, 0.36);
    head.add(bl);
  }

  // Mouth rig
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.26, 0.4);
  head.add(jaw);
  const mouthInner = sphere(0.075, M.mouth, 20, 14);
  mouthInner.scale.set(1, 0.1, 0.35);
  jaw.add(mouthInner);
  const tongue = sphere(0.045, M.tongue, 12, 8);
  tongue.scale.set(1, 0.35, 0.5);
  tongue.position.set(0, -0.02, 0.005);
  mouthInner.add(tongue);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.02), M.white);
  teeth.position.set(0, 0.012, 0.02);
  jaw.add(teeth);
  const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 18, Math.PI), M.lip);
  upperLip.scale.set(1, 0.35, 1);
  upperLip.position.set(0, 0.0, 0.02);
  jaw.add(upperLip);
  const lowerLip = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 6, 18, Math.PI), M.lip);
  lowerLip.rotation.z = Math.PI;
  lowerLip.scale.set(1, 0.4, 1);
  lowerLip.position.set(0, 0.0, 0.02);
  jaw.add(lowerLip);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 6, 20, Math.PI * 0.8), M.lip);
  smile.rotation.z = Math.PI + Math.PI * 0.1;
  smile.position.set(0, 0.035, 0.025);
  jaw.add(smile);

  // Glasses
  if (look.glasses) {
    for (const s of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 8, 4), M.black);
      frame.rotation.z = Math.PI / 4;
      frame.scale.set(1.12, 0.86, 1);
      frame.position.set(0.18 * s, 0.0, 0.46);
      head.add(frame);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.42), M.black);
      arm.position.set(0.42 * s, 0.04, 0.24);
      head.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.018), M.black);
    bridge.position.set(0, 0.04, 0.47);
    head.add(bridge);
  }

  const hairSwing: THREE.Group[] = [];
  buildHair(look, head, M, hairSwing);

  root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });

  return {
    root, hips, spine, chest, neck, head,
    jaw, mouthInner, upperLip, lowerLip, teeth, smile,
    lidsL: eL.lid, lidsR: eR.lid, irisL: eL.iris, irisR: eR.iris,
    browL, browR, armL, armR, legL: legs[1], legR: legs[0], hairSwing,
  };
}

// ── Gesture poses (radians). Arm L = character left = screen right. ────────
interface ArmPose { sx: number; sy: number; sz: number; ex: number; ez: number; wx: number; wz: number; curl: number }
const REST_L: ArmPose = { sx: 0.05, sy: 0, sz: 0.14, ex: -0.15, ez: 0, wx: 0, wz: 0, curl: 0.25 };
const REST_R: ArmPose = { sx: 0.05, sy: 0, sz: -0.14, ex: -0.15, ez: 0, wx: 0, wz: 0, curl: 0.25 };

function gesturePose(g: Avatar3DGesture, t: number, boardSign: number): { L: ArmPose; R: ArmPose; bodyYaw: number; headYaw: number; headPitch: number } {
  // boardSign: -1 board on screen left (character's right), +1 on screen right
  const osc = Math.sin(t * 2.4);
  const osc2 = Math.sin(t * 1.7 + 1);
  switch (g) {
    case 'explain':
      return {
        L: { sx: -0.9 + osc * 0.12, sy: -0.25, sz: 0.32 + osc2 * 0.06, ex: -1.05 + osc2 * 0.15, ez: 0, wx: -0.4, wz: -0.5, curl: 0.12 },
        R: { sx: -0.85 - osc * 0.12, sy: 0.25, sz: -0.32 - osc2 * 0.06, ex: -1.1 - osc2 * 0.15, ez: 0, wx: -0.4, wz: 0.5, curl: 0.12 },
        bodyYaw: osc * 0.05, headYaw: osc2 * 0.08, headPitch: 0.02,
      };
    case 'point':
    case 'write': {
      // The arm on the board's side reaches out toward the board.
      // Character left arm (L) is on screen-right; right arm (R) on screen-left.
      const useLeft = boardSign > 0;
      const out = useLeft ? 1 : -1; // z-rotation sign that lifts this arm outward
      const writing = g === 'write';
      const reach: ArmPose = writing
        ? { sx: -0.9 + Math.sin(t * 6) * 0.08, sy: 0, sz: 1.55 * out + Math.cos(t * 6) * 0.08 * out, ex: -0.5, ez: 0, wx: -0.2, wz: 0, curl: 0.7 }
        : { sx: -0.45 + osc * 0.04, sy: 0, sz: 1.5 * out, ex: -0.22, ez: 0, wx: 0.1, wz: -0.15 * out, curl: 0.9 };
      const rest = useLeft ? { ...REST_R, sx: -0.35, ex: -0.95, wx: -0.2 } : { ...REST_L, sx: -0.35, ex: -0.95, wx: -0.2 };
      const yaw = (writing ? 0.55 : 0.3) * boardSign;
      return useLeft
        ? { L: reach, R: rest, bodyYaw: yaw, headYaw: 0.3 * boardSign, headPitch: -0.03 }
        : { L: rest, R: reach, bodyYaw: yaw, headYaw: 0.3 * boardSign, headPitch: -0.03 };
    }
    case 'count':
      return {
        L: { sx: -1.3, sy: -0.2, sz: 0.25, ex: -1.6 + osc * 0.05, ez: 0, wx: 0, wz: -0.2, curl: 0 },
        R: { ...REST_R, sx: -0.5, ex: -1.2, wx: -0.2 },
        bodyYaw: -0.08, headYaw: -0.06, headPitch: 0,
      };
    case 'think':
      return {
        L: { ...REST_L, sx: -0.25, sz: 0.35, ex: -1.3, wx: 0 },
        R: { sx: -1.35, sy: 0.45, sz: -0.1, ex: -2.2, ez: 0, wx: -0.4, wz: 0.2, curl: 0.6 },
        bodyYaw: 0.05, headYaw: 0.12, headPitch: -0.12,
      };
    case 'wave':
      return {
        L: { sx: -0.2, sy: 0, sz: 2.4, ex: -0.4, ez: Math.sin(t * 9) * 0.35, wx: 0, wz: 0, curl: 0 },
        R: REST_R,
        bodyYaw: 0, headYaw: 0.05, headPitch: 0,
      };
    case 'listen':
      return {
        L: { ...REST_L, sx: -0.4, ex: -1.0, sz: 0.35 }, R: { ...REST_R, sx: -0.4, ex: -1.0, sz: -0.35 },
        bodyYaw: 0, headYaw: 0, headPitch: 0.06,
      };
    case 'celebrate':
      return {
        L: { sx: -0.3, sy: 0, sz: 2.6 + osc * 0.15, ex: -0.3, ez: 0, wx: 0, wz: 0, curl: 0.9 },
        R: { sx: -0.3, sy: 0, sz: -2.6 - osc * 0.15, ex: -0.3, ez: 0, wx: 0, wz: 0, curl: 0.9 },
        bodyYaw: 0, headYaw: 0, headPitch: -0.1,
      };
    default:
      return { L: REST_L, R: REST_R, bodyYaw: 0, headYaw: 0, headPitch: 0 };
  }
}

function applyArm(arm: Arm, p: ArmPose, dt: number, k = 7) {
  arm.shoulder.rotation.x = damp(arm.shoulder.rotation.x, p.sx, k, dt);
  arm.shoulder.rotation.y = damp(arm.shoulder.rotation.y, p.sy, k, dt);
  arm.shoulder.rotation.z = damp(arm.shoulder.rotation.z, p.sz, k, dt);
  arm.elbow.rotation.x = damp(arm.elbow.rotation.x, p.ex, k, dt);
  arm.elbow.rotation.z = damp(arm.elbow.rotation.z, p.ez, k, dt);
  arm.wrist.rotation.x = damp(arm.wrist.rotation.x, p.wx, k, dt);
  arm.wrist.rotation.z = damp(arm.wrist.rotation.z, p.wz, k, dt);
  arm.fingers.forEach((f, i) => {
    // pointing: keep index (i=1 for screen side) straight
    const isIndex = i === 1;
    const target = p.curl > 0.85 && isIndex ? 0 : p.curl * (1.4 + i * 0.05);
    f.rotation.x = damp(f.rotation.x, target, k, dt);
  });
}

export default function TeacherAvatar3D({
  teacherStyle, gesture = 'idle', state = 'idle', boardSide = 'left', className = '', framing = 'full',
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ gesture, state, boardSide });
  live.current = { gesture, state, boardSide };
  const teacher = getTeacher(teacherStyle);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      host.dataset.fallback = '1';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(framing === 'half' ? 26 : 30, 1, 0.1, 50);

    // Lighting: soft key, warm fill, cool rim (studio look)
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a6a', 1.1));
    const key = new THREE.DirectionalLight('#fff4e6', 2.2);
    key.position.set(2.5, 4, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 3; key.shadow.camera.bottom = -1;
    scene.add(key);
    const fill = new THREE.DirectionalLight('#ffd9c2', 0.6);
    fill.position.set(-3, 2, 2);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#dfe8ff', 1.2);
    rim.position.set(-1, 3, -3);
    scene.add(rim);

    // Floor shadow catcher
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.ShadowMaterial({ opacity: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const rig = buildCharacter(teacher.look);
    scene.add(rig.root);

    const resize = () => {
      const w = host.clientWidth || 300, h = host.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      if (framing === 'half') { camera.position.set(0, 2.25, 4.2); camera.lookAt(0, 2.0, 0); }
      else { camera.position.set(0, 1.65, 6.4); camera.lookAt(0, 1.45, 0); }
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // Drag-to-turn
    let dragYaw = 0, dragging = false, lastX = 0;
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; };
    const move = (e: PointerEvent) => { if (!dragging) return; dragYaw = THREE.MathUtils.clamp(dragYaw + (e.clientX - lastX) * 0.01, -1.2, 1.2); lastX = e.clientX; };
    const up = () => { dragging = false; };
    renderer.domElement.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    // Animation state
    let raf = 0, last = performance.now(), t = 0;
    let nextBlink = 1.5, blinkT = -1, doubleBlink = false;
    let gazeX = 0, gazeY = 0, gazeTX = 0, gazeTY = 0, nextGaze = 1;
    let mouthOpen = 0, mouthRound = 0, nod = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(host);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible) { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += reduceMotion ? dt * 0.25 : dt;
      const { gesture: g, state: st, boardSide: bs } = live.current;
      const speech = getSpeechFrame();
      const speaking = st === 'speaking' || speech.active;
      const boardSign = bs === 'left' ? -1 : 1;

      // Effective gesture: thinking/listening override when idle
      let eg: Avatar3DGesture = g;
      if (st === 'thinking' && (g === 'idle' || g === 'explain')) eg = 'think';
      if (st === 'listening' && g === 'idle') eg = 'listen';
      if (speaking && g === 'idle') eg = 'explain';
      const pose = gesturePose(eg, t, boardSign);

      // Body: breathing, weight shift, turn toward board / drag
      const breathe = Math.sin(t * 1.6) * 0.012;
      rig.chest.scale.set(1 + breathe * 0.6, 1 + breathe, 1 + breathe * 0.8);
      rig.hips.position.x = Math.sin(t * 0.55) * 0.025;
      rig.hips.rotation.z = Math.sin(t * 0.55) * 0.02;
      rig.spine.rotation.z = -Math.sin(t * 0.55) * 0.025;
      rig.root.rotation.y = damp(rig.root.rotation.y, pose.bodyYaw * 0.6 + dragYaw, 4, dt);
      rig.spine.rotation.y = damp(rig.spine.rotation.y, pose.bodyYaw * 0.4, 4, dt);
      rig.legL.rotation.z = 0.02 + Math.sin(t * 0.55) * 0.015;
      rig.legR.rotation.z = -0.02 + Math.sin(t * 0.55) * 0.015;

      applyArm(rig.armL, pose.L, dt);
      applyArm(rig.armR, pose.R, dt);

      // Lip-sync from the voice engine (audio energy or word-timed fallback)
      const targetOpen = speaking ? speech.mouth : 0;
      mouthOpen = damp(mouthOpen, targetOpen, 22, dt);
      mouthRound = damp(mouthRound, speaking ? speech.rounded : 0, 14, dt);
      const open = THREE.MathUtils.clamp(mouthOpen, 0, 1);
      rig.mouthInner.scale.set(1 - mouthRound * 0.38, 0.08 + open * 0.95, 0.35);
      rig.mouthInner.position.y = -open * 0.03;
      rig.upperLip.scale.set(1 - mouthRound * 0.35, 0.35 + open * 0.2, 1);
      rig.upperLip.position.y = 0.004 + open * 0.012;
      rig.lowerLip.scale.set(1 - mouthRound * 0.35, 0.4 + open * 0.25, 1);
      rig.lowerLip.position.y = -0.004 - open * 0.06;
      rig.teeth.visible = open > 0.18 && mouthRound < 0.4;
      rig.teeth.scale.x = 1 - mouthRound * 0.3;
      rig.smile.visible = open < 0.08;
      rig.upperLip.visible = rig.lowerLip.visible = open >= 0.08;

      // Head: nod with speech energy, look toward board / camera
      nod = damp(nod, speaking ? open * 0.09 : 0, 10, dt);
      const idleHead = Math.sin(t * 0.8) * 0.03;
      rig.neck.rotation.y = damp(rig.neck.rotation.y, pose.headYaw + idleHead, 5, dt);
      rig.head.rotation.x = damp(rig.head.rotation.x, pose.headPitch + nod + Math.sin(t * 1.1) * 0.015, 8, dt);
      rig.head.rotation.z = damp(rig.head.rotation.z, Math.sin(t * 0.7) * 0.04 + (st === 'listening' ? 0.12 : 0), 4, dt);

      // Brows — lift on emphasis / thinking furrow
      const browLift = st === 'thinking' ? -0.02 : speaking ? open * 0.035 : Math.max(0, Math.sin(t * 0.37)) * 0.01;
      rig.browL.position.y = 0.17 + browLift;
      rig.browR.position.y = 0.17 + browLift + (st === 'thinking' ? 0.03 : 0);

      // Eyes: saccades + blinking
      nextGaze -= dt;
      if (nextGaze <= 0) {
        nextGaze = 0.8 + Math.random() * 2.2;
        const towardBoard = eg === 'point' || eg === 'write';
        gazeTX = towardBoard ? 0.025 * boardSign : (Math.random() - 0.5) * 0.03;
        gazeTY = st === 'thinking' ? 0.02 : (Math.random() - 0.5) * 0.015;
      }
      gazeX = damp(gazeX, gazeTX, 18, dt); gazeY = damp(gazeY, gazeTY, 18, dt);
      rig.irisL.position.x = rig.irisR.position.x = gazeX;
      rig.irisL.position.y = rig.irisR.position.y = gazeY;

      nextBlink -= dt;
      if (nextBlink <= 0 && blinkT < 0) { blinkT = 0; doubleBlink = Math.random() < 0.18; }
      let lid = 0.12;
      if (blinkT >= 0) {
        blinkT += dt;
        const d = 0.16;
        const p = blinkT / d;
        lid = p < 0.5 ? lerp(0.12, 1.0, p * 2) : lerp(1.0, 0.12, (p - 0.5) * 2);
        if (blinkT >= d) {
          blinkT = doubleBlink ? 0 : -1;
          doubleBlink = false;
          nextBlink = 2 + Math.random() * 3.5;
        }
      }
      rig.lidsL.scale.y = rig.lidsR.scale.y = lid;

      // Hair secondary motion
      rig.hairSwing.forEach((h, i) => {
        h.rotation.x = Math.sin(t * 1.3 + i) * 0.03 - rig.head.rotation.x * 0.3;
      });

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mm = m.material as THREE.Material | THREE.Material[];
          (Array.isArray(mm) ? mm : [mm]).forEach(x => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); });
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [teacher.id, teacher.color, teacher.look, framing]);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={`${teacher.name}, your 3D ${teacher.role.toLowerCase()} teacher${state === 'speaking' ? ', speaking' : ''}`}
      className={`relative select-none cursor-grab active:cursor-grabbing ${className}`}
    />
  );
}
