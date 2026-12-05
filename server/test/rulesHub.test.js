import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articleLinks, cleanHtml, parseArticle, parseLegality, textOf } from '../src/sources/rulesHub.js';

const page = (blades) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { page: { title: 'T', blades } } } })}</script></html>`;
const rich = (body) => ({ type: 'articleRichText', richText: { type: 'html', body } });

const HUB = page([
  rich(`<p>Intro</p><h3>Constructed Format Legality</h3><p><i>Last updated: November 23, 2026</i></p><p>All sets are legal.</p>
<figure class="table"><table><tbody><tr><td><h4>Cards</h4><ul><li>Called Shot</li><li>Brynhir Thundersong&nbsp;</li></ul></td><td><h4>Battlefields</h4><ul><li>Reaver&rsquo;s Row</li></ul></td></tr></tbody></table></figure>
<h3>2v2 Constructed Legality</h3><p><meta><i>Last updated: November 23, 2026</i></p>
<figure class="table"><table><tbody><tr><td><h3>Legends</h3><ul><li>Master Yi, Wuju Bladesman</li></ul></td><td><h3>Cards</h3><ul><li>Called Shot</li></ul></td></tr></tbody></table></figure>
<h3>Core Rules</h3><p><a href="https://cdn.example/core.pdf">Core Rules</a> (<i>last updated: October 9, 2026</i>)</p>
<h3>Patch Notes</h3><p>Answers.</p><p><a href="https://x.example/core-pn/">Core Rules Patch Notes</a></p><p><a href="https://x.example/sf-pn/">Spiritforged Patch Notes</a></p>
<h3>Errata</h3><p><a href="https://x.example/origins/">Origins Errata</a></p><p><a href="https://x.example/radiance/">Radiance Errata</a></p>
<h3>Judges</h3><p><a href="https://judge.example/">judge test</a></p>`),
]);

test('reads each legality list with its date and one group per banned category', () => {
  const [standard, twoVtwo] = parseLegality(HUB);
  assert.equal(standard.title, 'Constructed Format Legality');
  assert.equal(standard.lastUpdated, 'November 23, 2026');
  assert.deepEqual(standard.intro, ['All sets are legal.']);
  assert.deepEqual(standard.groups, [
    { title: 'Cards', items: ['Called Shot', 'Brynhir Thundersong'] },
    { title: 'Battlefields', items: ['Reaver’s Row'] },
  ]);
  // Headings inside the table don't start new sections; a new category (Legends) is a new group
  assert.equal(twoVtwo.title, '2v2 Constructed Legality');
  assert.deepEqual(twoVtwo.groups.map((g) => g.title), ['Legends', 'Cards']);
});

test('lists the patch notes and errata links in the hub order, labelled by set', () => {
  assert.deepEqual(articleLinks(HUB, 'Patch Notes'), [
    { id: 'core-rules', label: 'Core Rules', url: 'https://x.example/core-pn/' },
    { id: 'spiritforged', label: 'Spiritforged', url: 'https://x.example/sf-pn/' },
  ]);
  assert.deepEqual(articleLinks(HUB, 'Errata').map((a) => a.label), ['Origins', 'Radiance']);
});

test('keeps only plain, safe markup from an article', () => {
  const html = cleanHtml(
    `<p><a href="https://cms.riotgames.com/edit"><meta></a></p><h1 style="color:red">Cards</h1><script>alert(1)</script>` +
      `<p class="x" onclick="evil()"><b>[NEW TEXT]</b>&nbsp;<i>Hidden</i></p><p>&nbsp;</p><div><span>Kept text</span></div>` +
      `<p><a href="javascript:alert(1)">bad</a> <a href="https://ok.example/">ok</a></p><img src="http://insecure/x.png"><img src="https://cdn/x.png" alt="A" onerror="x">`,
  );
  assert.equal(
    html,
    '<h2>Cards</h2><p><strong>[NEW TEXT]</strong>&nbsp;<em>Hidden</em></p>Kept text<p>bad <a href="https://ok.example/" target="_blank" rel="noopener noreferrer">ok</a></p><img src="https://cdn/x.png" alt="A" loading="lazy">',
  );
});

test('reads an article: masthead title and date, and its cleaned text', () => {
  const a = parseArticle(page([{ type: 'articleMasthead', title: 'Radiance Errata Updates', publishDate: '2026-10-09T16:00:00.000Z', description: 'Updates' }, rich('<p>Hey!</p>')]));
  assert.deepEqual(a, { title: 'Radiance Errata Updates', description: 'Updates', publishedAt: '2026-10-09T16:00:00.000Z', html: '<p>Hey!</p>' });
  assert.equal(parseArticle('<html>nothing</html>'), null);
  // The "[Download Card Errata]" link (a PDF of the same text) is left out
  const errata = parseArticle(page([rich('<p><a href="https://cdn/x.pdf">[Download Card Errata]</a></p><p>See <a href="https://x/">the FAQ</a>.</p>')]));
  assert.equal(errata.html, '<p>See <a href="https://x/" target="_blank" rel="noopener noreferrer">the FAQ</a>.</p>');
  assert.equal(textOf('Reaver&rsquo;s&nbsp;Row &#8211; <b>x</b>'), 'Reaver’s Row – x');
});
