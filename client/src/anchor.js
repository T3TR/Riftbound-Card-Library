// Keep a fixed-position popover attached to the element that opened it: it follows the
// anchor when the page or any scrolling container scrolls (and on resize), opens on the
// side with more room, is never taller than that room, and stays inside the viewport.
// Used by the "+" menu (AddToLibrary.vue). Placement itself is a pure function below.

const GAP = 6;
const MARGIN = 8;

/**
 * Where a popover goes beside an anchor rect, in viewport pixels.
 * @returns {{ left, top?, bottom?, maxHeight, up }} or null when the anchor is out of view
 */
export function placePopover(r, { width, viewW, viewH, maxHeight = 420, minHeight = 140, prefer = 260 }) {
  if (r.bottom <= 0 || r.top >= viewH || r.right <= 0 || r.left >= viewW) return null;
  const below = viewH - r.bottom - GAP - MARGIN;
  const above = r.top - GAP - MARGIN;
  const up = below < prefer && above > below;
  const room = Math.max(minHeight, Math.min(maxHeight, up ? above : below));
  const left = Math.max(MARGIN, Math.min(r.right - width, viewW - width - MARGIN));
  return up ? { left, bottom: viewH - r.top + GAP, maxHeight: room, up } : { left, top: r.bottom + GAP, maxHeight: room, up };
}

/**
 * Follow `anchor` with `popover`; calls onStyle(style) whenever it moves, and onLost()
 * when the anchor is removed or scrolled out of view. Returns a function that stops.
 */
export function anchorPopover(anchor, popover, { width, onStyle, onLost, maxHeight }) {
  let frame = 0;
  const place = () => {
    frame = 0;
    if (!anchor?.isConnected) return onLost?.();
    const p = placePopover(anchor.getBoundingClientRect(), { width, viewW: window.innerWidth, viewH: window.innerHeight, maxHeight });
    if (!p) return onLost?.();
    onStyle({
      left: `${p.left}px`,
      width: `${width}px`,
      maxHeight: `${p.maxHeight}px`,
      ...(p.up ? { bottom: `${p.bottom}px` } : { top: `${p.top}px` }),
    });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };
  place();
  window.addEventListener('scroll', schedule, true); // capture: any scrolling ancestor moves the anchor
  window.addEventListener('resize', schedule);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
  observer?.observe(document.documentElement);
  if (popover) observer?.observe(popover);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule, true);
    window.removeEventListener('resize', schedule);
    observer?.disconnect();
  };
}
