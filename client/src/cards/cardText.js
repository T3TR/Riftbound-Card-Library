// Riot's rules text, split for display: plain text, icon codes (:rb_might:) and bracketed
// keywords ([Reaction], [Assault 2]). A keyword's reminder text, the parenthesis right after
// it ("[Reaction] (Play any time, ...)"), is taken out of the text and kept on the keyword,
// so the card detail can show it in a bubble instead.

const TOKEN = /(:rb_[a-z0-9_]+:)|\[([^\]\n]+)\]/g;
// Right after a keyword: an optional full stop or cost icons ("[Equip] :rb_rune_order: (...)"),
// spaces, then "( ... )"
const REMINDER = /^(\.?(?:[ \t]*:rb_[a-z0-9_]+:)*)[ \t]*\(([^()\n]*)\)/;

/** "Assault 2" -> "Assault"; "Reaction" -> "Reaction" */
export const keywordName = (keyword) => keyword.replace(/\s+(\d+|X)$/i, '').trim();
/** Keywords with a number (Assault 2) have reminders that depend on it */
const numbered = (keyword) => keywordName(keyword) !== keyword.trim();

/**
 * Split text into segments: { type: 'text', value }, { type: 'glyph', code },
 * { type: 'keyword', value, name, reminder }. With `reminders` false the reminder text
 * stays in the text.
 */
export function splitCardText(text, { reminders = true } = {}) {
  text = String(text ?? '');
  const out = [];
  let last = 0;
  const pushText = (value) => value && out.push({ type: 'text', value });
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    pushText(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) {
      out.push({ type: 'glyph', code: m[1] });
      continue;
    }
    const kw = { type: 'keyword', value: m[2], name: keywordName(m[2]), reminder: null };
    const r = reminders ? text.slice(last).match(REMINDER) : null;
    if (r) {
      kw.reminder = r[2].trim();
      out.push(kw);
      // Keep what sat between ("[Predict]." or the Equip cost): rewind to just after the keyword
      // and skip only the reminder, so the cost icons are still tokenised
      if (r[1]) {
        const keep = text.slice(last, last + r[1].length);
        if (!keep.includes(':rb_')) pushText(keep);
        else {
          text = text.slice(0, last + r[1].length) + text.slice(last + r[0].length);
          TOKEN.lastIndex = last;
          continue;
        }
      }
      last += r[0].length;
      TOKEN.lastIndex = last;
    } else out.push(kw);
  }
  pushText(text.slice(last));
  return out;
}

/**
 * Each keyword's reminder text from every card that prints it, so a keyword printed without
 * one (a second mention, a card that drops it) still gets its bubble. Numbered keywords are
 * left out: Assault 2 and Assault 3 have different reminders.
 */
export function reminderIndex(texts) {
  const index = new Map();
  for (const text of texts) {
    if (!text || !text.includes('[')) continue;
    for (const seg of splitCardText(text)) {
      if (seg.type === 'keyword' && seg.reminder && !numbered(seg.value) && !index.has(seg.name)) index.set(seg.name, seg.reminder);
    }
  }
  return index;
}

/**
 * Cut text into runs inside and outside reminder parentheses ("( ... )"), which the printed
 * cards set in italics: [{ text, reminder }]. Unbalanced parentheses stay plain text.
 */
export function splitReminderRuns(text) {
  text = String(text ?? '');
  const out = [];
  const re = /\([^()\n]*\)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), reminder: false });
    out.push({ text: m[0], reminder: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), reminder: false });
  return out;
}
