/**
 * Lip-sync from real artwork: instead of painting lips over the face, pick the animation frame
 * whose drawn mouth best matches how loud the voice is, staying close to the current frame so
 * the body movement remains continuous.
 */
const STEPS = [1, 2, 0, 3, 4];

export function nextFrame(current: number, open: number[], voice: number, held: number): number {
  const n = open.length;
  const want = voice < 0.08 ? 0 : Math.min(1, voice);
  // in a pause, rest on a closed mouth instead of running on
  if (want === 0 && open[current] >= 0 && open[current] < 0.12) return current;
  let best = (current + 1) % n, bestScore = Infinity;
  for (const step of STEPS) {
    if (step === 0 && held >= 2) continue; // never freeze while the voice is going
    const i = (current + step + n) % n;
    const o = open[i];
    const miss = o < 0 ? 0.9 : Math.abs(o - want);
    const jump = Math.abs(step - 1) * 0.045;
    if (miss + jump < bestScore) { bestScore = miss + jump; best = i; }
  }
  return best;
}
