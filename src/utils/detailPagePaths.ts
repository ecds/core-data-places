import { Models } from '@types';

/**
 * The record types the renderer serves a page for, at /<lang>/<model>/<id>.
 */
const MODELS_WITH_PAGES: string[] = ['events', 'instances', 'items', 'organizations', 'people', 'places', 'works'];

/**
 * Returns true if a record of the model has a page to link to.
 *
 * The renderer serves these pages for every atlas, whether or not its config
 * says anything about them: `detail_pages.models.<model>` only holds a page's
 * settings (hidden fields, its photo field). Asking for an entry there hid
 * the link to a page that was there all along, on any atlas that hadn't
 * changed a setting. A model without a page of its own (taxonomies) still
 * counts only when the config lists it.
 *
 * The config is supplied by the caller (rather than imported here) so this stays
 * correct on both sides of the SSR boundary: server code passes
 * `getAtlasConfig()` and client islands pass peripleo's `useRuntimeConfig()` —
 * each resolves the CURRENT atlas's config.
 *
 * @param model
 * @param config the current atlas config
 */
export const hasDetailPage = (model: Models, config: any) => {
  if (MODELS_WITH_PAGES.includes(model)) {
    return true;
  }

  const models = config?.detail_pages?.models;
  return Boolean(models && Object.keys(models).includes(model));
}
