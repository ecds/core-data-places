import { hasDetailPage } from '@utils/detailPagePaths';
import { describe, expect, it } from 'vitest';

describe('hasDetailPage', () => {
  it('links to a page the renderer serves, whatever the atlas config says', () => {
    expect(hasDetailPage('places', {})).toBe(true);
    expect(hasDetailPage('people', { detail_pages: { models: {} } })).toBe(true);
    expect(hasDetailPage('places', undefined)).toBe(true);
  });

  it('links to a model without a page of its own only when the config lists it', () => {
    expect(hasDetailPage('taxonomies' as any, {})).toBe(false);
    expect(hasDetailPage('taxonomies' as any, { detail_pages: { models: { taxonomies: {} } } })).toBe(true);
  });
});
