import { toEmbed, type Embed } from './embeds';

/**
 * A record's media aren't all pictures: Core Data's media records also hold
 * audio and video files, and records with no file at all, only a link to a
 * tour or video on another site (a Matterport tour, a YouTube video).
 *
 * Each kind is shown its own way: pictures in the IIIF viewer, audio and
 * video in the browser's own players with their transcript, and links from
 * known hosts in that host's player (utils/embeds.ts).
 */

export type MediaKind = 'image' | 'audio' | 'video' | 'embed' | 'other';

export interface MediaGroups {
  images: any[];
  audio: any[];
  video: any[];
  embeds: Array<{ item: any, embed: Embed }>;
  other: any[];
}

/**
 * The embed among a media record's own fields: the first value that is a
 * link to a known host. Fields are matched by value, not by label, so an
 * atlas can call its field "Embed URL", "Tour" or anything else.
 */
export const mediaEmbed = (item: any): Embed | null => {
  for (const field of Object.values(item?.user_defined || {}) as any[]) {
    const embed = typeof field?.value === 'string' ? toEmbed(field.value) : null;
    if (embed) return embed;
  }

  return null;
};

export const mediaKind = (item: any): MediaKind => {
  const type = String(item?.content_type || '').toLowerCase();

  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('video/')) return 'video';

  return mediaEmbed(item) ? 'embed' : 'other';
};

export const groupMedia = (items: any[] | null | undefined): MediaGroups => {
  const groups: MediaGroups = { images: [], audio: [], video: [], embeds: [], other: [] };

  for (const item of items || []) {
    const kind = mediaKind(item);

    if (kind === 'image') groups.images.push(item);
    else if (kind === 'audio') groups.audio.push(item);
    else if (kind === 'video') groups.video.push(item);
    else if (kind === 'embed') groups.embeds.push({ item, embed: mediaEmbed(item) as Embed });
    else groups.other.push(item);
  }

  return groups;
};

/**
 * The first picture, for a cover image: an audio file or a tour has no
 * preview to show.
 */
export const firstImage = (items: any[] | null | undefined): any | null => (
  (items || []).find((item) => mediaKind(item) === 'image') || null
);

/**
 * Whether there's anything to show besides pictures.
 */
export const hasPlayableMedia = (groups: MediaGroups): boolean => (
  groups.audio.length + groups.video.length + groups.embeds.length > 0
);

// --- IIIF -------------------------------------------------------------------

const paintings = (canvas: any): any[] => (
  (canvas?.items || []).flatMap((page: any) => page?.items || [])
    .filter((annotation: any) => !annotation?.motivation || [annotation.motivation].flat().includes('painting'))
    .flatMap((annotation: any) => [annotation?.body].flat())
    .filter(Boolean)
);

export const isImageCanvas = (canvas: any): boolean => {
  const bodies = paintings(canvas);
  return bodies.length > 0 && bodies.every((body: any) => body.type === 'Image');
};

/**
 * The manifest with only its picture canvases, or null when it isn't a
 * manifest (Core Data answers `null` for a manifest it couldn't build).
 */
export const imagesOnly = (manifest: any): any | null => {
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.items)) {
    return null;
  }

  return { ...manifest, items: manifest.items.filter(isImageCanvas) };
};

/**
 * One manifest from several: each media record's own manifest holds its
 * canvas, and these are put together in order.
 */
export const mergeManifests = (id: string, label: string, manifests: any[]): any => ({
  '@context': 'http://iiif.io/api/presentation/3/context.json',
  id,
  type: 'Manifest',
  label: { en: [label] },
  items: manifests.flatMap((manifest) => imagesOnly(manifest)?.items || [])
});

/**
 * The address of a manifest's transcript: IIIF Cloud lists an audio or
 * video file's WebVTT captions as a "supplementing" annotation on its canvas.
 */
export const transcriptUrl = (manifest: any): string | null => {
  for (const canvas of manifest?.items || []) {
    for (const page of canvas?.annotations || []) {
      for (const annotation of page?.items || []) {
        const supplementing = [annotation?.motivation].flat().includes('supplementing');
        const body = [annotation?.body].flat().find((entry: any) => entry?.format === 'text/vtt' && typeof entry?.id === 'string');

        if (supplementing && body && /^https:\/\//i.test(body.id)) {
          return body.id;
        }
      }
    }
  }

  return null;
};

/**
 * A WebVTT file's words as paragraphs, without its cue numbers, timings and
 * markup. Cues that end a sentence close the paragraph every few sentences,
 * so a long recording doesn't read as one block.
 */
export const vttToText = (vtt: string, sentencesPerParagraph = 4): string[] => {
  const blocks = String(vtt || '').replace(/\r/g, '').split(/\n{2,}/);
  const paragraphs: string[] = [];
  let current: string[] = [];
  let sentences = 0;

  for (const block of blocks) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => line.includes('-->'));
    if (timing < 0) continue; // the header, notes and styles

    const text = lines.slice(timing + 1).join(' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text) continue;

    current.push(text);

    if (/[.!?]["')\]]?$/.test(text)) {
      sentences += 1;

      if (sentences >= sentencesPerParagraph) {
        paragraphs.push(current.join(' '));
        current = [];
        sentences = 0;
      }
    }
  }

  if (current.length) paragraphs.push(current.join(' '));

  return paragraphs;
};
