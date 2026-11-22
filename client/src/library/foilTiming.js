// The foil shimmer's start per tile, so foil cards don't sweep together. Every tile repeats every
// 3 seconds (a 1.9 s sweep, then still), but each starts at its own random point in that cycle,
// drawn from a real random source (crypto.getRandomValues), not from its index or card id. Set
// once per tile (kept by its key) as a CSS custom property; the animation itself (style.css,
// foil-sweep) only moves a transform, on the compositor.
export const CYCLE_SECONDS = 3;
export const SWEEP_SECONDS = 1.9;

/** A random number in [0, 1) from crypto (Math.random where there's no crypto). */
export function randomUnit() {
  const c = globalThis.crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  return Math.random();
}

const timings = new Map(); // tile key -> its style

/** { '--foil-delay' } for a tile: a random start within the 3 s cycle, the same every time for one key. */
export function foilTiming(key, random = randomUnit) {
  let t = timings.get(key);
  if (!t) {
    t = { '--foil-delay': `${(-random() * CYCLE_SECONDS).toFixed(2)}s` };
    timings.set(key, t);
  }
  return t;
}
