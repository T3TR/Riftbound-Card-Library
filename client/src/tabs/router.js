// Minimal hash router: #/<tab>[/<sub>[/<item>]], e.g. #/cards, #/library/combos/burn.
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

const partsOf = (hash) => String(hash ?? '').replace(/^#\/?/, '').split('?')[0].split('/');

/** The part after the tab: "#/library/synergies" -> "synergies" ("#/decks" -> "decks"). */
export function subFromHash(hash) {
  const parts = partsOf(hash);
  return TAB_ALIASES[parts[0]] ? parts[0] : (parts[1] ?? '');
}

/** The item after the sub-page: "#/library/combos/burn" -> "burn" ("#/decks/x" -> "x"). */
export function itemFromHash(hash) {
  const parts = partsOf(hash);
  const raw = TAB_ALIASES[parts[0]] ? parts[1] : parts[2];
  return raw ? decodeURIComponent(raw) : '';
}

export function tabHref(id) {
  return `#/${id}`;
}

const activeTabId = ref(typeof window === 'undefined' ? DEFAULT_TAB : tabFromHash(window.location.hash));
const activeSub = ref(typeof window === 'undefined' ? '' : subFromHash(window.location.hash));
const activeItem = ref(typeof window === 'undefined' ? '' : itemFromHash(window.location.hash));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    activeTabId.value = tabFromHash(window.location.hash);
    activeSub.value = subFromHash(window.location.hash);
    activeItem.value = itemFromHash(window.location.hash);
  });
}

export const router = {
  activeTabId,
  activeSub, // a tab's own sub-page, e.g. the Library's "decks", "combos" or "synergies"
  activeItem, // the open item on that page (a deck or grouping id)

  activeTab: computed(() => findTab(activeTabId.value)),
  /** Switch tabs programmatically (links in the tab bar use plain hrefs). */
  go(id) {
    if (!findTab(id)) return;
    window.location.hash = tabHref(id);
  },
};
