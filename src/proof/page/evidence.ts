// The pictures, videos and traces of one case.
import type { Case, Shot, Video } from '../model';
import { short } from './format';
import { markup, type Markup } from './markup';

// The address of evidence file n, or null when it could not be used.
export type Source = (n: number) => string | null;

type Picture = {
  readonly index: number | null;
  readonly alt: string;
  readonly caption: string | Markup;
};

const figure = (source: Source, { index, alt, caption }: Picture): Markup => {
  if (index === null) {
    return markup`<figure><figcaption>${caption}</figcaption><p>No picture: it is missing, or no longer matches what the run recorded.</p></figure>`;
  }
  const address = source(index);
  return address === null
    ? markup`<figure><figcaption>${caption}</figcaption><p>This file no longer matches what the run recorded, so it is not shown.</p></figure>`
    : markup`<figure><figcaption>${caption}</figcaption><img src="${address}" alt="${alt}" loading="lazy"></figure>`;
};

const changedSides = (source: Source, shot: Shot<number>): Markup => {
  const label = short(shot.name, 80);
  const side = (index: number | null, words: string, caption: string): Markup =>
    figure(source, { index, alt: `${label}, ${words}`, caption });
  const diff = shot.diff === null ? '' : side(shot.diff, 'where it differs', 'Where they differ');
  return markup`<div class="sides"><h5>${label}: changed</h5>${side(shot.before, 'before', 'Before')}${side(shot.after, 'after', 'After')}${diff}</div>`;
};

const noisySides = (source: Source, shot: Shot<number>): Markup => {
  const label = short(shot.name, 80);
  const after = figure(source, { index: shot.after, alt: `${label}, after`, caption: 'After' });
  return markup`<div class="sides"><h5>${label}: unstable between two runs of the old code</h5>${after}</div>`;
};

const single = (source: Source, shot: Shot<number>): Markup => {
  const label = short(shot.name, 80);
  if (shot.status === 'gone') {
    const caption = `${label}: only the old code showed this`;
    return figure(source, { index: shot.before, alt: `${label}, before`, caption });
  }
  const caption = `${label}: ${shot.status === 'same' ? 'same as before' : 'new'}`;
  return figure(source, { index: shot.after, alt: label, caption });
};

const isPair = ({ status }: Shot<number>): boolean => status === 'changed' || status === 'noisy';

const videoOf = (source: Source, video: Video<number>, position: string): Markup => {
  if (video.asset === null) return markup`<p>${short(video.note ?? 'A video is missing.')}</p>`;
  const address = source(video.asset);
  return address === null
    ? markup`<p>A video no longer matches what the run recorded, so it is not shown.</p>`
    : markup`<figure><figcaption>Video of this case${position}</figcaption><video controls preload="metadata" src="${address}"></video></figure><p class="printed">(A video of this case is in the report on screen.)</p>`;
};

const videosOf = (source: Source, videos: readonly Video<number>[]): readonly Markup[] =>
  videos.map((video, n) =>
    videoOf(source, video, videos.length > 1 ? ` (${n + 1} of ${videos.length})` : ''),
  );

export const evidence = ({ shots, videos, traces }: Case, source: Source): Markup | '' => {
  const sides = shots
    .filter(isPair)
    .map((shot) =>
      shot.status === 'changed' ? changedSides(source, shot) : noisySides(source, shot),
    );
  const singles = shots.filter((shot) => !isPair(shot)).map((shot) => single(source, shot));
  const films = videosOf(source, videos);
  const notes = traces.map(
    (path) =>
      markup`<p>A browser trace for developers is kept at <code>${short(path)}</code>. It is not part of this report.</p>`,
  );
  if (!shots.length && !films.length && !notes.length) return '';
  const together = singles.length ? markup`<div class="shots">${singles}</div>` : '';
  return markup`<h4>What it looked like</h4>${films}${sides}${together}${notes}`;
};
