// The foil shimmer's timing per tile, so foil cards don't sweep together. Each tile gets, from a
// real random source (crypto.getRandomValues), its own:
//   - cycle: 4.5 to 11 s, to the hundredth (effectively never a multiple of another tile's)
//   - sweep: 1.7 to 2.2 s, the time the bands take to cross the card
//   - start: anywhere in its cycle (a negative delay)
// The sweep's share of the cycle needs its own keyframes, so each tile gets a keyframes rule
// (added to one style sheet once per distinct timing). The animation still only moves a
// transform, on the compositor; tiles off screen are skipped (content-visibility on the grid).
// Set once per tile (kept by its key) as CSS custom properties.
export const CYCLE = { min: 4.5, max: 11 };
export const SWEEP = { min: 1.7, max: 2.2 };

/** A random number in [0, 1) from crypto (Math.random where there's no crypto). */
export function randomUnit() {
  const c = globalThis.crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  return Math.random();
}

/** The keyframes rule for a sweep share (0-100, two decimals): bottom right to top left, then still. */
export const keyframesFor = (name, share) =>
  `@keyframes ${name}{0%{transform:translate3d(50%,50%,0)}${share}%{transform:translate3d(-50%,-50%,0)}100%{transform:translate3d(-50%,-50%,0)}}`;

let sheet = null;
const added = new Set(); // keyframes names already in the sheet
function addKeyframes(name, share) {
  if (added.has(name) || typeof document === 'undefined') return;
  added.add(name);
  if (!sheet) {
    const style = document.createElement('style');
    style.id = 'foil-keyframes';
    document.head.appendChild(style);
    sheet = style.sheet;
  }
  try {
    sheet.insertRule(keyframesFor(name, share), sheet.cssRules.length);
  } catch {
    // a browser without the rule: the tile falls back to the default keyframes
  }
}

const timings = new Map(); // tile key -> its style

/** { '--foil-anim', '--foil-cycle', '--foil-delay' } for a tile, the same every time for one key. */
export function foilTiming(key, random = randomUnit) {
  let t = timings.get(key);
  if (!t) {
    const cycle = Math.round((CYCLE.min + random() * (CYCLE.max - CYCLE.min)) * 100) / 100;
    const sweep = SWEEP.min + random() * (SWEEP.max - SWEEP.min);
    const share = Math.round((sweep / cycle) * 10000) / 100; // two decimals of a percent
    const name = `foil-sweep-${String(share).replace('.', '_')}`;
    addKeyframes(name, share);
    t = { '--foil-anim': name, '--foil-cycle': `${cycle}s`, '--foil-delay': `${(-random() * cycle).toFixed(2)}s` };
    timings.set(key, t);
  }
  return t;
}
