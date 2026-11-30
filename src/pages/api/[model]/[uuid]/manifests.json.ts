import ServiceFactory from '@services/coreData/factory';
import { buildResponse, buildStaticPaths } from '@utils/api';
import { recordCollection } from '@utils/recordGallery';
import { publicOrigin } from '@utils/sitemap';
import { APIRoute, GetStaticPaths } from 'astro';

export const GET: APIRoute = async ({ params, request }) => {
  const { model, uuid } = params;

  const service = ServiceFactory.getService(model);
  const data = await recordCollection(service, model, uuid, publicOrigin(request));

  return buildResponse(data);
};

export const getStaticPaths = (async () => await buildStaticPaths()) satisfies GetStaticPaths;
