// Card image URLs at the size they are shown. Riot's card images are on a Sanity
// image CDN (cmsassets.rgpub.io/sanity/images/...), which resizes and converts on
// request: a grid tile at 360px as WebP is ~30 KB instead of a ~950 KB full PNG.
// Other URLs are returned unchanged.

const RESIZABLE = /^https:\/\/cmsassets\.rgpub\.io\/sanity\/images\//;

/** The image URL resized to `width` px as WebP, or the original URL if the CDN can't resize it. */
export function sizedImage(url, width, quality = 75) {
  if (!url || !RESIZABLE.test(url)) return url ?? '';
  const u = new URL(url);
  u.searchParams.set('w', String(width));
  u.searchParams.set('fm', 'webp');
  u.searchParams.set('q', String(quality));
  return u.toString();
}

/** srcset for the given widths ("…w=240 240w, …w=360 360w"), or '' if the CDN can't resize the URL. */
export function imageSrcset(url, widths) {
  if (!url || !RESIZABLE.test(url)) return '';
  return widths.map((w) => `${sizedImage(url, w)} ${w}w`).join(', ');
}
