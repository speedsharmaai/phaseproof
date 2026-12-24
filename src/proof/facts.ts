// The checks the gate ran and the environment the runs ran in.
import { field, needed } from '../kernel';
import type { Gathered } from './gathered';
import type { Hide } from './hide';
import type { Environment, ImageRow, Model } from './model';

export const checksOf = ({ checks: { run, note } }: Gathered, hide: Hide): Model['checks'] => {
  const results = field(run, 'results');
  if (!Array.isArray(results)) {
    return { results: [], note: 'No check run is recorded for this phase.' };
  }
  return {
    ranAt: field(run, 'ranAt'),
    note,
    results: results.map((result: unknown) => ({
      cmd: hide.text(String(needed(result, 'cmd'))),
      ok: field(result, 'code') === 0,
      ms: field(result, 'ms'),
      tail: hide.text(String(field(result, 'tail') ?? '')),
    })),
  };
};

type Recorded = Gathered['runs'][number]['record'];

type Both = { readonly before: Recorded; readonly after: Recorded };

const earlierOf = ({ before }: Both, service: string, hide: Hide): ImageRow['before'] => {
  const earlier = before.images[service];
  if (!earlier) return null;
  const { id, how, ref } = earlier;
  return { id, how, ref: ref && hide.text(ref) };
};

const madeOf = ({ after }: Both, service: string): Pick<ImageRow, 'id' | 'how'> => {
  const made = after.images[service];
  return {
    id: made?.id ?? after.used?.[service]?.id ?? '',
    how: made?.how ?? 'a published image, the same in both runs',
  };
};

const imageOf = (runs: Both, service: string, hide: Hide): ImageRow => ({
  service: hide.text(service),
  image: hide.text(runs.after.used?.[service]?.image ?? ''),
  ...madeOf(runs, service),
  before: earlierOf(runs, service, hide),
});

const imagesOf = ({ runs }: Gathered, hide: Hide): readonly ImageRow[] => {
  const [{ record: before }, , { record: after }] = runs;
  const services = new Set([...Object.keys(after.used ?? {}), ...Object.keys(after.images)]);
  return [...services].sort().map((service) => imageOf({ before, after }, service, hide));
};

const browserOf = ({ runs }: Gathered, hide: Hide): Environment['browser'] => {
  const { browser } = runs[2].record;
  if (!browser) return null;
  if (browser.mode !== 'container') return { how: 'a browser on this machine, NOT sealed' };
  return {
    image: hide.text(browser.image),
    id: browser.imageId,
    how: `Playwright ${browser.playwright}, inside the sealed network`,
  };
};

export const environmentOf = (read: Gathered, hide: Hide): Environment => ({
  stack: read.stack.slice(0, 60).map((entry) => ({
    kind: String(needed(entry, 'kind')),
    name: hide.text(String(field(entry, 'name'))),
    folder: hide.text(String(field(entry, 'folder'))),
  })),
  images: imagesOf(read, hide),
  browser: browserOf(read, hide),
  mocks: Object.entries(read.manifest.mocks ?? {}).map(([api, mock]) => ({
    api: hide.text(api),
    service: hide.text(mock.service),
  })),
});
