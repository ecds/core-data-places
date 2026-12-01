import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KEEP_DAYS, keepPreviousAssets } from '../scripts/keepPreviousAssets.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-01T12:00:00Z');

let dir: string;
let assetsDir: string;
let previousDir: string;

const write = (root: string, name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-assets-'));
  assetsDir = path.join(dir, 'dist/client/_astro');
  previousDir = path.join(dir, 'previous-assets');
  write(assetsDir, 'MapSearch.new.js', 'new');
  write(assetsDir, 'Title.same.js', 'this build');
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('keepPreviousAssets', () => {
  it('adds the previous version\'s files this build lacks', () => {
    write(previousDir, 'MapSearch.old.js', 'old');
    write(previousDir, 'MapSearch.old.js.br', 'old br');
    write(previousDir, 'Title.same.js', 'previous');

    const kept = keepPreviousAssets({ assetsDir, previousDir, now: NOW });

    expect(Object.keys(kept).sort()).toEqual(['MapSearch.old.js', 'MapSearch.old.js.br']);
    expect(kept['MapSearch.old.js']).toBe(new Date(NOW).toISOString());
    expect(fs.readFileSync(path.join(assetsDir, 'MapSearch.old.js'), 'utf8')).toBe('old');
    expect(fs.readFileSync(path.join(assetsDir, 'Title.same.js'), 'utf8')).toBe('this build');
  });

  it('keeps a file for a while after it was replaced, then drops it', () => {
    write(previousDir, 'recent.js', 'recent');
    write(previousDir, 'stale.js', 'stale');

    const recent = new Date(NOW - 3 * DAY).toISOString();
    const stale = new Date(NOW - (KEEP_DAYS + 1) * DAY).toISOString();
    const kept = keepPreviousAssets({ assetsDir, previousDir, previousList: { 'recent.js': recent, 'stale.js': stale }, now: NOW });

    expect(kept).toEqual({ 'recent.js': recent });
    expect(fs.existsSync(path.join(assetsDir, 'stale.js'))).toBe(false);
  });

  it('does nothing without a previous version', () => {
    expect(keepPreviousAssets({ assetsDir, previousDir, now: NOW })).toEqual({});
    expect(fs.readdirSync(assetsDir).sort()).toEqual(['MapSearch.new.js', 'Title.same.js']);
  });
});
