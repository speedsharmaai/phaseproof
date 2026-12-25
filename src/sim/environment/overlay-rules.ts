// What the overlay may change. It may not change how a project service is built, nor mount
// anything over one that is built from the repo: either would run other code than the code that
// was fingerprinted.
import { isDeepStrictEqual } from 'node:util';
import { isRecord } from '../../kernel';
import { OVERLAY } from './manifest-types';

const MOUNTS = ['volumes', 'tmpfs', 'configs', 'secrets'];

// A service of the merged compose model, as docker prints it.
export type ModelService = Readonly<Record<string, unknown>>;
export type Services = Readonly<Record<string, ModelService>>;

export type OverlayProblem = {
  readonly service: string;
  readonly key: string;
  readonly message: string;
};

const field = (value: unknown, name: string): unknown =>
  isRecord(value) ? value[name] : undefined;

const targetOf = (mount: unknown): string => String(field(mount, 'target') ?? mount);

const byTarget = (list: unknown): readonly unknown[] => {
  const mounts: readonly unknown[] = Array.isArray(list) ? list : [];
  return [...mounts].sort((a, b) => targetOf(a).localeCompare(targetOf(b)));
};

const buildProblems = (
  name: string,
  was: ModelService,
  now: ModelService,
): readonly OverlayProblem[] => {
  if (isDeepStrictEqual(was['build'], now['build'])) return [];
  const message = 'the overlay changes how this service is built';
  return [{ service: name, key: 'build', message }];
};

const mountProblems = (
  name: string,
  was: ModelService,
  now: ModelService,
): readonly OverlayProblem[] => {
  if (!was['build']) return [];
  const message = 'the overlay mounts something over a service that is built from the repo';
  return MOUNTS.filter((key) => !isDeepStrictEqual(byTarget(was[key]), byTarget(now[key]))).map(
    (key) => ({ service: name, key, message }),
  );
};

export const overlayProblems = (base: Services, merged: Services): readonly OverlayProblem[] =>
  Object.entries(base).flatMap(([name, was]) => {
    const now = merged[name];
    if (!now) return [];
    return [...buildProblems(name, was, now), ...mountProblems(name, was, now)];
  });

const describeMount = (mount: unknown): string => {
  // Docker does not print an empty mount. A summary that skipped one would be signed as whole.
  if (mount === null) throw new TypeError('the compose model holds an empty mount');
  return `${field(mount, 'source') ?? 'volume'}:${field(mount, 'target')}`;
};

const mountText = (service: ModelService): string =>
  byTarget(service['volumes']).map(describeMount).join(', ') || 'none';

const environmentOf = (service: ModelService | undefined): Readonly<Record<string, unknown>> => {
  const environment = service?.['environment'];
  return isRecord(environment) ? environment : {};
};

const sourceText = ({ build, image }: ModelService): string => {
  if (!build) return `image ${image}`;
  return `built from ${typeof build === 'string' ? build : field(build, 'context')}`;
};

const overrides = (was: ModelService, now: ModelService): readonly string[] => {
  const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])];
  const changed = keys.filter(
    (key) => key !== 'environment' && !isDeepStrictEqual(was[key], now[key]),
  );
  const [before, after] = [environmentOf(was), environmentOf(now)];
  const set = Object.keys(after).filter((key) => !isDeepStrictEqual(before[key], after[key]));
  return [...changed, ...set.map((key) => `environment.${key}`)];
};

const summaryLine = (name: string, was: ModelService | undefined, now: ModelService): string => {
  const what = sourceText(now);
  if (!was) return `  ${name}: new in the overlay, ${what}, mounts ${mountText(now)}`;
  const sets = overrides(was, now).join(', ') || 'nothing';
  return `  ${name}: ${what}, mounts ${mountText(now)}, overrides ${sets}`;
};

export const overlaySummary = (base: Services, merged: Services): readonly string[] =>
  Object.entries(merged).map(([name, service]) => summaryLine(name, base[name], service));

export const overlayFile = (manifest: { readonly overlay?: string }): string =>
  manifest.overlay ?? OVERLAY;
