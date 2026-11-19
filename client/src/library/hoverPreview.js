// The deck builder's hover preview: a larger image of the card under the pointer, shown
// after a short pause, next to the cursor and always inside the window. Plain JS (the
// timer is injectable), unit-tested in hoverPreview.test.js; HoverPreview.vue draws it.
import { reactive } from 'vue';

export const PREVIEW_DELAY_MS = 300;
export const PREVIEW_WIDTH = 300; // px, portrait; landscape cards are as wide as this is tall
const RATIO = 1039 / 744; // card height / width

/** The preview's size for a card: { width, height }. */
export function previewSize(card, width = PREVIEW_WIDTH) {
  const long = Math.round(width * RATIO);
  return card?.orientation === 'landscape' ? { width: long, height: width } : { width, height: long };
}

/**
 * Where to put the preview: to the right of the pointer, or to the left when only that side
 * has room (in a window too narrow for either, the roomier side), level with the pointer but
 * moved up or down to stay inside the viewport.
 */
export function previewPosition(pointer, size, viewport, gap = 16, margin = 8) {
  const right = pointer.x + gap;
  const leftSide = pointer.x - gap - size.width;
  const fitsRight = right + size.width <= viewport.width - margin;
  const fitsLeft = leftSide >= margin;
  let left = fitsRight || (!fitsLeft && viewport.width - pointer.x >= pointer.x) ? right : leftSide;
  left = Math.max(margin, Math.min(left, viewport.width - margin - size.width));
  let top = pointer.y - size.height / 2;
  top = Math.max(margin, Math.min(top, viewport.height - margin - size.height));
  return { left: Math.round(left), top: Math.round(top) };
}

/** A preview controller: enter() starts the delay, move() follows the pointer, leave() hides. */
export function createHoverPreview({ delay = PREVIEW_DELAY_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const state = reactive({ card: null, visible: false, x: 0, y: 0 });
  let timer = 0;
  const cancel = () => {
    clearTimer(timer);
    timer = 0;
  };
  return {
    state,
    enter(card, pointer) {
      cancel();
      state.visible = false;
      state.card = card;
      state.x = pointer.x;
      state.y = pointer.y;
      if (card) timer = setTimer(() => (state.visible = true), delay);
    },
    move(pointer) {
      state.x = pointer.x;
      state.y = pointer.y;
    },
    leave() {
      cancel();
      state.visible = false;
      state.card = null;
    },
  };
}

/** The one preview the app shows (HoverPreview.vue in App.vue). */
export const hoverPreview = createHoverPreview();
