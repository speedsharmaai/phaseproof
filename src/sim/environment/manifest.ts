// Everything sim.json must hold, in the order the problems are told.
import { isRecord } from '../../kernel';
import { browserProblems } from './manifest-browser';
import { noiseProblems } from './manifest-noise';
import { doorProblems, headProblems, mocksProblems, servicesProblems } from './manifest-parts';
import { problem, type Manifest, type Problem } from './manifest-types';

const MAX_HIDDEN = 200;
const MAX_HIDDEN_LENGTH = 4000;

const isHidden = (value: unknown): boolean =>
  typeof value === 'string' && value.length <= MAX_HIDDEN_LENGTH;

const redactProblems = (redact: unknown): readonly Problem[] => {
  if (redact === undefined) return [];
  if (Array.isArray(redact) && redact.length <= MAX_HIDDEN && redact.every(isHidden)) return [];
  const message = `must be a list of at most ${MAX_HIDDEN} texts to keep out of the proof report`;
  return [problem('redact', message)];
};

export const checkManifest = (manifest: unknown): readonly Problem[] => {
  if (!isRecord(manifest)) return [problem('sim.json', 'the file must hold one JSON object')];
  const services = isRecord(manifest['services']) ? manifest['services'] : {};
  const { noise, browser } = manifest;
  return [
    ...headProblems(manifest),
    ...servicesProblems(manifest['services']),
    ...doorProblems(manifest['door'], services),
    ...mocksProblems(manifest['mocks'], services),
    ...(noise === undefined ? [] : noiseProblems(noise)),
    ...redactProblems(manifest['redact']),
    ...(browser === undefined ? [] : browserProblems(browser, services)),
  ];
};

export const isManifest = (value: unknown): value is Manifest => checkManifest(value).length === 0;
