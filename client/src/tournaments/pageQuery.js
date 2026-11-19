// Page settings kept in the URL's query string (?range=6m, ?nodecks=1), next to the
// hash route, so a link or a reload keeps them.
export function readQuery(key) {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(key);
}

/** Set (or, with null, remove) one query value without a new history entry. */
export function writeQuery(key, value) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (value == null) params.delete(key);
  else params.set(key, value);
  const search = params.toString();
  const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, '', url);
}
