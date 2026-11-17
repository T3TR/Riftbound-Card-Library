// Legality of a card from `card.bans` (set by the server from shared/legality.json,
// on every printing of a banned card). A ban counts from its `effective` date, so
// announced bans switch on by themselves.

const PRIMARY = 'standard'; // Standard Constructed: the format the BANNED badge refers to

const fmtDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * @returns {{ banned: boolean, active: object[], upcoming: object[], summary: string }}
 *   banned   – banned in Standard Constructed today
 *   active / upcoming – ban entries in force / announced for a later date
 *   summary  – text for the detail panel's Legality row
 */
export function legalityOf(card, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const bans = card?.bans ?? [];
  const active = bans.filter((b) => !b.effective || b.effective <= today);
  const upcoming = bans.filter((b) => b.effective && b.effective > today);
  const banned = active.some((b) => b.format === PRIMARY);

  const labels = (list) => [...new Set(list.map((b) => b.formatLabel ?? b.format))].join(' and ');
  const parts = [];
  if (active.length) parts.push(`Banned in ${labels(active)}`);
  if (!banned) parts.unshift(active.length ? 'Legal in Standard Constructed' : 'Legal');
  if (upcoming.length) parts.push(`banned in ${labels(upcoming)} from ${fmtDate(upcoming[0].effective)}`);
  return { banned, active, upcoming, summary: parts.join(' · ') };
}
