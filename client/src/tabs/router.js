// Minimal hash router for top-level tabs (#/cards, #/decks, ...).
// The hash keeps routing separate from the query string, which views like
// Cards use for their own bookmarkable state, and works under file:// for a
// future Electron build.
import { computed, ref } from 'vue';
import { DEFAULT_TAB, findTab } from './index.js';

/** Tab id from a location hash; unknown or empty hashes fall back to the default tab. */
export function tabFromHash(hash) {
  const id = String(hash ?? '').replace(/^#\/?/, '').split(/[/?]/)[0];
  return findTab(id) ? id : DEFAULT_TAB;
}

export function tabHref(id) {
  return `#/${id}`;
}

const activeTabId = ref(typeof window === 'undefined' ? DEFAULT_TAB : tabFromHash(window.location.hash));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    activeTabId.value = tabFromHash(window.location.hash);
  });
}

export const router = {
  activeTabId,
  activeTab: computed(() => findTab(activeTabId.value)),
  /** Switch tabs programmatically (links in the tab bar use plain hrefs). */
  go(id) {
    if (!findTab(id)) return;
    window.location.hash = tabHref(id);
  },
};
