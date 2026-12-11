// The app's hover preview: a larger image of the card under the pointer, shown after a short
// pause and always inside the window. It stays still: over the hovered card's image (centred on
// it), or beside a hovered name; only without an element does it sit by the pointer. Plain JS (the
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

/** A plain copy of an element's box (or null). */
const boxOf = (el) => {
  const r = el?.getBoundingClientRect?.();
  return r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
};
/** Is the hovered element a card image (the preview goes over it) rather than a name (beside it)? */
const isImage = (el) => Boolean(el && (el.tagName === 'IMG' || el.querySelector?.('img')));

/**
 * Where a still preview goes. Over a card image: centred on it. Beside a name: to its right (or
 * left when only that side has room), level with it. Always inside the viewport.
 */
export function anchoredPosition(box, size, viewport, over = true, gap = 12, margin = 8) {
  const clampX = (x) => Math.round(Math.max(margin, Math.min(x, viewport.width - margin - size.width)));
  const clampY = (y) => Math.round(Math.max(margin, Math.min(y, viewport.height - margin - size.height)));
  const top = clampY(box.top + box.height / 2 - size.height / 2);
  if (over) return { left: clampX(box.left + box.width / 2 - size.width / 2), top };
  const right = box.left + box.width + gap;
  const fitsRight = right + size.width <= viewport.width - margin;
  return { left: clampX(fitsRight ? right : box.left - gap - size.width), top };
}

/**
 * What's drawn over a card's image to be clicked or read (badges, copy counts, prices, the info
 * and bin buttons, a tile's own actions): while the pointer is on one of these, the preview
 * stays hidden so it doesn't cover them; back on the art, it shows again. Mark anything else
 * like that with data-no-preview.
 */
export const OVERLAY = '.variant-labels, .variant-stack, .price-labels, .tile-ctl, .tile-confirm, .deck-tile-actions, .ed-info, .ed-tile-count, .card-add, .card-actions, [data-no-preview]';

/**
 * A preview controller: enter() starts the delay, move() follows the pointer, leave() hides.
 * track(target) tells it what the pointer is over (the app does, for every element entered):
 * `blocked` while that's an overlay (OVERLAY) of the hovered element.
 * `owner` is the hovered element: the preview never shows (and leaveIf() hides it) once that
 * element is gone, e.g. when the page changes under the pointer before mouseleave can fire.
 */
export function createHoverPreview({ delay = PREVIEW_DELAY_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const state = reactive({ card: null, visible: false, x: 0, y: 0, box: null, over: true, blocked: false });
  let timer = 0;
  let owner = null;
  let pointerOn = null; // the element the pointer is over (track)
  const block = () => {
    const o = owner && pointerOn?.closest?.(OVERLAY);
    state.blocked = Boolean(o && owner.contains?.(o));
  };
  const cancel = () => {
    clearTimer(timer);
    timer = 0;
  };
  const leave = () => {
    cancel();
    owner = null;
    state.visible = false;
    state.card = null;
    state.box = null;
    state.blocked = false;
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
      state.box = boxOf(el);
      state.over = isImage(el);
      block(); // entered straight onto a badge or a button: hidden until the pointer is on the art
      if (card) {
        timer = setTimer(() => {
          if (owner && owner.isConnected === false) return leave(); // its tile went away meanwhile
          state.box = boxOf(owner) ?? state.box; // where it is now (it may have moved meanwhile)
          state.visible = true;
        }, delay);
      }
    },
    /** Follow the pointer: only a preview with no element to stay by. */
    move(pointer) {
      if (state.box) return;
      state.x = pointer.x;
      state.y = pointer.y;
    },
    leave,
    /** The pointer is now over `target`: hidden while that's one of the hovered card's overlays. */
    track(target) {
      pointerOn = target ?? null;
      block();
    },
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
  // (and what the pointer is over: the preview stays hidden over a card's badges and buttons)
  const over = (e) => {
    preview.leaveOutside?.(e.target);
    preview.track?.(e.target);
  };
  const events = [['hashchange', false], ['popstate', false], ['blur', false], ['scroll', true], ['pointerdown', true], ['wheel', true], ['keydown', true], [NAV_OPEN, false]];
  for (const [type, capture] of events) target.addEventListener(type, hide, { capture, passive: true });
  target.addEventListener('pointerover', over, { capture: true, passive: true });
  return () => {
    events.forEach(([type, capture]) => target.removeEventListener(type, hide, { capture }));
    target.removeEventListener('pointerover', over, { capture: true });
  };
}
