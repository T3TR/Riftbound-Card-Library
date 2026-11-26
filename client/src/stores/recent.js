// The recent-pages trail, kept up to date on every route change (the hash; a query-only change
// is the same place) and remembered in localStorage. See nav/recent.js for the rules.
import { ref } from 'vue';
import { loadTrail, placeOf, saveTrail, visit } from '../nav/recent.js';

export const recentTrail = ref(loadTrail());

/** Record the current location. */
export function trackLocation(hash = typeof window === 'undefined' ? '' : window.location.hash) {
  const next = visit(recentTrail.value, placeOf(hash));
  const same = next.length === recentTrail.value.length && next.every((p, i) => JSON.stringify(p) === JSON.stringify(recentTrail.value[i]));
  if (same) return;
  recentTrail.value = next;
  saveTrail(next);
}

if (typeof window !== 'undefined') {
  trackLocation();
  window.addEventListener('hashchange', () => trackLocation());
}
