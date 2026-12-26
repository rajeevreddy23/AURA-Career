/**
 * Frame director for the teacher clips. Each clip holds distinct actions (open hands, pointing,
 * counting, a raised hand, resting). We play the part that matches what the teacher is doing, walk
 * through the in-between frames when the action changes, and while speaking prefer the frame whose
 * drawn mouth matches how loud the voice is.
 */
export type Action = 'rest' | 'explain' | 'point' | 'count' | 'wave' | 'celebrate' | 'think';
export type Range = [number, number];

/** Frame ranges read off the artwork in public/teachers/frames. */
export const ACTIONS: Record<string, Record<Action, Range>> = {
  pravalika: { rest: [68, 79], explain: [0, 14], point: [16, 34], count: [40, 50], wave: [52, 60], celebrate: [56, 66], think: [70, 79] },
  rajeev:    { rest: [68, 79], explain: [2, 16], point: [20, 34], count: [36, 52], wave: [55, 63], celebrate: [55, 63], think: [40, 48] },
  srihita:   { rest: [70, 79], explain: [2, 14], point: [20, 31], count: [32, 42], wave: [59, 67], celebrate: [46, 54], think: [54, 59] },
  madhu:     { rest: [70, 79], explain: [2, 14], point: [18, 30], count: [32, 42], wave: [58, 66], celebrate: [46, 54], think: [50, 55] },
  navya:     { rest: [68, 79], explain: [2, 14], point: [22, 34], count: [36, 46], wave: [54, 60], celebrate: [52, 60], think: [62, 70] },
};

export function actionFor(state: string, gesture: string): Action {
  if (state === 'thinking') return 'think';
  if (state === 'listening') return 'rest';
  if (gesture === 'point' || gesture === 'write') return 'point';
  if (gesture === 'count' || gesture === 'wave' || gesture === 'celebrate') return gesture;
  if (gesture === 'think') return 'think';
  return state === 'speaking' || gesture === 'explain' ? 'explain' : 'rest';
}

export interface Playhead { i: number; dir: 1 | -1; held: number }

/** One animation tick. voice is the loudness 0..1 while speaking, or null when silent. */
export function step(head: Playhead, [lo, hi]: Range, open: number[], voice: number | null): Playhead {
  const { i } = head;
  // changing action: travel there through the clip instead of jumping
  if (i < lo) return { i: Math.min(lo, i + 3), dir: 1, held: 0 };
  if (i > hi) return { i: Math.max(hi, i - 3), dir: -1, held: 0 };
  const dir: 1 | -1 = i >= hi ? -1 : i <= lo ? 1 : head.dir;
  const inside = (x: number) => Math.max(lo, Math.min(hi, x));

  if (voice === null) {
    // quiet: drift back and forth, skipping frames with a wide open mouth
    let x = inside(i + dir);
    while (open[x] > 0.55 && x > lo && x < hi) x += dir;
    return { i: open[x] > 0.55 ? i : x, dir: open[x] > 0.55 ? (-dir as 1 | -1) : dir, held: 0 };
  }

  const want = voice < 0.08 ? 0 : Math.min(1, voice);
  if (want === 0 && open[i] >= 0 && open[i] < 0.2) return { i, dir, held: head.held + 1 };
  let best = inside(i + dir), score = Infinity;
  for (const k of [1, 2, 0, 3, -1]) {
    if (k === 0 && head.held >= 2) continue; // never freeze while the voice is going
    const x = inside(i + dir * k);
    const miss = open[x] < 0 ? 0.9 : Math.abs(open[x] - want);
    const s = miss + Math.abs(k - 1) * 0.045;
    if (s < score) { score = s; best = x; }
  }
  return { i: best, dir, held: best === i ? head.held + 1 : 0 };
}

export interface Pose { x: number; y: number; rot: number; scale: number }

/** Whole-body movement layered on the frames. t is seconds, voice 0..1; x and y are pixels, rot degrees. */
export function bodyPose(state: string, gesture: string, t: number, voice: number): Pose {
  const breathe = 1 + Math.sin(t * 1.7) * 0.006;
  const p: Pose = { x: Math.sin(t * 0.45) * 2, y: 0, rot: Math.sin(t * 0.9) * 0.45, scale: breathe };
  if (state === 'listening') { p.scale += 0.018; p.x += 5; p.rot = 1.2; p.y = Math.max(0, Math.sin(t * 2.4)) * 4; } // leans in and nods
  else if (state === 'thinking') { p.rot = -1.6 + Math.sin(t * 0.8) * 0.5; p.x = -5 + Math.sin(t * 0.6) * 3; }
  else if (state === 'speaking') { p.x = Math.sin(t * 0.45) * 5; p.rot = Math.sin(t * 0.9) * 0.9; p.y = -voice * 5; p.scale += voice * 0.006; }
  // the board is on the teacher's right
  if (gesture === 'point' || gesture === 'write') { p.x += 10; p.rot += 1.1; }
  if (gesture === 'wave') p.rot += Math.sin(t * 6) * 0.9;
  if (gesture === 'celebrate') p.y -= Math.abs(Math.sin(t * 5)) * 9;
  return p;
}
