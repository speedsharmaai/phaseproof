// The screenshots, videos and traces of one case, and the list of files the page needs copied.
import { field, listOf, needed } from '../kernel';
import { join } from 'node:path';
import type { StoredRun, ThreeRuns } from './gathered';
import type { Hide } from './hide';
import type { Case, Shot, Video } from './model';

const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,250}$/;

export type Asset = {
  readonly from: string;
  readonly sha256: string;
  readonly ext: 'webm' | 'png';
};

// A file of a run's evidence; its hash is checked when it is copied. Null when the entry names none.
const assetOf = (run: StoredRun, entry: unknown): Asset | null => {
  const file = field(entry, 'file');
  const sha256 = field(entry, 'sha256');
  if (typeof file !== 'string' || !SAFE_FILE.test(file)) return null;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  const ext = file.endsWith('.webm') ? 'webm' : 'png';
  return { from: join(run.dir, 'evidence', file), sha256, ext };
};

export type Context = { readonly runs: ThreeRuns; readonly name: unknown; readonly hide: Hide };

const entriesIn = (run: StoredRun, name: unknown): readonly unknown[] =>
  listOf(run.record.evidence ?? []).filter((entry) => needed(entry, 'scenario') === name);

type Wanted = { readonly kind: string; readonly screen: unknown };

const fileFor = (run: StoredRun, name: unknown, { kind, screen }: Wanted): Asset | null => {
  const found = entriesIn(run, name).find(
    (entry) =>
      field(entry, 'kind') === kind &&
      field(entry, 'step') === field(screen, 'step') &&
      field(entry, 'name') === field(screen, 'name'),
  );
  return assetOf(run, found);
};

const shotOf = (screen: unknown, { runs, name, hide }: Context): Shot<Asset> => {
  const [before, , after] = runs;
  const shown = hide.text(needed(screen, 'name'));
  const status = field(screen, 'status');
  const picture = { kind: 'screenshot', screen };
  return {
    name: shown,
    status,
    before: status === 'same' || status === 'new' ? null : fileFor(before, name, picture),
    after: status === 'gone' ? null : fileFor(after, name, picture),
    diff: status === 'changed' ? fileFor(after, name, { kind: 'diff', screen }) : null,
  };
};

const traceOf = (run: StoredRun, entry: unknown, hide: Hide): string =>
  `.phaseproof/cache/sim/${run.record.run}/evidence/${hide.text(field(entry, 'file'))}`;

const videoOf = (run: StoredRun, entry: unknown, hide: Hide): Video<Asset> => {
  const name = hide.text(field(entry, 'name'));
  if (!field(entry, 'large')) return { name, asset: assetOf(run, entry), note: null };
  const note = `The video is over 50 MB, so it is not in the report. It is at ${traceOf(run, entry, hide)}`;
  return { name, asset: null, note };
};

type Evidence = Pick<Case<Asset>, 'shots' | 'videos' | 'traces'>;

export const evidenceOf = (screens: unknown, context: Context): Evidence => {
  const { runs, name, hide } = context;
  const [, , after] = runs;
  const shots = listOf(screens ?? []).map((screen) => shotOf(screen, context));
  const mine = entriesIn(after, name);
  const videos = mine
    .filter((entry) => field(entry, 'kind') === 'video')
    .map((entry) => videoOf(after, entry, hide));
  const traces = mine
    .filter((entry) => field(entry, 'kind') === 'trace')
    .map((entry) => traceOf(after, entry, hide));
  return { shots, videos, traces };
};

const filesOf = ({ shots, videos }: Case<Asset>): readonly (Asset | null)[] => [
  ...shots.flatMap(({ before, after, diff }) => [before, after, diff]),
  ...videos.map(({ asset }) => asset),
];

type Listed = { readonly assets: readonly Asset[]; readonly cases: readonly Case[] };

// Each file once, in the order the page first needs it; the cases point at it by its place.
export const listAssets = (cases: readonly Case<Asset>[]): Listed => {
  const wanted = cases.flatMap(filesOf).filter((asset) => asset !== null);
  const firsts = new Map([...wanted].reverse().map((asset) => [asset.sha256, asset]));
  const assets = wanted.filter((asset) => firsts.get(asset.sha256) === asset);
  const places = new Map(assets.map((asset, place) => [asset.sha256, place]));
  const placeOf = (asset: Asset | null): number | null =>
    asset === null ? null : (places.get(asset.sha256) ?? null);
  const numbered = cases.map((found): Case => ({
    ...found,
    shots: found.shots.map((shot) => ({
      ...shot,
      before: placeOf(shot.before),
      after: placeOf(shot.after),
      diff: placeOf(shot.diff),
    })),
    videos: found.videos.map((video) => ({ ...video, asset: placeOf(video.asset) })),
  }));
  return { assets, cases: numbered };
};
