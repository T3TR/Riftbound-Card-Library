import { describe, expect, it } from 'vitest';
import { keywordName, reminderIndex, splitCardText } from './cardText.js';

describe('card text', () => {
  it('takes a keyword\'s reminder text out of the text', () => {
    const segs = splitCardText('[Reaction] (Play any time, even before spells and abilities resolve.)\nCounter a spell that costs no more than :rb_energy_4:.');
    expect(segs[0]).toEqual({ type: 'keyword', value: 'Reaction', name: 'Reaction', reminder: 'Play any time, even before spells and abilities resolve.' });
    expect(segs[1]).toEqual({ type: 'text', value: '\nCounter a spell that costs no more than ' });
    expect(segs[2]).toEqual({ type: 'glyph', code: ':rb_energy_4:' });
  });
  it('keeps the full stop after a keyword ("[Predict]. (...)")', () => {
    const segs = splitCardText('[Predict]. (Look at the top card of your Main Deck. You may recycle it.)');
    expect(segs.map((s) => s.type)).toEqual(['keyword', 'text']);
    expect(segs[0].reminder).toBe('Look at the top card of your Main Deck. You may recycle it.');
    expect(segs[1].value).toBe('.');
  });
  it('finds the reminder after an Equip cost, and keeps the cost', () => {
    const segs = splitCardText('[Equip] :rb_rune_order: (:rb_rune_order:: Attach this to a unit you control.)\nNext line.');
    expect(segs[0]).toMatchObject({ value: 'Equip', reminder: ':rb_rune_order:: Attach this to a unit you control.' });
    expect(segs.slice(1)).toEqual([
      { type: 'text', value: ' ' },
      { type: 'glyph', code: ':rb_rune_order:' },
      { type: 'text', value: '\nNext line.' },
    ]);
  });
  it('leaves a keyword without a reminder, and other parentheses, alone', () => {
    const segs = splitCardText('[Tank]\nWhen I attack, ready me. (Not a reminder: no keyword before it.)');
    expect(segs[0]).toMatchObject({ value: 'Tank', reminder: null });
    expect(segs[1].value).toContain('(Not a reminder');
  });
  it('can keep the reminder text in the text', () => {
    expect(splitCardText('[Reaction] (Play any time.)', { reminders: false }).map((s) => s.value)).toEqual(['Reaction', ' (Play any time.)']);
  });
  it('names numbered keywords without their number', () => {
    expect(keywordName('Assault 2')).toBe('Assault');
    expect(keywordName('Shield')).toBe('Shield');
  });
  it('indexes reminders from every card, except numbered keywords', () => {
    const idx = reminderIndex(['[Reaction] (Play any time.)', '[Assault 2] (+2 :rb_might: while I\'m an attacker.)', '[Reaction] (Other wording.)']);
    expect(idx.get('Reaction')).toBe('Play any time.');
    expect(idx.has('Assault')).toBe(false);
  });
});
