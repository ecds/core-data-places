import ServiceFactory from '@services/coreData/factory';
import { hostManifestUrl, relationshipManifest } from '@utils/recordGallery';
import { publicOrigin } from '@utils/sitemap';
import type { APIRoute } from 'astro';

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * The pictures of one of a record's media relationships, as a IIIF manifest
 * (see utils/recordGallery.ts).
 */
export const GET: APIRoute = async ({ params, request }) => {
  const { model, uuid, relationship } = params;

  if (!UUID.test(uuid || '') || !UUID.test(relationship || '')) {
    return new Response('Not found', { status: 404 });
  }

  let manifest = null;
  let fallback = null;

  try {
    const service = ServiceFactory.getService(model);
    manifest = await relationshipManifest(service, model as string, uuid as string, relationship as string, publicOrigin(request));
    fallback = manifest ? null : await hostManifestUrl(service, uuid as string, relationship as string);
  } catch (error) {
    manifest = null;
  }

  if (!manifest) {
    // Nothing could be built here: hand the viewer Core Data's manifest.
    return fallback
      ? new Response(null, { status: 302, headers: { Location: fallback, 'Cache-Control': 'no-store' } })
      : new Response('Not found', { status: 404 });
  }

  return new Response(JSON.stringify(manifest), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' }
  });
};
