// The deck builder's runes stack fits the legend's height: the space between its tiles
// (negative when they must overlap). Unit-tested in stack.test.js.

/** The gap between `n` tiles of height `h` so they span `target` exactly (0 for a single tile). */
export function stackGap(target, h, n) {
  if (!(n > 1) || !(target > 0) || !(h > 0)) return 0;
  return Math.round(((target - n * h) / (n - 1)) * 10) / 10;
}
