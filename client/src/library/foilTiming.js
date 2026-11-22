// The foil shimmer's timing per tile: a random cycle (about 4, 5.5 or 7 seconds; each has its own
// keyframes so the sweep itself always takes about 1.9 s) and a random start within it, so foil
// cards don't all sweep together. Set once per tile (kept by its key) as CSS custom properties:
// the animation still only moves a transform, on the compositor.
export const FOIL_CYCLES = [
  { name: 'foil-sweep-4', seconds: 4 },
  { name: 'foil-sweep-55', seconds: 5.5 },
  { name: 'foil-sweep-7', seconds: 7 },
];
const timings = new Map(); // tile key -> its style

/** { '--foil-anim', '--foil-cycle', '--foil-delay' } for a tile, the same every time for one key. */
export function foilTiming(key, random = Math.random) {
  let t = timings.get(key);
  if (!t) {
    const cycle = FOIL_CYCLES[Math.min(FOIL_CYCLES.length - 1, Math.floor(random() * FOIL_CYCLES.length))];
    t = { '--foil-anim': cycle.name, '--foil-cycle': `${cycle.seconds}s`, '--foil-delay': `${(-random() * cycle.seconds).toFixed(2)}s` };
    timings.set(key, t);
  }
  return t;
}
