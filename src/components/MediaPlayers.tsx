import type { Embed } from '@utils/embeds';
import { groupMedia, hasPlayableMedia, transcriptUrl, vttToText } from '@utils/media';
import { useEffect, useMemo, useState } from 'react';

/**
 * A record's media that aren't pictures: audio and video files in the
 * browser's own players, each with its transcript when IIIF Cloud has one,
 * and tours and videos kept on other sites in that site's player. Pictures
 * are shown by the IIIF gallery.
 *
 * A record's page shows them in sections (the default export); the search
 * panel lists the same items among the record's related records.
 */

export interface MediaLabels {
  audio: string;
  video: string;
  transcript: string;
  view360: string;
  virtualTour: string;
  mapView: string;
  /** With `{{provider}}` where the host's name goes. */
  openOn: string;
}

interface Props {
  /** Core Data's media records for the record. */
  media: any[];
  labels: MediaLabels;
  className?: string;
}

interface Transcript {
  url: string | null;
  paragraphs: string[] | null;
  /** The captions as a same-origin address, for a video's track. */
  track: string | null;
}

const NO_TRANSCRIPT: Transcript = { url: null, paragraphs: null, track: null };

/**
 * Looks up the transcript IIIF Cloud lists in the file's manifest. The
 * words are only fetched when asked for (`load`).
 */
const useTranscript = (manifestUrl: string | undefined, eager: boolean) => {
  const [transcript, setTranscript] = useState<Transcript>(NO_TRANSCRIPT);
  const [wanted, setWanted] = useState(eager);

  useEffect(() => {
    let current = true;
    setTranscript(NO_TRANSCRIPT);

    if (!manifestUrl || !/^https:\/\//i.test(manifestUrl)) {
      return undefined;
    }

    fetch(manifestUrl)
      .then((response) => (response.ok ? response.json() : null))
      .then((manifest) => {
        const url = transcriptUrl(manifest);
        if (current && url) setTranscript({ url, paragraphs: null, track: null });
      })
      .catch(() => undefined);

    return () => {
      current = false;
    };
  }, [manifestUrl]);

  useEffect(() => {
    let current = true;
    let track: string | null = null;

    if (!wanted || !transcript.url || transcript.paragraphs) {
      return undefined;
    }

    fetch(transcript.url)
      .then((response) => (response.ok ? response.text() : ''))
      .then((vtt) => {
        if (!current || !vtt) return;
        track = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
        setTranscript((value) => ({ ...value, paragraphs: vttToText(vtt), track }));
      })
      .catch(() => undefined);

    return () => {
      current = false;
    };
  }, [wanted, transcript.url]);

  return { transcript, load: () => setWanted(true) };
};

const TranscriptText = ({ label, transcript, onOpen }: { label: string, transcript: Transcript, onOpen: () => void }) => (
  transcript.url ? (
    <details
      className='pt-2 text-sm'
      onToggle={(event) => (event.currentTarget.open ? onOpen() : undefined)}
    >
      <summary className='cursor-pointer underline text-neutral-700'>{ label }</summary>
      <div className='pt-2 space-y-2 font-normal leading-relaxed text-neutral-800 max-h-80 overflow-y-auto' tabIndex={0} role='region' aria-label={label}>
        { (transcript.paragraphs || []).map((paragraph, index) => <p key={index}>{ paragraph }</p>) }
      </div>
    </details>
  ) : null
);

export const AudioItem = ({ item, labels, className }: { item: any, labels: MediaLabels, className?: string }) => {
  const { transcript, load } = useTranscript(item.manifest_url, false);

  return (
    <li className={className}>
      <div className='text-sm font-semibold pb-1'>{ item.name }</div>
      <audio
        aria-label={item.name}
        className='w-full'
        controls
        preload='none'
        src={item.content_url}
      />
      <TranscriptText label={labels.transcript} transcript={transcript} onOpen={load} />
    </li>
  );
};

export const VideoItem = ({ item, labels, className }: { item: any, labels: MediaLabels, className?: string }) => {
  // A video's captions are wanted as soon as it can play.
  const { transcript, load } = useTranscript(item.manifest_url, true);

  return (
    <li className={className}>
      <div className='text-sm font-semibold pb-1'>{ item.name }</div>
      <video
        aria-label={item.name}
        className='w-full rounded-md bg-neutral-900 aspect-video'
        controls
        preload='metadata'
        src={item.content_url}
      >
        { transcript.track && <track default kind='captions' label={labels.transcript} src={transcript.track} /> }
      </video>
      <TranscriptText label={labels.transcript} transcript={transcript} onOpen={load} />
    </li>
  );
};

export const embedHeading = (labels: MediaLabels, embed: Embed): string => ({
  panorama: labels.view360,
  tour: labels.virtualTour,
  video: labels.video,
  map: labels.mapView
} as Record<string, string>)[embed.kind];

export const EmbedItem = ({ item, embed, labels }: { item: any, embed: Embed, labels: MediaLabels }) => (
  <>
    <div className='relative w-full overflow-hidden rounded-md bg-neutral-900 aspect-video'>
      <iframe
        allow='accelerometer; autoplay; fullscreen; gyroscope; magnetometer; xr-spatial-tracking; picture-in-picture'
        allowFullScreen
        className='absolute inset-0 h-full w-full border-0'
        loading='lazy'
        referrerPolicy='strict-origin-when-cross-origin'
        sandbox='allow-scripts allow-same-origin allow-popups allow-presentation allow-forms'
        src={embed.src}
        title={`${embedHeading(labels, embed)}: ${item.name || ''}`.trim()}
      />
    </div>
    <p className='pt-2 text-sm font-normal text-neutral-700'>
      { item.name && <span>{ item.name } · </span> }
      <a className='underline' href={embed.url} rel='noopener noreferrer' target='_blank'>
        { labels.openOn.replace('{{provider}}', embed.provider) }
      </a>
    </p>
  </>
);

const MediaPlayers = (props: Props) => {
  const groups = useMemo(() => groupMedia(props.media), [props.media]);
  const { labels } = props;

  if (!hasPlayableMedia(groups)) {
    return null;
  }

  const heading = 'font-semibold font-body pb-3';
  const section = 'py-6';

  return (
    <div className={props.className}>
      { groups.embeds.map(({ item, embed }) => (
        <section key={item.uuid} className={section} aria-label={`${embedHeading(labels, embed)}: ${item.name || ''}`}>
          <h2 className={heading}>{ embedHeading(labels, embed) }</h2>
          <EmbedItem item={item} embed={embed} labels={labels} />
        </section>
      )) }
      { groups.video.length > 0 && (
        <section className={section} aria-label={labels.video}>
          <h2 className={heading}>{ labels.video }</h2>
          <ul className='space-y-4'>
            { groups.video.map((item) => <VideoItem key={item.uuid} item={item} labels={labels} />) }
          </ul>
        </section>
      ) }
      { groups.audio.length > 0 && (
        <section className={section} aria-label={labels.audio}>
          <h2 className={heading}>{ labels.audio }</h2>
          <ul className='space-y-4'>
            { groups.audio.map((item) => <AudioItem key={item.uuid} item={item} labels={labels} />) }
          </ul>
        </section>
      ) }
    </div>
  );
};

/**
 * The labels, from a page's or the search's translations.
 */
export const mediaLabels = (t: (key: string, values?: any) => string): MediaLabels => ({
  audio: t('audio'),
  video: t('video'),
  transcript: t('transcript'),
  view360: t('view360'),
  virtualTour: t('virtualTour'),
  mapView: t('mapView'),
  openOn: t('openOn', { provider: '{{provider}}' })
});

export default MediaPlayers;
