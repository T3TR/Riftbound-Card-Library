// Domain audit: checks each card's domain against independent evidence, because Riot's
// gallery feed gets some wrong (see shared/card-corrections.json). Run: npm run audit:domains
//
//   1. The card image: the colour of the name banner's left end (Fury red, Calm green,
//      Mind blue, Body orange, Chaos purple, Order yellow, Colorless grey). A two-domain
//      card's banner starts with its first domain, so the left end must be one of them.
//      Legends, battlefields, runes, tokens, landscape cards and showcase layouts
//      (overnumbered printings) are skipped: their frames differ.
//   2. Riftcodex (the old card source), for the sets it covers, by set and collector number.
//
// The pure parts (PNG decoding, colour classification) are unit-tested in domain-audit.test.js.
import { inflateSync } from 'node:zlib';

// --- PNG decoding (8-bit greyscale, RGB, palette, grey+alpha and RGBA, not interlaced) -----

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** PNG bytes -> { width, height, pixel(x, y) -> [r, g, b] }. */
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Not a PNG');
  let pos = 8;
  let width, height, depth, colorType, interlace;
  let palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || !(colorType in CHANNELS)) throw new Error(`Unsupported PNG (depth ${depth}, colour type ${colorType}, interlace ${interlace})`);
  const bpp = CHANNELS[colorType];
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[y * stride + i - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + i] : 0;
      const c = y > 0 && i >= bpp ? out[(y - 1) * stride + i - bpp] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + i] = v & 0xff;
    }
  }
  const pixel = (x, y) => {
    const o = y * stride + x * bpp;
    if (colorType === 3) return [palette[out[o] * 3], palette[out[o] * 3 + 1], palette[out[o] * 3 + 2]];
    if (colorType === 0 || colorType === 4) return [out[o], out[o], out[o]];
    return [out[o], out[o + 1], out[o + 2]];
  };
  return { width, height, pixel };
}

// --- Colour -> domain -------------------------------------------------------------------------

/** One pixel's domain by hue (null when too dark to tell). Calibrated on cards known to be right. */
export function domainOfColour([r, g, b]) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const v = mx / 255;
  const s = mx ? (mx - mn) / mx : 0;
  if (v < 0.2) return null;
  if (s < 0.25) return v > 0.35 ? 'Colorless' : null;
  if (s < 0.45) return null; // muted (art, shading): not a banner colour
  const d = mx - mn;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 9.5 || h > 335) return 'Fury';
  if (h < 36) return 'Body';
  if (h < 70) return 'Order';
  if (h < 165) return 'Calm';
  if (h < 230) return 'Mind';
  if (h < 300) return 'Chaos';
  return 'Fury';
}

/**
 * The name banner's domain, from its left end: 12 points (12-28% across, 55.5-58.5% down;
 * champion units' banners sit higher, so 51.5-53% down too). The most common domain wins
 * with at least 4 votes. Grey (the white name text, Colorless banners) only counts when no
 * colour has 2 votes. Null if unclear.
 */
export function bannerDomain(image, { champion = false } = {}) {
  const read = (ys) => {
    const votes = {};
    for (const fx of [0.12, 0.2, 0.28]) {
      for (const fy of ys) {
        const k = domainOfColour(image.pixel(Math.round((image.width - 1) * fx), Math.round((image.height - 1) * fy)));
        if (k) votes[k] = (votes[k] ?? 0) + 1;
      }
    }
    const [colour, n = 0] = Object.entries(votes).filter(([k]) => k !== 'Colorless').sort((a, b) => b[1] - a[1])[0] ?? [];
    return { colour, n, grey: votes.Colorless ?? 0 };
  };
  const main = read([0.555, 0.565, 0.575, 0.585]);
  if (main.n >= 3) return main.colour;
  // Champion units: the banner sits higher and the name text covers much of the usual band
  if (champion) {
    const high = read([0.515, 0.52, 0.525, 0.53]);
    if (high.n >= 4) return high.colour;
    return null;
  }
  return main.grey >= 4 ? 'Colorless' : null;
}

/** Cards whose frame the banner check understands. */
export const auditable = (c) =>
  c.orientation !== 'landscape' &&
  !['Legend', 'Battlefield', 'Rune'].includes(c.classification?.type) &&
  c.classification?.supertype !== 'Token' &&
  !c.metadata?.overnumbered &&
  Boolean(c.media?.image_url);

/** The image check's verdict: null when it agrees (or can't tell), else what the banner shows. */
export function imageDisagrees(card, shown) {
  if (!shown) return null;
  const domains = card.classification?.domain ?? [];
  return domains.includes(shown) ? null : shown;
}
