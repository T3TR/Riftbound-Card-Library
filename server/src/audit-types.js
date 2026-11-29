// npm run audit:types: checks every card's type, supertype and tags in data/cards.json (as the
// app shows them, corrections applied) against the type in Riot's own image description, OpenRift's
// catalog (one request) and Riftcodex (the older sets). Prints each disagreement, the fix where two
// sources agree against ours (or OpenRift's tags for a card that has none), and exits with 1 if
// there's anything to fix.
//   npm run audit:types -- --write          add the fixes to shared/card-corrections.json
//   npm run audit:types -- --set RAD        only one set
//   npm run audit:types -- --no-riftcodex   skip Riftcodex
//   npm run audit:types -- --cards file.json  check another cards.json
// The fixes take effect on the next sync (npm run sync, or Sync now in the app).
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllCards as fetchRiftcodex } from './sources/riftcodex.js';
import { addFixes, auditTypes, openriftByCode, riftcodexByCode } from './typeAudit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const onlySet = arg('--set')?.toUpperCase() ?? null;
const cardsFile = arg('--cards') ?? path.resolve(__dirname, '../../data/cards.json');
const CORRECTIONS = path.resolve(__dirname, '../../shared/card-corrections.json');

const raw = JSON.parse(await readFile(cardsFile, 'utf8'));
const cards = (Array.isArray(raw) ? raw : raw.cards).filter((c) => !onlySet || c.set?.set_id === onlySet);
console.log(`Checking ${cards.length} printings${onlySet ? ` in ${onlySet}` : ''}`);

const res = await fetch('https://openrift.app/api/v1/catalog?langs=EN', { headers: { 'User-Agent': 'rbdb (personal project)', Accept: 'application/json' }, signal: AbortSignal.timeout(120_000) });
if (!res.ok) throw new Error(`OpenRift catalog: HTTP ${res.status}`);
const openrift = openriftByCode(await res.json());
let riftcodex = new Map();
if (!args.includes('--no-riftcodex')) {
  try {
    riftcodex = riftcodexByCode(await fetchRiftcodex());
  } catch (err) {
    console.warn(`Riftcodex skipped: ${err.message}`);
  }
}
console.log(`OpenRift: ${openrift.size} printings; Riftcodex: ${riftcodex.size}`);

const findings = auditTypes(cards, { openrift, riftcodex });
const show = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : v ?? '–');
for (const field of ['type', 'supertype', 'tags']) {
  const rows = findings.filter((f) => f.field === field);
  if (!rows.length) continue;
  console.log(`\n${field}: ${rows.length}`);
  for (const f of rows) {
    const src = Object.entries(f.sources).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k} ${show(v)}`).join(', ');
    console.log(`  ${f.code} ${f.name}: ours ${show(f.ours)} | ${src}${f.fix ? `  -> ${show(f.fix)}` : '  (look)'}`);
  }
}
const fixes = findings.filter((f) => f.fix);
if (args.includes('--write') && fixes.length) {
  const corrections = JSON.parse(await readFile(CORRECTIONS, 'utf8'));
  const changed = addFixes(corrections, fixes);
  corrections.checked = new Date().toISOString().slice(0, 10);
  await writeFile(`${CORRECTIONS}.tmp`, `${JSON.stringify(corrections, null, 2)}\n`, 'utf8');
  await rename(`${CORRECTIONS}.tmp`, CORRECTIONS);
  console.log(`\nAdded ${changed} fixes to shared/card-corrections.json; run npm run sync to apply them.`);
}
console.log(fixes.length ? `\n${fixes.length} to fix (two sources agree against ours, or tags missing)${args.includes('--write') ? '' : '; --write adds them to shared/card-corrections.json'}` : '\nNothing to fix.');
process.exitCode = fixes.length && !args.includes('--write') ? 1 : 0;
