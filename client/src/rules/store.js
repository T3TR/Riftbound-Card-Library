// The Core Rules, fetched once (GET /api/rules/core) and kept for the session. The server checks
// the Rules Hub's "last updated" date when it starts and downloads new rules only when it changed.
import { markRaw, reactive } from 'vue';

export const rulesStore = reactive({ core: null, loading: false, error: '' });

let loading = null;
export function loadCoreRules() {
  if (rulesStore.core) return Promise.resolve(rulesStore.core);
  rulesStore.loading = true;
  rulesStore.error = '';
  loading ??= fetch('/api/rules/core')
    .then((r) => (r.ok ? r.json() : r.json().then((b) => Promise.reject(new Error(b?.error ?? `${r.status} ${r.statusText}`)), () => Promise.reject(new Error(`${r.status} ${r.statusText}`)))))
    .then((body) => (rulesStore.core = markRaw(body)))
    .catch((err) => {
      rulesStore.error = err.message;
      throw err;
    })
    .finally(() => {
      rulesStore.loading = false;
      loading = null;
    });
  return loading;
}
