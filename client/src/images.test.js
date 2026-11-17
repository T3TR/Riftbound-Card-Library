import { describe, expect, it } from 'vitest';
import { imageSrcset, sizedImage } from './images.js';

const riot = 'https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/abc-744x1039.png?accountingTag=RB';

describe('card image sizes', () => {
  it("asks Riot's image CDN for a resized WebP, keeping existing params", () => {
    const u = new URL(sizedImage(riot, 360));
    expect(u.searchParams.get('w')).toBe('360');
    expect(u.searchParams.get('fm')).toBe('webp');
    expect(u.searchParams.get('q')).toBe('75');
    expect(u.searchParams.get('accountingTag')).toBe('RB');
  });

  it('builds a srcset for the given widths', () => {
    const set = imageSrcset(riot, [240, 360]).split(', ');
    expect(set).toHaveLength(2);
    expect(set[0]).toMatch(/w=240.* 240w$/);
    expect(set[1]).toMatch(/w=360.* 360w$/);
  });

  it('leaves other URLs alone', () => {
    expect(sizedImage('https://example.com/a.png', 360)).toBe('https://example.com/a.png');
    expect(imageSrcset('https://example.com/a.png', [240])).toBe('');
    expect(sizedImage(null, 360)).toBe('');
  });
});
