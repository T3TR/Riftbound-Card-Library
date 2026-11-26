// The deck builder's hover preview: a larger image of the card under the pointer, shown
// after a short pause, next to the cursor and always inside the window. Plain JS (the
// timer is injectable), unit-tested in hoverPreview.test.js; HoverPreview.vue draws it.
import { reactive } from 'vue';

export const PREVIEW_DELAY_MS = 300;
/** A window event the side nav sends when it opens over the page: hover previews hide. */
export const NAV_OPEN = 'rbdb:nav-open';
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

/**
 * A preview controller: enter() starts the delay, move() follows the pointer, leave() hides.
 * `owner` is the hovered element: the preview never shows (and leaveIf() hides it) once that
 * element is gone, e.g. when the page changes under the pointer before mouseleave can fire.
 */
export function createHoverPreview({ delay = PREVIEW_DELAY_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const state = reactive({ card: null, visible: false, x: 0, y: 0 });
  let timer = 0;
  let owner = null;
  const cancel = () => {
    clearTimer(timer);
    timer = 0;
  };
  const leave = () => {
    cancel();
    owner = null;
    state.visible = false;
    state.card = null;
  };
  return {
    state,
    enter(card, pointer, el = null) {
      cancel();
      owner = el;
      state.visible = false;
      state.card = card;
      state.x = pointer.x;
      state.y = pointer.y;
      if (card) {
        timer = setTimer(() => {
          if (owner && owner.isConnected === false) return leave(); // its tile went away meanwhile
          state.visible = true;
        }, delay);
      }
    },
    move(pointer) {
      state.x = pointer.x;
      state.y = pointer.y;
    },
    leave,
    /** Hide if `el` is the hovered element (a tile being unmounted), or if there's no owner left. */
    leaveIf(el) {
      if (!owner || owner === el || owner.isConnected === false) leave();
    },
    /** Hide unless `target` (what the pointer is over now) is inside the hovered element. */
    leaveOutside(target) {
      if ((state.card || state.visible) && owner && !owner.contains(target)) leave();
    },
  };
}

/** The one preview the app shows (HoverPreview.vue in App.vue). */
export const hoverPreview = createHoverPreview();

/**
 * Hide the preview on anything that changes what's under the pointer: a route change, the
 * window losing focus, scrolling, or a press anywhere. Returns a function that removes them.
 */
export function bindPreviewCleanup(preview = hoverPreview, target = typeof window === 'undefined' ? null : window) {
  if (!target) return () => {};
  const hide = () => preview.leave();
  // Something opening over the card (the side nav) moves what's under the pointer without a mouseleave
  const over = (e) => preview.leaveOutside?.(e.target);
  const events = [['hashchange', false], ['popstate', false], ['blur', false], ['scroll', true], ['pointerdown', true], ['wheel', true], ['keydown', true], [NAV_OPEN, false]];
  for (const [type, capture] of events) target.addEventListener(type, hide, { capture, passive: true });
  target.addEventListener('pointerover', over, { capture: true, passive: true });
  return () => {
    events.forEach(([type, capture]) => target.removeEventListener(type, hide, { capture }));
    target.removeEventListener('pointerover', over, { capture: true });
  };
}
