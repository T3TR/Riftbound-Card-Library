// The side nav's deck and group lists: newest saved first. After an autosave the saved item
// moves to the top straight away, with its new name and card count (unit-tested in listOrder.test.js).

/** The list with `saved`'s row updated (name, updatedAt, summary fields) and re-sorted, newest first. */
export function touchRow(list, saved, summary = () => ({})) {
  const rows = list.map((row) => (row.id === saved.id ? { ...row, name: saved.name, updatedAt: saved.updatedAt, ...summary(saved) } : row));
  return rows.sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
}

/** What the server's list shows for each kind (server/src/library.js deckSummary / groupSummary). */
export const deckRowSummary = (d) => ({ cardCount: (d.main?.length ?? 0) + (d.champion ? 1 : 0) });
export const groupRowSummary = (g) => ({ cardCount: g.cards?.length ?? 0 });
