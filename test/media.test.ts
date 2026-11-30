import { describe, expect, it } from 'vitest';
import { firstImage, groupMedia, hasPlayableMedia, imagesOnly, mediaKind, mergeManifests, transcriptUrl, vttToText } from '../src/utils/media';
import { hostManifestUrl, recordCollection, relationshipManifest } from '../src/utils/recordGallery';

const REL = 'ba38aa6e-35b6-4d85-aa6d-65e88e465bfb';
const resource = (id: string) => `https://iiif.example/public/resources/${id}`;

const media = (id: string, type: string | null, extra: any = {}) => ({
  uuid: id,
  name: id,
  content_type: type,
  content_url: `${resource(id)}/content`,
  content_thumbnail_url: `${resource(id)}/thumbnail`,
  manifest_url: `${resource(id)}/manifest`,
  project_model_relationship_uuid: REL,
  ...extra
});

const tour = media('tour', null, {
  user_defined: {
    a: { label: 'Media Type', type: 'Select', value: 'model3d' },
    b: { label: 'Embed URL', type: 'String', value: 'https://my.matterport.com/show/?m=8QfqqRUffe1' }
  }
});

const canvas = (id: string, type: string, format: string, annotations?: any[]) => ({
  id: `${resource(id)}/canvas/1`,
  type: 'Canvas',
  items: [{ type: 'AnnotationPage', items: [{ type: 'Annotation', motivation: 'painting', body: { id: `${resource(id)}/file`, type, format } }] }],
  ...(annotations ? { annotations } : {})
});

const manifestOf = (...canvases: any[]) => ({ id: 'm', type: 'Manifest', items: canvases });

const all = [media('audio-1', 'audio/mpeg'), media('photo-1', 'image/tiff'), tour, media('film', 'video/mp4'), media('photo-2', 'image/jpeg'), media('pdf', 'application/pdf')];

describe('media kinds', () => {
  it('sorts a record\'s media by what they are', () => {
    expect(all.map(mediaKind)).toEqual(['audio', 'image', 'embed', 'video', 'image', 'other']);

    const groups = groupMedia(all);
    expect(groups.images.map((item) => item.uuid)).toEqual(['photo-1', 'photo-2']);
    expect(groups.embeds[0].embed).toMatchObject({ provider: 'Matterport', kind: 'tour' });
    expect(hasPlayableMedia(groups)).toBe(true);
    expect(hasPlayableMedia(groupMedia([media('photo-1', 'image/tiff')]))).toBe(false);
  });

  it('finds a tour by its link, whatever the field is called, and only on known hosts', () => {
    expect(mediaKind(media('x', null, { user_defined: { a: { label: 'Tour', value: 'https://kuula.co/share/7lVLq' } } }))).toBe('embed');
    expect(mediaKind(media('x', null, { user_defined: { a: { label: 'Embed URL', value: 'https://evil.example/show/?m=1' } } }))).toBe('other');
    expect(mediaKind(media('x', null))).toBe('other');
  });

  it('takes the cover image from the first picture, not the first media record', () => {
    expect(firstImage(all).uuid).toBe('photo-1');
    expect(firstImage([all[0], tour])).toBeNull();
    expect(firstImage(null)).toBeNull();
  });
});

describe('manifests', () => {
  it('keeps only picture canvases', () => {
    const manifest = manifestOf(canvas('a', 'Sound', 'audio/mpeg'), canvas('b', 'Image', 'image/tiff'), canvas('c', 'Video', 'video/mp4'));
    expect(imagesOnly(manifest).items.map((item: any) => item.id)).toEqual([`${resource('b')}/canvas/1`]);
    expect(imagesOnly(null)).toBeNull();
    expect(imagesOnly('')).toBeNull();
  });

  it('puts single manifests together', () => {
    const merged = mergeManifests('https://atlas.example/m.json', 'Media', [manifestOf(canvas('a', 'Image', 'image/tiff')), null, manifestOf(canvas('b', 'Sound', 'audio/mpeg')), manifestOf(canvas('c', 'Image', 'image/tiff'))]);
    expect(merged).toMatchObject({ id: 'https://atlas.example/m.json', type: 'Manifest', label: { en: ['Media'] } });
    expect(merged.items).toHaveLength(2);
  });

  it('finds a transcript among a canvas\'s annotations', () => {
    const annotations = [{ type: 'AnnotationPage', items: [{ motivation: 'supplementing', body: { id: `${resource('a')}/transcript.vtt`, type: 'Text', format: 'text/vtt' } }] }];
    expect(transcriptUrl(manifestOf(canvas('a', 'Sound', 'audio/mpeg', annotations)))).toBe(`${resource('a')}/transcript.vtt`);
    expect(transcriptUrl(manifestOf(canvas('a', 'Sound', 'audio/mpeg')))).toBeNull();
    expect(transcriptUrl(manifestOf(canvas('a', 'Sound', 'audio/mpeg', [{ items: [{ motivation: 'supplementing', body: { id: 'javascript:alert(1)', format: 'text/vtt' } }] }])))).toBeNull();
    expect(transcriptUrl(null)).toBeNull();
  });

  it('reads a transcript\'s words out of WebVTT', () => {
    const vtt = 'WEBVTT\n\nNOTE made by a service\n\n1\n00:00:00.330 --> 00:00:04.560\nGeorge Turner grew up in a <b>large</b> family.\n\n2\n00:00:04.880 --> 00:00:05.430\nBack then,\n\n3\n00:00:05.440 --> 00:00:06.480\nyou walked &amp; talked.\n\n4\n00:00:07.000 --> 00:00:08.000\nA new paragraph.\n';
    expect(vttToText(vtt, 2)).toEqual(['George Turner grew up in a large family. Back then, you walked & talked.', 'A new paragraph.']);
    expect(vttToText('')).toEqual([]);
  });
});

describe('a record\'s gallery', () => {
  const hostCollection = {
    id: 'coredata.example//core_data/public/v1/places/p/manifests',
    type: 'Collection',
    label: { en: ['Antioch Baptist'] },
    items: [{ id: `coredata.example//core_data/public/v1/places/p/manifests/${REL}?project_ids=2`, type: 'Manifest', item_count: 6, label: { en: ['Photos'] } }]
  };

  const service = (items = all, collection: any = hostCollection) => ({
    getRelatedMedia: async () => ({ mediaContents: items }),
    getRelatedManifests: async () => collection
  });

  it('lists pictures only, with a picture for the thumbnail', async () => {
    const collection = await recordCollection(service(), 'places', 'p1', 'https://atlas.example');

    expect(collection.items).toHaveLength(1);
    expect(collection.items[0]).toMatchObject({
      id: `https://atlas.example/api/places/p1/manifests/${REL}.json`,
      item_count: 2,
      label: { en: ['Photos'] }
    });
    expect(collection.items[0].thumbnail[0].id).toBe(`${resource('photo-1')}/thumbnail`);
  });

  it('lists nothing for a record with only audio and tours', async () => {
    const collection = await recordCollection(service([all[0], tour]), 'places', 'p2', 'https://atlas.example');
    expect(collection.items).toEqual([]);
  });

  it('leaves Core Data\'s collection alone when media don\'t name their relationship', async () => {
    const plain = [{ uuid: 'a', content_type: 'image/tiff' }];
    const collection = await recordCollection(service(plain), 'places', 'p3', 'https://atlas.example');
    expect(collection.items[0].id).toBe(`https://coredata.example/core_data/public/v1/places/p/manifests/${REL}?project_ids=2`);
  });

  it('uses Core Data\'s manifest without its audio and video', async () => {
    const built = manifestOf(canvas('audio-1', 'Sound', 'audio/mpeg'), canvas('photo-1', 'Image', 'image/tiff'), canvas('photo-2', 'Image', 'image/jpeg'));
    const asked: string[] = [];
    const manifest = await relationshipManifest(service(), 'places', 'p4', REL, 'https://atlas.example', async (url) => { asked.push(url); return built; });

    expect(asked).toEqual([`https://coredata.example/core_data/public/v1/places/p/manifests/${REL}?project_ids=2`]);
    expect(manifest.id).toBe(`https://atlas.example/api/places/p4/manifests/${REL}.json`);
    expect(manifest.items).toHaveLength(2);
  });

  it('builds the manifest from each picture\'s own when Core Data has none', async () => {
    const asked: string[] = [];
    const manifest = await relationshipManifest(service(), 'places', 'p5', REL, 'https://atlas.example', async (url) => {
      asked.push(url);
      if (url.includes('coredata.example')) return null; // what Core Data answers
      if (url.includes('photo-2')) return null; // one that can't be read
      return manifestOf(canvas('photo-1', 'Image', 'image/tiff'));
    });

    expect(asked.slice(1)).toEqual([`${resource('photo-1')}/manifest`, `${resource('photo-2')}/manifest`]);
    expect(manifest.items.map((item: any) => item.id)).toEqual([`${resource('photo-1')}/canvas/1`]);
    expect(manifest.label).toEqual({ en: ['Photos'] });
  });

  it('knows Core Data\'s manifest address, to fall back on', async () => {
    expect(await hostManifestUrl(service(), 'p7', REL)).toBe(`https://coredata.example/core_data/public/v1/places/p/manifests/${REL}?project_ids=2`);
    expect(await hostManifestUrl(service(all, null), 'p7', REL)).toBeNull();
    expect(await hostManifestUrl(service(), 'p7', '00000000-0000-0000-0000-000000000000')).toBeNull();
  });

  it('has no manifest for a relationship without pictures', async () => {
    expect(await relationshipManifest(service([all[0], tour]), 'places', 'p6', REL, 'https://atlas.example', async () => null)).toBeNull();
  });
});
