// Copies what the browser left into the evidence folder, named by scenario and step, and hashes
// each file after the copy.
import { lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseJson } from '../../../kernel';
import {
  checkShots,
  EVIDENCE_LIMITS,
  EvidenceError,
  keptName,
  LARGE_VIDEO,
  wantedFiles,
  type Shot,
  type Wanted,
  type Where,
} from '../../browser/evidence';
import { copyHashed, walk, type Copied } from './files';

// The text of shots/index.json, or null when the test wrote none.
const indexText = (raw: string): string | null => {
  const path = join(raw, 'shots', 'index.json');
  try {
    const stats = lstatSync(path);
    if (!stats.isFile() || stats.size > EVIDENCE_LIMITS.index) {
      throw new EvidenceError(`shots/index.json is larger than ${EVIDENCE_LIMITS.index / 1024} KB`);
    }
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    return null;
  }
};

// shots/index.json, written by the test's helper: [{name, file, verdict, diff?}].
export const readShots = (raw: string): readonly Shot[] => {
  const text = indexText(raw);
  if (text === null) return [];
  try {
    return checkShots(parseJson(text));
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    throw new EvidenceError('shots/index.json is not valid JSON', { cause: error });
  }
};

export type Entry = Copied & {
  readonly kind: Wanted['kind'];
  readonly name: string;
  readonly scenario: string;
  readonly step: Where['step'];
  readonly file: string;
  readonly large?: true;
  readonly verdict?: string;
  readonly diff?: string;
};

type Copy = {
  readonly raw: string;
  readonly evidence: string;
  readonly where: Where;
  // The size of each file the walk found.
  readonly sizes: ReadonlyMap<string, number>;
};

const checkSize = ({ sizes }: Copy, { kind, name, from }: Wanted): void => {
  const size = sizes.get(from);
  if (size === undefined) {
    throw new EvidenceError(
      `${from} is missing, or is a link and not a file, so the ${kind} "${name}" cannot be kept`,
    );
  }
  if (size > EVIDENCE_LIMITS.file) {
    throw new EvidenceError(
      `${from} is larger than ${EVIDENCE_LIMITS.file / 1024 ** 3} GB, so the ${kind} "${name}" ` +
        'cannot be kept',
    );
  }
};

const copied = (copy: Copy, wanted: Wanted, file: string): Copied => {
  try {
    return copyHashed(join(copy.raw, wanted.from), join(copy.evidence, file));
  } catch (error) {
    throw new EvidenceError(
      `${wanted.from} could not be read as a plain file, so the ${wanted.kind} ` +
        `"${wanted.name}" cannot be kept`,
      { cause: error },
    );
  }
};

const keep = (copy: Copy, wanted: Wanted): Entry => {
  checkSize(copy, wanted);
  const { kind, name, extra } = wanted;
  const file = keptName(wanted, copy.where);
  mkdirSync(copy.evidence, { recursive: true });
  const { size, sha256 } = copied(copy, wanted, file);
  const large = kind === 'video' && size > LARGE_VIDEO ? ({ large: true } as const) : {};
  const { scenario, step } = copy.where;
  return { kind, name, scenario, step, file, size, sha256, ...large, ...extra };
};

export const collect = (raw: string, evidence: string, where: Where): readonly Entry[] => {
  const sizes = new Map(walk(raw).map((found) => [found.path, found.size]));
  const copy = { raw, evidence, where, sizes };
  const entries = wantedFiles(readShots(raw), [...sizes.keys()], where).map((wanted) =>
    keep(copy, wanted),
  );
  const first = new Map([...entries].reverse().map((entry) => [entry.file, entry]));
  const twice = entries.find((entry) => first.get(entry.file) !== entry);
  if (twice) {
    throw new EvidenceError(
      `two files would be named ${twice.file}: the tests need different names`,
    );
  }
  return entries;
};
