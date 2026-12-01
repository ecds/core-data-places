import fs from 'node:fs';
import path from 'node:path';

/**
 * A built asset this version doesn't have, while another version might.
 *
 * During a deploy the previous version and the new one both take requests,
 * and the load balancer sends each request to either. The new version keeps
 * the previous one's assets (keepPreviousAssets.mjs), but the previous one
 * can't have the new one's: a page from the new version that asks it for a
 * script gets a 404, and stays blank.
 *
 * So a missing /_astro/ file isn't answered 404 straight away. The browser
 * is sent back to the same address, with a count, and the load balancer
 * picks a server again. After MAX_RETRIES the request falls through to the
 * usual 404.
 */

export const MAX_RETRIES = 5;

const PARAM = 'retry';

/**
 * The address to send the browser back to, or null when the request should
 * be handled as usual: it isn't for a built asset, the file is here, or it
 * has been retried enough.
 */
export const assetRetry = (req, clientDir, exists = fs.existsSync) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return null;
  }

  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/_astro/')) {
    return null;
  }

  let file;
  try {
    file = path.resolve(clientDir, `.${decodeURIComponent(url.pathname)}`);
  } catch (error) {
    return null;
  }

  if (!file.startsWith(`${clientDir}${path.sep}`) || exists(file)) {
    return null;
  }

  const tries = Number(url.searchParams.get(PARAM)) || 0;
  if (tries < 0 || tries >= MAX_RETRIES) {
    return null;
  }

  url.searchParams.set(PARAM, String(tries + 1));
  return `${url.pathname}${url.search}`;
};
