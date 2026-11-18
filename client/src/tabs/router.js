// Minimal hash router for top-level tabs (#/cards, #/decks, ...).
// The hash keeps routing separate from the query string, which views like
// Cards use for their own bookmarkable state, and works under file:// for a
// future Electron build.
import { computed, ref } from 'vue';
import { DEFAULT_TAB, TAB_ALIASES, findTab } from './index.js';

/** Tab id from a location hash; unknown or empty hashes fall back to the default tab. */
export function tabFromHash(hash) {
  const raw = String(hash ?? '').replace(/^#\/?/, '').split(/[/?]/)[0];
  const id = TAB_ALIASES[raw] ?? raw;
  return findTab(id) ? id : DEFAULT_TAB;
}

/** The part after the tab: "#/library/synergies" -> "synergies" ("#/decks" -> "decks"). */
export function subFromHash(hash) {
  const parts = String(hash ?? '').replace(/^#\/?/, '').split('?')[0].split('/');
  return TAB_ALIASES[parts[0]] ? parts[0] : (parts[1] ?? '');
}

export function tabHref(id) {
  return `#/${id}`;
}

const activeTabId = ref(typeof window === 'undefined' ? DEFAULT_TAB : tabFromHash(window.location.hash));
const activeSub = ref(typeof window === 'undefined' ? '' : subFromHash(window.location.hash));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    activeTabId.value = tabFromHash(window.location.hash);
    activeSub.value = subFromHash(window.location.hash);
  });
}

export const router = {
  activeTabId,
  activeSub, // a tab's own sub-page, e.g. the Library's "decks" or "synergies"

  activeTab: computed(() => findTab(activeTabId.value)),
  /** Switch tabs programmatically (links in the tab bar use plain hrefs). */
  go(id) {
    if (!findTab(id)) return;
    window.location.hash = tabHref(id);
  },
};
