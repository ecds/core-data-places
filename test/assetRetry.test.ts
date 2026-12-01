import { describe, expect, it } from 'vitest';
import { MAX_RETRIES, assetRetry } from '../scripts/assetRetry.mjs';

const CLIENT = '/app/dist/client';
const here = (file: string) => file === `${CLIENT}/_astro/Here.abc.js`;
const get = (url: string, method = 'GET') => ({ method, url });

describe('assetRetry', () => {
  it('sends the browser back for a built asset this version lacks', () => {
    expect(assetRetry(get('/_astro/Gone.xyz.js'), CLIENT, here)).toBe('/_astro/Gone.xyz.js?retry=1');
    expect(assetRetry(get('/_astro/Gone.xyz.js?retry=2'), CLIENT, here)).toBe('/_astro/Gone.xyz.js?retry=3');
  });

  it('gives up after a few tries', () => {
    expect(assetRetry(get(`/_astro/Gone.xyz.js?retry=${MAX_RETRIES}`), CLIENT, here)).toBeNull();
    expect(assetRetry(get('/_astro/Gone.xyz.js?retry=-3'), CLIENT, here)).toBeNull();
  });

  it('leaves everything else alone', () => {
    expect(assetRetry(get('/_astro/Here.abc.js'), CLIENT, here)).toBeNull();
    expect(assetRetry(get('/en/search/places'), CLIENT, here)).toBeNull();
    expect(assetRetry(get('/_astro/Gone.xyz.js', 'POST'), CLIENT, here)).toBeNull();
    expect(assetRetry(get('/_astro/../../etc/passwd'), CLIENT, here)).toBeNull();
    expect(assetRetry(get('/_astro/%E0%A4%A'), CLIENT, here)).toBeNull();
  });
});
