import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findCoreRulesLink, groupLines, parseRuleLines, refreshCoreRules, styleOfFont } from '../src/sources/rules.js';

const HUB = `<h3>Core Rules</h3><p>The Core Rules are the engine…</p>
<p><a target="_blank" rel="noopener" href="https://cdn.example/core.pdf">Core Rules</a> (<i>last updated: October 9, 2026</i>)</p>
<p><a href="https://cdn.example/tournament.pdf">Tournament Rules</a> (<i>last updated: October 9, 2026</i>)</p>`;

test('finds the Core Rules PDF link and its date on the hub page', () => {
  assert.deepEqual(findCoreRulesLink(HUB), { url: 'https://cdn.example/core.pdf', lastUpdated: 'October 9, 2026' });
  assert.equal(findCoreRulesLink('<p>nothing here</p>'), null);
});

test('reads bold and italic from font names', () => {
  assert.equal(styleOfFont('BCDGEE+Montserrat'), '');
  assert.equal(styleOfFont('BCDHEE+Montserrat,Bold'), 'b');
  assert.equal(styleOfFont('BCDJEE+Montserrat,Italic'), 'i');
  assert.equal(styleOfFont('BCDLEE+Montserrat,BoldItalic'), 'bi');
});

// Positioned items the way pdf.js gives them (y grows upwards)
const item = (x, y, str, { size = 8, style = '', width = str.length * 4 } = {}) => ({ x, y, str, size, style, width });

test('rebuilds numbered rules, headings, wrapped lines, examples and page breaks', () => {
  const page1 = groupLines([
    item(133, 753, 'Riftbound Core Rules', { size: 30 }),
    item(238, 729, 'Last Updated: 2026-10-09', { size: 12 }),
    item(44, 682, '100.', { size: 26 }),
    item(128, 682, 'Game Concepts', { size: 26 }),
    item(44, 650, '101.', { size: 11 }),
    item(128, 650, 'Deck Construction', { size: 11, style: 'b' }),
    item(44, 603, '103.'),
    item(128, 603, 'To play'),
    item(159, 603, 'Riftbound', { style: 'i', width: 40 }),
    item(199, 603, ', a player must have a'),
    item(128, 592, 'Main Deck.', { style: 'b' }),
    item(44, 571, '103.1.'),
    item(164, 571, 'Cards may indicate choices'),
    item(200, 549, 'Example:', { style: 'i', width: 34 }),
    item(240, 549, 'A unit reads in part'),
    item(200, 538, 'something more.'),
    item(44, 450, '144.3.c.1.'),
    item(236, 450, 'Exhausting counts as paying.'),
    item(272, 430, 'Example:', { style: 'i', width: 34 }),
    item(312, 430, 'Loose Cannon has the tag'),
  ]);
  const page2 = groupLines([item(272, 699, 'Jinx, so it works.'), item(44, 680, '800.', { size: 11 }), item(128, 680, 'Keywords', { size: 11 })]);
  const { title, lastUpdated, rules } = parseRuleLines([page1, page2]);
  assert.equal(title, 'Riftbound Core Rules');
  assert.equal(lastUpdated, '2026-10-09');
  assert.deepEqual(
    rules.map((r) => [r.id, r.depth, r.kind, r.title]),
    [
      ['100', 0, 'section', 'Game Concepts'],
      ['101', 0, 'topic', 'Deck Construction'],
      ['103', 0, 'rule', undefined],
      ['103.1', 1, 'rule', undefined],
      ['144.3.c.1', 3, 'rule', undefined],
      ['800', 0, 'section', 'Keywords'],
    ],
  );
  const rule103 = rules.find((r) => r.id === '103');
  assert.deepEqual(rule103.p, [{ r: [['To play '], ['Riftbound', 'i'], [', a player must have a '], ['Main Deck.', 'b']] }]);
  const ex = rules.find((r) => r.id === '103.1').p;
  assert.equal(ex.length, 2);
  assert.equal(ex[1].ex, true);
  assert.equal(ex[1].r.map((r) => r[0]).join(''), 'Example: A unit reads in part something more.');
  // The example carries on over the page break
  const deep = rules.find((r) => r.id === '144.3.c.1').p;
  assert.equal(deep[1].r.map((r) => r[0]).join(''), 'Example: Loose Cannon has the tag Jinx, so it works.');
});

test('refresh: keeps the saved copy when the hub date is unchanged, and on errors', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rules-'));
  const file = path.join(dir, 'core-rules.json');
  try {
    const failing = async () => ({ ok: false, status: 503 });
    const none = await refreshCoreRules({ fetchImpl: failing, file, log: () => {} });
    assert.equal(none.status, 'error');
    assert.equal(none.rules, null);

    const { writeFile } = await import('node:fs/promises');
    const saved = { version: 1, source: { lastUpdated: 'October 9, 2026' }, rules: [] };
    await writeFile(file, JSON.stringify(saved));
    const urls = [];
    const hubOnly = async (url) => (urls.push(url), { ok: true, text: async () => HUB });
    const current = await refreshCoreRules({ fetchImpl: hubOnly, file, log: () => {} });
    assert.equal(current.status, 'current');
    assert.deepEqual(current.rules, saved);
    assert.equal(urls.length, 1, 'only the hub page is fetched');

    const down = await refreshCoreRules({ fetchImpl: failing, file, log: () => {} });
    assert.equal(down.status, 'error');
    assert.deepEqual(down.rules, saved);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
