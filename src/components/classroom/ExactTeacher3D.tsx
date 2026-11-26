'use client';

/**
 * ExactTeacher3D — the teacher exactly as drawn in /teachers/reference-portrait.png,
 * brought to life in WebGL:
 *
 *  - Pixel-exact cut-out of the selected character (face, hair, clothes, shoes).
 *  - Depth relief mesh (from a distance-field depth map), so the figure has real
 *    volume and parallax when it turns.
 *  - Vertex-shader puppet rig: head nods / tilts / turns around the neck,
 *    breathing, weight shift, leaning and turning toward the smart board.
 *  - Live face canvas painted every frame on the real face:
 *      jaw drop + mouth interior (teeth, tongue) driven by the voice engine's
 *      lip-sync frame, vowel rounding, natural blinks (incl. double blinks),
 *      eye saccades and brow lifts.
 */

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getTeacher } from '@/lib/ai/teachers';
import { getSpeechFrame } from '@/lib/ai/voice';
import type { Avatar3DGesture, Avatar3DState } from './avatarTypes';

interface Pt { x: number; y: number }
interface FaceRig {
  eyeL: Pt; eyeR: Pt; eyeRx: number; eyeRy: number;
  mouth: Pt; mouthW: number; chin: Pt; pivot: Pt; tilt: number; mouthTilt: number;
}

// Landmarks in each character image's pixel space (measured on the art).
export const FACE_RIGS: Record<string, FaceRig> = {
  professor: { eyeL: { x: 176, y: 89 }, eyeR: { x: 223, y: 110 }, eyeRx: 14, eyeRy: 12, mouth: { x: 184, y: 134 }, mouthW: 33, chin: { x: 190, y: 160 }, pivot: { x: 192, y: 174 }, tilt: 24.5, mouthTilt: 26 },
  friend: { eyeL: { x: 149, y: 131 }, eyeR: { x: 192, y: 153 }, eyeRx: 14, eyeRy: 12, mouth: { x: 157, y: 176 }, mouthW: 32, chin: { x: 168, y: 199 }, pivot: { x: 172, y: 214 }, tilt: 28, mouthTilt: 25 },
  simplifier: { eyeL: { x: 157, y: 86 }, eyeR: { x: 200, y: 109 }, eyeRx: 14, eyeRy: 12, mouth: { x: 161, y: 131 }, mouthW: 35, chin: { x: 173, y: 155 }, pivot: { x: 176, y: 172 }, tilt: 28, mouthTilt: 26 },
  coach: { eyeL: { x: 159, y: 96 }, eyeR: { x: 203, y: 109 }, eyeRx: 13, eyeRy: 11, mouth: { x: 171, y: 140 }, mouthW: 42, chin: { x: 178, y: 163 }, pivot: { x: 178, y: 180 }, tilt: 16, mouthTilt: 20 },
  expert: { eyeL: { x: 111, y: 114 }, eyeR: { x: 155, y: 97 }, eyeRx: 13, eyeRy: 11, mouth: { x: 143, y: 142 }, mouthW: 37, chin: { x: 150, y: 168 }, pivot: { x: 152, y: 184 }, tilt: -19, mouthTilt: -13 },
};

const VERT = /* glsl */ `
uniform vec2 uSize;
uniform vec2 uPivot;
uniform float uNeckY;
uniform vec3 uHead;      // pitch, yaw, roll
uniform float uBreath;
uniform float uLean;     // shear toward board
uniform float uBounce;
uniform float uDepthAmt;
uniform sampler2D uDepth;
varying vec2 vUv;
varying float vDepth;

mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 rotY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotZ(float a){ float c=cos(a), s=sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }

void main() {
  vUv = uv;
  vec2 px = vec2(uv.x * uSize.x, (1.0 - uv.y) * uSize.y);   // image pixels, y down
  float d = texture2D(uDepth, uv).r;
  vDepth = d;
  vec3 p = vec3(px.x - uSize.x * 0.5, uSize.y - px.y, d * uDepthAmt);

  // Head rotates around the neck; weight fades out across the neck band
  float wh = 1.0 - smoothstep(uNeckY - 22.0, uNeckY + 18.0, px.y);
  vec3 pivot = vec3(uPivot.x - uSize.x * 0.5, uSize.y - uPivot.y, uDepthAmt * 0.6);
  vec3 local = p - pivot;
  vec3 rotated = rotY(uHead.y) * rotX(uHead.x) * rotZ(uHead.z) * local;
  p = mix(p, pivot + rotated, wh);

  // Breathing: chest rises and widens slightly
  float chest = smoothstep(uSize.y * 0.58, uSize.y * 0.22, px.y) * (1.0 - wh * 0.6);
  p.y += uBreath * 2.6 * chest;
  p.x *= 1.0 + uBreath * 0.008 * chest;

  // Lean: bend from the feet so shoes stay planted
  float h = p.y / uSize.y;
  p.x += uLean * uSize.y * h * h;
  p.y += uBounce * h;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uFace;
uniform vec4 uFaceRect;  // uv rect of face canvas
uniform float uShade;
varying vec2 vUv;
varying float vDepth;
void main() {
  vec4 c = texture2D(uMap, vUv);
  vec2 f = (vUv - uFaceRect.xy) / uFaceRect.zw;
  if (f.x >= 0.0 && f.x <= 1.0 && f.y >= 0.0 && f.y <= 1.0) {
    vec4 fc = texture2D(uFace, f);
    c = vec4(mix(c.rgb, fc.rgb, fc.a), max(c.a, fc.a));
  }
  if (c.a < 0.04) discard;
  // Very soft volume shading from the relief (keeps the art's own colours)
  c.rgb *= mix(1.0, 0.9 + 0.12 * vDepth, uShade);
  gl_FragColor = c;
}`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

interface Props {
  teacherStyle: string;
  gesture?: Avatar3DGesture;
  state?: Avatar3DState;
  boardSide?: 'left' | 'right';
  className?: string;
  /** 'full' = whole body, 'half' = waist up */
  framing?: 'full' | 'half';
}

export default function ExactTeacher3D({
  teacherStyle, gesture = 'idle', state = 'idle', boardSide = 'left', className = '', framing = 'full',
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ gesture, state, boardSide });
  live.current = { gesture, state, boardSide };
  const teacher = getTeacher(teacherStyle);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};
    const rig = FACE_RIGS[teacher.id] || FACE_RIGS.professor;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    (async () => {
      let img: HTMLImageElement, depthImg: HTMLImageElement;
      try {
        [img, depthImg] = await Promise.all([
          loadImage(`/teachers/exact/${teacher.id}.webp`),
          loadImage(`/teachers/exact/${teacher.id}-depth.webp`),
        ]);
      } catch { host.dataset.fallback = '1'; return; }
      if (disposed) return;
      const W = img.naturalWidth, H = img.naturalHeight;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      } catch { host.dataset.fallback = '1'; return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      host.appendChild(renderer.domElement);
      Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' });

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(22, 1, 1, 10000);

      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      const depthTex = new THREE.Texture(depthImg);
      depthTex.needsUpdate = true;

      // ── Face canvas (2x resolution of the face rectangle) ──────────────
      const pad = 34;
      const fx0 = Math.max(0, Math.floor(Math.min(rig.eyeL.x, rig.eyeR.x, rig.mouth.x) - rig.eyeRx - pad));
      const fx1 = Math.min(W, Math.ceil(Math.max(rig.eyeL.x, rig.eyeR.x, rig.mouth.x) + rig.eyeRx + pad));
      const fy0 = Math.max(0, Math.floor(Math.min(rig.eyeL.y, rig.eyeR.y) - rig.eyeRy - 30));
      const fy1 = Math.min(H, Math.ceil(rig.chin.y + 14));
      const fw = fx1 - fx0, fh = fy1 - fy0, S = 3;
      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = fw * S; faceCanvas.height = fh * S;
      const fctx = faceCanvas.getContext('2d')!;
      fctx.imageSmoothingQuality = 'high';
      const jawCanvas = document.createElement('canvas');
      jawCanvas.width = faceCanvas.width; jawCanvas.height = faceCanvas.height;
      const jawCtx = jawCanvas.getContext('2d')!;
      const faceTex = new THREE.CanvasTexture(faceCanvas);
      faceTex.colorSpace = THREE.NoColorSpace;

      // Sample skin colour above each eye for the eyelids
      const probe = document.createElement('canvas');
      probe.width = W; probe.height = H;
      const pctx = probe.getContext('2d', { willReadFrequently: true })!;
      pctx.drawImage(img, 0, 0);
      const sample = (x: number, y: number) => {
        const d = pctx.getImageData(Math.round(x) - 1, Math.round(y) - 1, 3, 3).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < 9; i++) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; }
        return `rgb(${(r / 9) | 0},${(g / 9) | 0},${(b / 9) | 0})`;
      };
      const tilt = (rig.tilt * Math.PI) / 180;
      const mTilt = (rig.mouthTilt * Math.PI) / 180;
      const faceUp = { x: Math.sin(tilt), y: -Math.cos(tilt) }; // face-local "up" in image space
      const lidColor = [rig.eyeL, rig.eyeR].map(e => sample(e.x + faceUp.x * rig.eyeRy * 1.75, e.y + faceUp.y * rig.eyeRy * 1.75));
      const lipColor = sample(rig.mouth.x + Math.sin(mTilt) * -3, rig.mouth.y + Math.cos(mTilt) * 3);

      const drawFace = (open: number, round: number, lid: number, gazeX: number, gazeY: number, brow: number) => {
        const c = fctx;
        c.setTransform(S, 0, 0, S, -fx0 * S, -fy0 * S); // draw in image pixel coords
        c.clearRect(fx0, fy0, fw, fh);
        c.drawImage(img, 0, 0);

        // Brow lift: shift the forehead/brow band up a touch
        if (Math.abs(brow) > 0.05) {
          for (const e of [rig.eyeL, rig.eyeR]) {
            c.save();
            c.translate(e.x, e.y); c.rotate(tilt);
            c.beginPath(); c.ellipse(0, -rig.eyeRy * 1.9, rig.eyeRx * 1.7, rig.eyeRy * 0.9, 0, 0, Math.PI * 2); c.clip();
            c.translate(0, -brow * 2.2); c.rotate(-tilt); c.translate(-e.x, -e.y);
            c.drawImage(img, 0, 0);
            c.restore();
          }
        }

        // Eyes: saccade shift inside the eye, then the lid
        [rig.eyeL, rig.eyeR].forEach((e, i) => {
          if (Math.abs(gazeX) + Math.abs(gazeY) > 0.05) {
            c.save();
            c.translate(e.x, e.y); c.rotate(tilt);
            c.beginPath(); c.ellipse(0, 0, rig.eyeRx * 0.78, rig.eyeRy * 0.8, 0, 0, Math.PI * 2); c.clip();
            c.translate(gazeX * 2.2, gazeY * 1.6); c.rotate(-tilt); c.translate(-e.x, -e.y);
            c.drawImage(img, 0, 0);
            c.restore();
          }
          if (lid > 0.02) {
            c.save();
            c.translate(e.x, e.y); c.rotate(tilt);
            c.beginPath(); c.ellipse(0, 0, rig.eyeRx * 1.12, rig.eyeRy * 1.12, 0, 0, Math.PI * 2); c.clip();
            const top = -rig.eyeRy * 1.15, edge = top + lid * rig.eyeRy * 2.25;
            c.fillStyle = lidColor[i];
            c.beginPath();
            c.moveTo(-rig.eyeRx * 1.3, top);
            c.lineTo(rig.eyeRx * 1.3, top);
            c.lineTo(rig.eyeRx * 1.3, edge - 2);
            c.quadraticCurveTo(0, edge + 3 * (1 - lid * 0.6), -rig.eyeRx * 1.3, edge - 2);
            c.closePath(); c.fill();
            // lash line along the closing lid
            c.strokeStyle = 'rgba(30,18,14,0.92)'; c.lineWidth = 2.1; c.lineCap = 'round';
            c.beginPath();
            c.moveTo(-rig.eyeRx * 1.05, edge - 2.5);
            c.quadraticCurveTo(0, edge + 3 * (1 - lid * 0.6), rig.eyeRx * 1.05, edge - 2.5);
            c.stroke();
            c.restore();
          }
        });

        // Mouth: jaw drop + interior, in a frame aligned with the lips.
        if (open > 0.03) {
          const jaw = open * 8.2;                       // px the jaw drops
          const half = rig.mouthW * 0.5 * (0.78 - round * 0.28) * (0.9 + open * 0.15);
          // 1) Lower face (lower lip + chin) slides down — feathered, so no seams
          const j = jawCtx;
          j.setTransform(1, 0, 0, 1, 0, 0);
          j.globalCompositeOperation = 'source-over';
          j.clearRect(0, 0, jawCanvas.width, jawCanvas.height);
          j.setTransform(S, 0, 0, S, -fx0 * S, -fy0 * S);
          j.save();
          j.translate(rig.mouth.x, rig.mouth.y); j.rotate(mTilt);
          j.beginPath(); j.rect(-rig.mouthW, 0.5, rig.mouthW * 2, (rig.chin.y - rig.mouth.y) + 16); j.clip();
          j.translate(0, jaw); j.rotate(-mTilt); j.translate(-rig.mouth.x, -rig.mouth.y);
          j.drawImage(img, 0, 0);
          j.restore();
          j.save();
          j.globalCompositeOperation = 'destination-in';
          j.translate(rig.mouth.x, rig.mouth.y); j.rotate(mTilt);
          j.scale(1, 0.85);
          const fr = rig.mouthW * 0.95;
          const gm = j.createRadialGradient(0, 8, fr * 0.35, 0, 8, fr);
          gm.addColorStop(0, 'rgba(0,0,0,1)'); gm.addColorStop(1, 'rgba(0,0,0,0)');
          j.fillStyle = gm; j.fillRect(-fr * 1.5, -fr, fr * 3, fr * 3);
          j.restore();
          c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(jawCanvas, 0, 0); c.restore();

          // 2) Mouth interior following the smile curve
          c.save();
          c.translate(rig.mouth.x, rig.mouth.y); c.rotate(mTilt);
          const lift = 2.2 * (1 - round);               // smile corners sit higher
          const path = new Path2D();
          path.moveTo(-half, -lift);
          path.quadraticCurveTo(0, 1.6, half, -lift);
          path.quadraticCurveTo(half * 0.35, jaw * 1.55 + 1, 0, jaw * 1.5 + 0.8);
          path.quadraticCurveTo(-half * 0.35, jaw * 1.55 + 1, -half, -lift);
          c.fillStyle = '#3d1014'; c.fill(path);
          c.save(); c.clip(path);
          c.fillStyle = '#fbf7f2';                       // upper teeth
          c.beginPath(); c.moveTo(-half, -lift - 1); c.quadraticCurveTo(0, 1.6, half, -lift - 1);
          c.lineTo(half, -lift + 2.4); c.quadraticCurveTo(0, 4.2, -half, -lift + 2.4); c.closePath(); c.fill();
          c.fillStyle = '#b9474c';                       // tongue
          c.beginPath(); c.ellipse(0, jaw * 1.45 + 1, half * 0.62, jaw * 0.55 + 0.6, 0, 0, Math.PI * 2); c.fill();
          c.restore();
          c.strokeStyle = lipColor; c.lineWidth = 1.1; c.globalAlpha = 0.75; c.stroke(path);
          c.restore();
        }
        faceTex.needsUpdate = true;
      };
      drawFace(0, 0, 0, 0, 0, 0);

      const material = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        uniforms: {
          uMap: { value: tex },
          uFace: { value: faceTex },
          uDepth: { value: depthTex },
          uFaceRect: { value: new THREE.Vector4(fx0 / W, 1 - fy1 / H, fw / W, fh / H) },
          uSize: { value: new THREE.Vector2(W, H) },
          uPivot: { value: new THREE.Vector2(rig.pivot.x, rig.pivot.y) },
          uNeckY: { value: rig.pivot.y },
          uHead: { value: new THREE.Vector3() },
          uBreath: { value: 0 },
          uLean: { value: 0 },
          uBounce: { value: 0 },
          uDepthAmt: { value: 46 },
          uShade: { value: 1 },
        },
      });
      const geo = new THREE.PlaneGeometry(1, 1, 96, 300);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      const figure = new THREE.Group();
      figure.add(mesh);
      scene.add(figure);

      // Soft contact shadow
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const grd = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grd.addColorStop(0, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = grd; sctx.fillRect(0, 0, 128, 128);
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(W * 0.95, W * 0.32),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 1, 10);
      scene.add(shadow);

      const resize = () => {
        const w = host.clientWidth || 300, h = host.clientHeight || 420;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const viewH = framing === 'half' ? H * 0.6 : H * 1.06;
        const centerY = framing === 'half' ? H * 0.72 : H * 0.5;
        const dist = (viewH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const fitW = (W * 1.25 / camera.aspect / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const z = Math.max(dist, fitW);
        camera.position.set(0, centerY + H * 0.03, z);
        camera.lookAt(0, centerY, 0);
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);

      // Drag to turn the teacher in 3D
      let dragYaw = 0, dragging = false, lastX = 0;
      const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; };
      const move = (e: PointerEvent) => { if (dragging) { dragYaw = THREE.MathUtils.clamp(dragYaw + (e.clientX - lastX) * 0.006, -0.55, 0.55); lastX = e.clientX; } };
      const up = () => { dragging = false; };
      renderer.domElement.addEventListener('pointerdown', down);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);

      let visible = true;
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
      io.observe(host);

      const damp = (a: number, b: number, k: number, dt: number) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-k * dt));
      let raf = 0, last = performance.now(), t = 0;
      let open = 0, round = 0, lid = 0, blinkT = -1, nextBlink = 1.2, dbl = false;
      let gx = 0, gy = 0, tgx = 0, tgy = 0, nextGaze = 0.8, brow = 0;
      let pitch = 0, yaw = 0, roll = 0, lean = 0, turn = 0, bounce = 0, shift = 0, sway = 0;
      let lastFaceKey = '';

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        if (!visible) { last = now; return; }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        t += reduceMotion ? dt * 0.3 : dt;
        const { gesture: g, state: st, boardSide: bs } = live.current;
        const sf = getSpeechFrame();
        const speaking = st === 'speaking' || sf.active;
        const side = bs === 'left' ? -1 : 1;

        // ── Lip-sync
        open = damp(open, speaking ? sf.mouth : 0, 24, dt);
        round = damp(round, speaking ? sf.rounded : 0, 14, dt);

        // ── Body language per gesture/state
        let tPitch = Math.sin(t * 1.05) * 0.02, tYaw = Math.sin(t * 0.6) * 0.04, tRoll = Math.sin(t * 0.75) * 0.025;
        let tLean = Math.sin(t * 0.5) * 0.006, tTurn = 0, tBounce = 0, tBrow = 0, tShift = 0, tSway = Math.sin(t * 0.7) * 0.004;
        if (speaking) {
          tPitch += open * 0.07 + Math.sin(t * 3.1) * 0.015; // emphasis nods
          tBrow = open > 0.55 ? 1 : 0;
        }
        switch (g) {
          case 'point':
            tLean += 0.05 * side; tTurn = 0.34 * side; tYaw += 0.36 * side; tRoll += -0.05 * side; tShift = 0.05 * side; tPitch += Math.sin(t * 2.4) * 0.03; break;
          case 'write':
            tLean += 0.06 * side; tTurn = 0.4 * side; tYaw += 0.4 * side; tPitch += 0.06 + Math.sin(t * 5.5) * 0.025; tShift = 0.07 * side; tSway += Math.sin(t * 5.5) * 0.012; break;
          case 'explain':
            tYaw += Math.sin(t * 1.3) * 0.09; tLean += Math.sin(t * 1.3) * 0.014; tSway += Math.sin(t * 0.9) * 0.02; tShift = Math.sin(t * 0.55) * 0.02; break;
          case 'think':
            tPitch -= 0.1; tRoll += 0.09; tYaw -= 0.08; break;
          case 'listen':
            tRoll += 0.1; tPitch += 0.05; tLean += 0.01; break;
          case 'count': case 'celebrate': case 'wave':
            tBounce = Math.abs(Math.sin(t * 4.2)) * 6; tRoll += Math.sin(t * 4.2) * 0.05; tBrow = 1; break;
        }
        if (st === 'thinking') { tPitch -= 0.08; tRoll += 0.07; tBrow = -0.6; }
        if (st === 'listening') { tRoll += 0.08; tPitch += 0.04; }

        pitch = damp(pitch, tPitch, 6, dt); yaw = damp(yaw, tYaw, 5, dt); roll = damp(roll, tRoll, 5, dt);
        lean = damp(lean, tLean, 4, dt); turn = damp(turn, tTurn + dragYaw, 4, dt);
        bounce = damp(bounce, tBounce, 10, dt); brow = damp(brow, tBrow, 8, dt);
        shift = damp(shift, tShift, 3, dt); sway = damp(sway, tSway, 6, dt);

        const u = material.uniforms;
        (u.uHead.value as THREE.Vector3).set(pitch, yaw, roll);
        u.uBreath.value = Math.sin(t * 1.55);
        u.uLean.value = lean + sway;
        u.uBounce.value = bounce;
        figure.rotation.y = turn;
        figure.position.x = shift * W;

        // ── Eyes: blinks + saccades
        nextBlink -= dt;
        if (nextBlink <= 0 && blinkT < 0) { blinkT = 0; dbl = Math.random() < 0.2; }
        let lidT = st === 'thinking' ? 0.18 : 0;
        if (blinkT >= 0) {
          blinkT += dt;
          const p = blinkT / 0.15;
          lidT = p < 0.45 ? p / 0.45 : Math.max(0, 1 - (p - 0.45) / 0.55);
          if (p >= 1) { blinkT = dbl ? 0 : -1; dbl = false; nextBlink = 2.2 + Math.random() * 3.6; }
        }
        lid = lidT;
        nextGaze -= dt;
        if (nextGaze <= 0) {
          nextGaze = 0.7 + Math.random() * 2.4;
          if (g === 'point' || g === 'write') { tgx = side; tgy = 0; }
          else if (st === 'thinking' || g === 'think') { tgx = -0.6; tgy = -1; }
          else { tgx = (Math.random() - 0.5) * 1.2; tgy = (Math.random() - 0.5) * 0.6; }
        }
        gx = damp(gx, tgx, 20, dt); gy = damp(gy, tgy, 20, dt);

        const key = `${open.toFixed(2)}|${round.toFixed(2)}|${lid.toFixed(2)}|${gx.toFixed(2)}|${gy.toFixed(2)}|${brow.toFixed(2)}`;
        if (key !== lastFaceKey) { drawFace(open, round, lid, gx, gy, brow); lastFaceKey = key; }

        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect(); io.disconnect();
        renderer.domElement.removeEventListener('pointerdown', down);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        geo.dispose(); material.dispose(); tex.dispose(); depthTex.dispose(); faceTex.dispose();
        (shadow.material as THREE.MeshBasicMaterial).map?.dispose();
        (shadow.material as THREE.Material).dispose(); shadow.geometry.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => { disposed = true; cleanup(); };
  }, [teacher.id, framing]);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={`${teacher.name}, your ${teacher.role.toLowerCase()} teacher${state === 'speaking' ? ', speaking' : ''}`}
      className={`relative select-none cursor-grab active:cursor-grabbing ${className}`}
    />
  );
}
