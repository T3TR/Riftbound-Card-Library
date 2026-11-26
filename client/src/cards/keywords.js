// What each keyword looks like and means, for the card text.
//
// Shapes and colours follow the League of Legends Wiki's Riftbound keyword styles
// (https://wiki.leagueoflegends.com/en-us/Riftbound:Keywords, CC BY-SA), which copy the
// printed cards: a slanted label, or one with an arrow point for keywords that lead into
// more text (Level, Legion, Deathknell, Empowered). The meanings are short summaries of
// the wiki's rules text, written with the app's icon codes; {n} is the keyword's number
// ("Assault 2"), 1 when none is printed.
//
// shape: 'slant' | 'arrow'; color: 'pink' | 'teal' | 'lime' | 'grey'

export const KEYWORDS = {
  Accelerate: { color: 'teal', kind: 'Unit ability', text: 'As you play me, you may pay :rb_energy_1: and 1 power of my domain as an additional cost. If you do, I enter ready.' },
  Action: { color: 'teal', kind: 'Speed', text: 'Play on your turn or in showdowns.' },
  Ambush: { color: 'teal', kind: 'Passive ability', text: 'I may be played to a battlefield where you control units, and I have Reaction while being played there.' },
  Assault: { color: 'pink', kind: 'Passive ability', text: 'While I am an attacker, I have +{n} :rb_might:.' },
  Backline: { color: 'pink', kind: 'Passive ability', text: 'I must be assigned lethal damage after every other friendly unit without Backline.' },
  Buff: { color: 'grey', kind: 'Game action', text: 'Give the unit a buff: +1 :rb_might:. A unit can have only one buff.' },
  Burn: { color: 'grey', kind: 'Game action', text: 'Put the top {n} cards of the player\'s Main Deck into their trash.' },
  Deathknell: { shape: 'arrow', color: 'lime', kind: 'Triggered ability', text: 'When I die, do the effect that follows.' },
  Deflect: { color: 'lime', kind: 'Passive ability', text: 'Spells and abilities an opponent controls that choose me cost {n} :rb_rune_rainbow: more.' },
  Deploy: { color: 'teal', kind: 'Passive and triggered ability', text: 'Play this only to a battlefield. When an opponent holds there, kill this.' },
  Disarm: { color: 'pink', kind: 'Triggered ability', text: 'When I attack, give an enemy unit -1 :rb_might: this turn.' },
  Empower: { color: 'grey', kind: 'Activated ability', text: 'Pay the cost: this becomes Empowered. Only if it isn\'t already.' },
  Empowered: { shape: 'arrow', color: 'lime', kind: 'Dependent keyword', text: 'While this is Empowered, it gains the text that follows.' },
  Equip: { color: 'grey', kind: 'Activated ability', text: 'Pay the cost: attach this gear to a unit you control.' },
  Flow: { color: 'teal', kind: 'Passive ability', text: 'You may play this from your trash for its Flow cost. Then banish it.' },
  Ganking: { color: 'lime', kind: 'Passive ability', text: 'I may move from one battlefield to another with a standard move.' },
  Hidden: { color: 'teal', kind: 'Permissive', text: 'Pay :rb_rune_rainbow: to hide this facedown at a battlefield you control. From your next turn it has Reaction and you may play it for free.' },
  Hunt: { color: 'lime', kind: 'Triggered ability', text: 'When I conquer or hold, gain {n} XP.' },
  Legion: { shape: 'arrow', color: 'teal', kind: 'Dependent ability', text: 'If you have played another card this turn, this gains the text that follows.' },
  Level: { shape: 'arrow', color: 'lime', kind: 'Dependent keyword', text: 'While you have {n} or more XP, this gains the text that follows.' },
  Mighty: { color: 'grey', kind: 'Condition', text: 'A unit is Mighty while it has 5 or more :rb_might:.' },
  Predict: { color: 'grey', kind: 'Game action', text: 'Look at the top {n} cards of your Main Deck. Recycle any of them and put the rest back in any order.' },
  'Quick-Draw': { color: 'teal', kind: 'Triggered ability', text: 'This has Reaction. When you play it, attach it to a unit you control.' },
  Reaction: { color: 'teal', kind: 'Speed', text: 'Play any time, even before spells and abilities resolve.' },
  Repeat: { color: 'teal', kind: 'Optional additional cost', text: 'As you play this, you may also pay the Repeat cost. If you do, do its effect one more time.' },
  Shield: { color: 'pink', kind: 'Passive ability', text: 'While I am a defender, I have +{n} :rb_might:.' },
  'Show Off': { color: 'teal', kind: 'Passive ability', text: 'As you play this, you may reveal the named kind of card from your hand, or pick a friendly one.' },
  Tank: { color: 'pink', kind: 'Passive ability', text: 'I must be assigned lethal damage before every other friendly unit without Tank.' },
  Temporary: { color: 'lime', kind: 'Triggered ability', text: 'At the start of its controller\'s Beginning Phase, before scoring, kill this.' },
  Unique: { color: 'grey', kind: 'Deck rule', text: 'A deck can have only one card with this name.' },
  Vision: { color: 'grey', kind: 'Triggered ability', text: 'When this is played, Predict.' },
  Weaponmaster: { color: 'grey', kind: 'Triggered ability', text: 'When you play me, you may attach an Equipment you control to me, paying its Equip cost minus :rb_rune_rainbow:.' },
};

/** Look-up for a keyword as printed ("Assault 2", "ADD"): style plus its meaning, if known */
export function keywordInfo(value) {
  const m = String(value).trim().match(/^(.*?)(?:\s+(\d+|X))?$/i);
  const base = m[1];
  const key = Object.keys(KEYWORDS).find((k) => k.toLowerCase() === base.toLowerCase());
  const def = key ? KEYWORDS[key] : null;
  return {
    name: key ?? base,
    shape: def?.shape ?? 'slant',
    color: def?.color ?? 'grey',
    kind: def?.kind ?? null,
    text: def ? def.text.replaceAll('{n}', m[2] ?? '1') : null,
  };
}
