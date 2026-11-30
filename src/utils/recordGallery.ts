import { fixManifestId, fixManifestIds } from '@utils/api';
import { groupMedia, imagesOnly, mergeManifests } from '@utils/media';

/**
 * A record's picture gallery, as IIIF.
 *
 * Core Data builds one manifest per record and media relationship, of every
 * media record in it. Two things go wrong when those aren't all pictures:
 * the viewer is handed audio files and tours as if they were photos, and
 * when one media record has no file at all (a tour that is only a link) Core
 * Data stores no manifest, and answers `null`.
 *
 * So the renderer serves the gallery itself, pictures only: Core Data's
 * manifest with its other canvases taken out, or, when there isn't one, the
 * pictures' own manifests put together. Audio, video and tours are shown by
 * MediaPlayers.
 */

const MAX_IMAGES = 200;
const CONCURRENCY = 6;
const TIMEOUT = 8_000;
const CACHE_TIME = 5 * 60_000;
const CACHE_SIZE = 300;

const cache = new Map<string, { at: number, value: any }>();

const remember = (key: string, value: any) => {
  if (cache.size >= CACHE_SIZE) {
    cache.delete(cache.keys().next().value as string);
  }

  cache.set(key, { at: Date.now(), value });
};

const recall = (key: string) => {
  const entry = cache.get(key);
  return entry && Date.now() - entry.at < CACHE_TIME ? entry.value : undefined;
};

type FetchJson = (url: string) => Promise<any>;

const fetchJson: FetchJson = async (url) => {
  if (!/^https?:\/\//i.test(url)) return null;

  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
    return response.ok ? await response.json() : null;
  } catch (error) {
    return null;
  }
};

const inBatches = async <T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = [];

  for (let i = 0; i < items.length; i += size) {
    results.push(...await Promise.all(items.slice(i, i + size).map(run)));
  }

  return results;
};

const relationshipOf = (item: any): string | null => item?.project_model_relationship_uuid || null;

const hostItem = (collection: any, relationship: string) => (
  (collection?.items || []).find((item: any) => typeof item?.id === 'string' && item.id.includes(relationship))
);

const manifestPath = (model: string, uuid: string, relationship: string) => (
  `/api/${model}/${uuid}/manifests/${relationship}.json`
);

const load = async (service: any, uuid: string) => {
  const [media, collection] = await Promise.all([
    service.getRelatedMedia(uuid).then((data: any) => data?.mediaContents || []).catch(() => []),
    service.getRelatedManifests(uuid).catch(() => null)
  ]);

  return { media, collection };
};

/**
 * The record's IIIF collection: one manifest per media relationship that has
 * pictures, counting only those, with a picture for its thumbnail.
 */
export const recordCollection = async (service: any, model: string, uuid: string, origin: string) => {
  const { media, collection } = await load(service, uuid);
  const { images } = groupMedia(media);

  // Media that don't say which relationship they belong to (an older host, or
  // cached content) can't be regrouped: Core Data's collection stands.
  if (!media.length || media.some((item: any) => !relationshipOf(item))) {
    return fixManifestIds(collection);
  }

  const relationships: string[] = [];
  for (const image of images) {
    const key = relationshipOf(image) as string;
    if (!relationships.includes(key)) relationships.push(key);
  }

  return {
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: `${origin}/api/${model}/${uuid}/manifests.json`,
    type: 'Collection',
    label: collection?.label || { en: [''] },
    items: relationships.map((relationship) => {
      const pictures = images.filter((image) => relationshipOf(image) === relationship);

      return {
        id: `${origin}${manifestPath(model, uuid, relationship)}`,
        type: 'Manifest',
        item_count: Math.min(pictures.length, MAX_IMAGES),
        label: hostItem(collection, relationship)?.label || { en: ['Media'] },
        thumbnail: pictures[0].content_thumbnail_url ? [{
          id: pictures[0].content_thumbnail_url,
          type: 'Image',
          format: 'image/jpeg',
          width: 250,
          height: 250
        }] : undefined
      };
    })
  };
};

/**
 * One relationship's pictures as a manifest, or null when it has none.
 */
export const relationshipManifest = async (
  service: any,
  model: string,
  uuid: string,
  relationship: string,
  origin: string,
  fetchManifest: FetchJson = fetchJson
) => {
  const id = `${origin}${manifestPath(model, uuid, relationship)}`;

  const cached = recall(id);
  if (cached !== undefined) return cached;

  const { media, collection } = await load(service, uuid);
  const pictures = groupMedia(media).images
    .filter((image) => relationshipOf(image) === relationship)
    .slice(0, MAX_IMAGES);

  const item = hostItem(collection, relationship);
  const label = item?.label?.en?.[0] || 'Media';

  // Core Data's manifest, when it built one.
  const built = item ? imagesOnly(await fetchManifest(fixManifestId(item.id))) : null;

  let manifest = null;

  if (built?.items?.length) {
    manifest = { ...built, id };
  } else if (pictures.length) {
    const manifests = await inBatches(pictures, CONCURRENCY, (picture: any) => fetchManifest(picture.manifest_url || ''));
    const merged = mergeManifests(id, label, manifests.filter(Boolean));
    manifest = merged.items.length ? merged : null;
  }

  if (manifest) remember(id, manifest);

  return manifest;
};

/**
 * Core Data's own manifest for the relationship, if it lists one: where the
 * viewer is sent when the renderer couldn't build the gallery itself (it
 * can't reach Core Data's or IIIF Cloud's manifests), so pictures show as
 * they did before.
 */
export const hostManifestUrl = async (service: any, uuid: string, relationship: string): Promise<string | null> => {
  const collection = await service.getRelatedManifests(uuid).catch(() => null);
  const url = fixManifestId(hostItem(collection, relationship)?.id);

  return typeof url === 'string' && /^https?:\/\//.test(url) ? url : null;
};
