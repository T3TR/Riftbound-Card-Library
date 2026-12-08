// Tests for the tag lists (data/tags.json): Default + Custom per kind, adding a tag, the routes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { DEFAULT_TAGS, TAG_KINDS, addTag, readTags, tagsRouter, validateTag } from '../src/tags.js';

const temp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tags-'));
  return { file: path.join(dir, 'tags.json'), done: () => rmSync(dir, { recursive: true, force: true }) };
};

test('the default lists, with colours', () => {
  assert.deepEqual(TAG_KINDS, ['DECK_TAGS', 'SYNERGY_TAGS', 'COMBO_TAGS']);
  assert.deepEqual(DEFAULT_TAGS.SYNERGY_TAGS.map((t) => t.name), ['Card Draw', 'Combat Tricks', 'Removal', 'Value']);
  assert.deepEqual(DEFAULT_TAGS.COMBO_TAGS.map((t) => t.name), ['Units', 'Might', 'Moves', 'Draws', 'Energy', 'Power']);
  for (const kind of TAG_KINDS) for (const t of DEFAULT_TAGS[kind]) assert.match(t.color, /^#[0-9a-f]{6}$/);
});

test('validateTag: a trimmed name and a hex colour', () => {
  assert.deepEqual(validateTag({ name: '  Ramp   deck ', color: '#ABCDEF', extra: 1 }), { name: 'Ramp deck', color: '#abcdef' });
  assert.throws(() => validateTag({ name: ' ', color: '#abcdef' }), /needs a name/);
  assert.throws(() => validateTag({ name: 'x', color: 'red' }), /hex code/);
  assert.throws(() => validateTag({ name: 'a'.repeat(31), color: '#abcdef' }), /at most 30/);
});

test('custom tags: added to their kind, saved with the defaults, no repeats', async () => {
  const { file, done } = temp();
  try {
    const empty = await readTags(file);
    assert.deepEqual(empty.DECK_TAGS.Custom, []);
    assert.equal(empty.DECK_TAGS.Default.length, 6);
    const after = await addTag('COMBO_TAGS', { name: 'Ramp', color: '#112233' }, file);
    assert.deepEqual(after.COMBO_TAGS.Custom, [{ name: 'Ramp', color: '#112233' }]);
    assert.deepEqual(after.DECK_TAGS.Custom, []);
    const onDisk = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(onDisk.COMBO_TAGS), ['Default', 'Custom']);
    assert.deepEqual(onDisk.COMBO_TAGS.Custom, [{ name: 'Ramp', color: '#112233' }]);
    await assert.rejects(() => addTag('COMBO_TAGS', { name: 'ramp', color: '#000000' }, file), /already a tag/);
    await assert.rejects(() => addTag('COMBO_TAGS', { name: 'units', color: '#000000' }, file), /already a tag/); // a default
    await assert.rejects(() => addTag('NOPE', { name: 'x', color: '#000000' }, file), /Unknown tag list/);
    // A bad saved entry is skipped
    writeFileSync(file, JSON.stringify({ DECK_TAGS: { Custom: [{ name: 'Ok', color: '#010203' }, { name: 'Bad', color: 'blue' }] } }));
    assert.deepEqual((await readTags(file)).DECK_TAGS.Custom, [{ name: 'Ok', color: '#010203' }]);
  } finally {
    done();
  }
});

test('the routes', async () => {
  const { file, done } = temp();
  const app = express();
  app.use('/tags', tagsRouter(file));
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/tags`;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  try {
    assert.equal((await call('GET', '/')).body.SYNERGY_TAGS.Default[0].name, 'Card Draw');
    const made = await call('POST', '/DECK_TAGS', { name: 'Testing', color: '#00ff00' });
    assert.equal(made.status, 201);
    assert.deepEqual(made.body.DECK_TAGS.Custom, [{ name: 'Testing', color: '#00ff00' }]);
    assert.equal((await call('POST', '/DECK_TAGS', { name: 'testing', color: '#00ff00' })).status, 409);
    assert.equal((await call('POST', '/DECK_TAGS', { name: 'x', color: 'nope' })).status, 400);
    assert.equal((await call('POST', '/OTHER', { name: 'x', color: '#000000' })).status, 404);
  } finally {
    server.close();
    done();
  }
});
