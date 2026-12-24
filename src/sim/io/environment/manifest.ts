import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, parseJson } from '../../../kernel';
import { checkManifest, isManifest } from '../../environment/manifest';
import {
  MANIFEST,
  ManifestError,
  formatProblems,
  type Manifest,
} from '../../environment/manifest-types';

export const loadManifest = (root: string): Manifest => {
  const read = attempt(() => readFileSync(join(root, MANIFEST), 'utf8'));
  if (!read.ok) {
    throw new ManifestError(
      `${MANIFEST} was not found. Run phaseproof sim init to write a first one`,
      { cause: read.error },
    );
  }
  const parsed = attempt(() => parseJson(read.value));
  if (!parsed.ok) {
    const why = parsed.error instanceof Error ? parsed.error.message : String(parsed.error);
    throw new ManifestError(`${MANIFEST} is not valid JSON (${why})`, { cause: parsed.error });
  }
  const manifest = parsed.value;
  if (isManifest(manifest)) return manifest;
  throw new ManifestError(formatProblems(checkManifest(manifest)));
};
