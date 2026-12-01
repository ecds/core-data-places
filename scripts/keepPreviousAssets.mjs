import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Keeps the last versions' built assets in this build.
 *
 * A page names its scripts and styles by content hash (/_astro/Name.<hash>.js),
 * and a build only holds its own. So a page served by the version before
 * this one asks this one for files it doesn't have: a tab left open across a
 * deploy, or a page loaded while both versions are taking requests. The
 * scripts answer 404 and the page stays blank.
 *
 * The deploy workflow copies the running image's assets, and its list of
 * what it was keeping, beside the build (previous-assets/, previous-assets.json).
 * This adds those files to dist/client/_astro, for KEEP_DAYS from the build
 * that replaced them, and writes the new list (dist/kept-assets.json). The
 * names are content hashes, so a kept file never differs from a new one of
 * the same name.
 *
 * Without previous-assets/ (a local build, the first deploy) it does nothing.
 */

export const KEEP_DAYS = 14;

const DAY = 24 * 60 * 60 * 1000;

const listFiles = (dir, base = dir) => (
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full, base);
    return entry.isFile() ? [path.relative(base, full).split(path.sep).join('/')] : [];
  })
);

const readList = (file) => {
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    return list && typeof list === 'object' && !Array.isArray(list) ? list : {};
  } catch (error) {
    return {};
  }
};

/**
 * Copies the previous version's assets this build lacks into `assetsDir`,
 * leaving out those replaced more than KEEP_DAYS ago. Returns the list of
 * kept files, each with the time it was replaced.
 */
export const keepPreviousAssets = ({ assetsDir, previousDir, previousList = {}, now = Date.now() }) => {
  const kept = {};

  if (!fs.existsSync(previousDir) || !fs.existsSync(assetsDir)) {
    return kept;
  }

  for (const name of listFiles(previousDir)) {
    const target = path.join(assetsDir, name);
    if (fs.existsSync(target)) continue; // this build has it

    // Replaced now, unless the previous version was already keeping it.
    const replaced = Date.parse(previousList[name]) || now;
    if (now - replaced > KEEP_DAYS * DAY) continue;

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(previousDir, name), target);
    kept[name] = new Date(replaced).toISOString();
  }

  return kept;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const kept = keepPreviousAssets({
    assetsDir: path.join(root, 'dist/client/_astro'),
    previousDir: path.join(root, 'previous-assets'),
    previousList: readList(path.join(root, 'previous-assets.json'))
  });

  fs.writeFileSync(path.join(root, 'dist/kept-assets.json'), JSON.stringify(kept, null, 2));

  // eslint-disable-next-line no-console
  console.log(`kept ${Object.keys(kept).length} asset(s) from earlier versions`);
}
