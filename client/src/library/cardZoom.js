// The Card Gallery's tile size (the magnifier next to the card count): 10% to 200% of the
// normal tile, remembered per viewer in localStorage. Plain JS, tested in cardZoom.test.js.
import { ref, watch } from 'vue';

export const ZOOM_MIN = 10;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 5;
export const ZOOM_DEFAULT = 100;
export const ZOOM_KEY = 'rbdb.galleryZoom';
export const BASE_TILE = 160; // px: the grid's normal minimum tile width
export const SMALL_TILE = 130; // px: below this, price and printing badges shrink
export const TINY_TILE = 90; // px: below this, price and printing badges hide (too small to read)

/** A zoom percentage within 10-200, on the 5% steps; anything unreadable is 100. */
export function clampZoom(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return ZOOM_DEFAULT;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(n / ZOOM_STEP) * ZOOM_STEP));
}

/** The saved zoom, or 100 (no storage, nothing saved, or storage blocked). */
export function loadZoom(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(ZOOM_KEY);
    return raw == null ? ZOOM_DEFAULT : clampZoom(raw);
  } catch {
    return ZOOM_DEFAULT;
  }
}

/** Save the zoom (100 clears it); a blocked storage is ignored. */
export function saveZoom(v, storage = globalThis.localStorage) {
  try {
    const z = clampZoom(v);
    if (z === ZOOM_DEFAULT) storage?.removeItem(ZOOM_KEY);
    else storage?.setItem(ZOOM_KEY, String(z));
  } catch {
    // private window or blocked site data: the zoom just isn't remembered
  }
}

/** The minimum tile width (px) at a zoom. */
export const tileWidth = (zoom) => Math.round((BASE_TILE * clampZoom(zoom)) / 100);

/** The gallery's zoom, shared by the magnifier and the grid; saved once the slider settles. */
export const galleryZoom = ref(loadZoom());
let saveTimer = 0;
watch(galleryZoom, (z) => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveZoom(z), 300);
});
