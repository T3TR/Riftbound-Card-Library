// npm run audit:domains: checks every card's domain in data/cards.json (as the app shows
// it, corrections applied) against the printed card's banner colour, and the older sets
// against Riftcodex. Prints each disagreement and exits with 1 if there are any, so a
// sync can be checked before trusting Riot's new data. Read-only: it changes nothing.
//   npm run audit:domains -- --set RAD     only one set
//   npm run audit:domains -- --no-riftcodex  skip the Riftcodex comparison
//   npm run audit:domains -- --cards file.json  check another cards.json (e.g. before corrections)
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditable, bannerDomain, decodePng, imageDisagrees } from './domainAudit.js';
import { fetchAllCards as fetchRiftcodex } from './sources/riftcodex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const onlySet = args.includes('--set') ? args[args.indexOf('--set') + 1]?.toUpperCase() : null;
const CONCURRENCY = 6;

const imageUrl = (url) => {
  const u = new URL(url);
  u.searchParams.set('w', '120');
  u.searchParams.set('fm', 'png');
  return u.href;
};

async function checkImages(cards) {
  const queue = cards.filter(auditable);
  const found = [];
  let unreadable = 0;
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      const card = queue.shift();
      try {
        const res = await fetch(imageUrl(card.media.image_url), { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const shown = bannerDomain(decodePng(Buffer.from(await res.arrayBuffer())), { champion: card.classification?.supertype === 'Champion' });
        if (!shown) unreadable++;
        const wrong = imageDisagrees(card, shown);
        if (wrong) found.push({ card, shown: wrong });
      } catch (err) {
        unreadable++;
        console.warn(`  ${card.id} ${card.name}: image not checked (${err.message})`);
      }
      if (++done % 200 === 0) console.log(`  ${done} images checked`);
    }
  };
  const total = queue.length;
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { total, found, unreadable };
}

async function checkRiftcodex(cards) {
  const theirs = await fetchRiftcodex();
  const norm = (d) => [...(d ?? [])].sort().join('+');
  const byNumber = new Map();
  for (const c of theirs) {
    if (!/^\d+$/.test(String(c.collector_number ?? ''))) continue; // tokens are numbered T01...
    const key = `${c.set?.set_id}#${c.collector_number}#${String(c.name).toLowerCase()}`;
    byNumber.set(key, norm(c.classification?.domain));
  }
  let compared = 0;
  const found = [];
  for (const c of cards) {
    const key = `${c.set?.set_id}#${c.collector_number}#${String(c.name).toLowerCase()}`;
    if (!byNumber.has(key)) continue;
    compared++;
    if (byNumber.get(key) !== norm(c.classification?.domain)) found.push({ card: c, theirs: byNumber.get(key) });
  }
  return { compared, found };
}

const file = args.includes('--cards') ? path.resolve(args[args.indexOf('--cards') + 1]) : path.resolve(__dirname, '../../data/cards.json');
const cards = JSON.parse(await readFile(file, 'utf8')).filter((c) => !onlySet || c.set?.set_id === onlySet);
console.log(`Domain audit: ${cards.length} cards${onlySet ? ` in ${onlySet}` : ''}`);
let problems = 0;

const img = await checkImages(cards);
console.log(`Images: ${img.total} checked, ${img.unreadable} unclear or unreadable, ${img.found.length} disagree`);
for (const { card, shown } of img.found) console.log(`  ${card.set.set_id} ${card.collector_number} ${card.name}: data says ${card.classification.domain.join('+') || 'none'}, the banner looks ${shown}`);
problems += img.found.length;

if (!args.includes('--no-riftcodex')) {
  try {
    const rc = await checkRiftcodex(cards);
    console.log(`Riftcodex: ${rc.compared} cards compared, ${rc.found.length} disagree (Riftcodex has no Radiance cards)`);
    for (const { card, theirs } of rc.found) console.log(`  ${card.set.set_id} ${card.collector_number} ${card.name}: data says ${card.classification.domain.join('+')}, Riftcodex ${theirs}`);
    problems += rc.found.length;
  } catch (err) {
    console.warn(`Riftcodex not checked: ${err.message}`);
  }
}

console.log(problems ? `${problems} to look at: check the printed card, then add a fix to shared/card-corrections.json` : 'No disagreements.');
process.exitCode = problems ? 1 : 0;
