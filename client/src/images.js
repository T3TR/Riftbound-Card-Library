// Card image URLs at the size they are shown. Riot's card images are on a Sanity
// image CDN (cmsassets.rgpub.io/sanity/images/...), which resizes and converts on
// request: a grid tile at 360px as WebP is ~30 KB instead of a ~950 KB full PNG.
// Other URLs are returned unchanged.

const RESIZABLE = /^https:\/\/cmsassets\.rgpub\.io\/sanity\/images\//;

// OpenRift's images (promos, other languages) come in fixed sizes: <id>-120w / 240w / 400w / full.webp
const OPENRIFT_IMAGE = /^(https:\/\/openrift\.app\/media\/cards\/[^/?#]+)-(120w|240w|400w|full)\.webp$/;
const OPENRIFT_SIZES = [120, 240, 400];
/** An OpenRift image at the smallest size at least `width` px wide (full beyond 400). */
function openriftSized(url, width) {
  const m = url.match(OPENRIFT_IMAGE);
  const size = OPENRIFT_SIZES.find((s) => s >= width);
  return `${m[1]}-${size ? `${size}w` : 'full'}.webp`;
}

/** The image URL resized to `width` px as WebP, or the original URL if the CDN can't resize it. */
export function sizedImage(url, width, quality = 75) {
  if (url && OPENRIFT_IMAGE.test(url)) return openriftSized(url, width);
  if (!url || !RESIZABLE.test(url)) return url ?? '';
  const u = new URL(url);
  u.searchParams.set('w', String(width));
  u.searchParams.set('fm', 'webp');
  u.searchParams.set('q', String(quality));
  return u.toString();
}

/** srcset for the given widths ("…w=240 240w, …w=360 360w"), or '' if the CDN can't resize the URL. */
export function imageSrcset(url, widths) {
  if (url && OPENRIFT_IMAGE.test(url)) return [...new Set(widths.map((w) => openriftSized(url, w)))].map((u) => `${u} ${(u.match(/-(\d+)w\.webp$/)?.[1] ?? 744)}w`).join(', ');
  if (!url || !RESIZABLE.test(url)) return '';
  return widths.map((w) => `${sizedImage(url, w)} ${w}w`).join(', ');
}
