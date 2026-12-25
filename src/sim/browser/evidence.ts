// What a browser run is allowed to leave behind, and the names its files are kept under.
import { isRecord } from '../../kernel';

export const KEEP_RUNS = 3;
export const LARGE_VIDEO = 50 * 1024 * 1024;
export const EVIDENCE_LIMITS = {
  entries: 3000,
  depth: 8,
  file: 1024 * 1024 * 1024,
  index: 256 * 1024,
  shots: 200,
} as const;

export class EvidenceError extends Error {}

const SHOT = /^[a-z0-9][a-z0-9-]{0,40}$/;
const VERDICTS: readonly unknown[] = ['written', 'same', 'changed', 'new'];
const NOT_A_SHOT = 'shots/index.json has an entry that is not {name, file, verdict, diff}';

export type Shot = {
  readonly name: string;
  readonly file: string;
  readonly verdict: string;
  readonly diff?: string;
};

const isShot = (shot: unknown): shot is Shot => {
  if (!isRecord(shot)) return false;
  const { name, file, verdict, diff } = shot;
  if (typeof name !== 'string' || !SHOT.test(name) || file !== `${name}.png`) return false;
  return VERDICTS.includes(verdict) && (diff === undefined || diff === `${name}.diff.png`);
};

// What shots/index.json holds. Anything that is not exactly that shape is refused.
export const checkShots = (list: unknown): readonly Shot[] => {
  if (!Array.isArray(list) || list.length > EVIDENCE_LIMITS.shots) {
    throw new EvidenceError(
      `shots/index.json must be a list of at most ${EVIDENCE_LIMITS.shots} screenshots`,
    );
  }
  const entries: readonly unknown[] = list;
  const names = new Map(entries.map((shot, index) => [isShot(shot) ? shot.name : null, index]));
  return entries.map((shot, index) => {
    if (!isShot(shot)) throw new EvidenceError(NOT_A_SHOT);
    if (names.get(shot.name) !== index) {
      throw new EvidenceError(
        `two screenshots are both called ${shot.name}: each needs its own name`,
      );
    }
    return shot;
  });
};

export type Wanted = {
  readonly kind: 'screenshot' | 'diff' | 'video' | 'trace';
  readonly name: string;
  // Where the browser left it.
  readonly from: string;
  readonly extra: Readonly<Record<string, string>>;
};

export type Where = { readonly scenario: string; readonly step: number | string };

const shotFiles = (shot: Shot, { scenario, step }: Where): readonly Wanted[] => {
  const { name, file, verdict, diff } = shot;
  const compared = diff ? { diff: `${scenario}.${step}.diff.${name}.png` } : {};
  const extra = { verdict, ...compared };
  const screenshot = { kind: 'screenshot', name, from: `shots/${file}`, extra } as const;
  if (!diff) return [screenshot];
  return [screenshot, { kind: 'diff', name, from: `shots/${diff}`, extra: {} }];
};

const recording = (path: string): readonly Wanted[] => {
  const match = /^results\/(?:.*\/)?([^/]+)\/(video\.webm|trace\.zip)$/.exec(path);
  if (!match) return [];
  const [, test = '', file] = match;
  const name =
    test
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .slice(0, 80) || 'test';
  return [{ kind: file === 'video.webm' ? 'video' : 'trace', name, from: path, extra: {} }];
};

export const wantedFiles = (
  shots: readonly Shot[],
  paths: readonly string[],
  where: Where,
): readonly Wanted[] => [
  ...shots.flatMap((shot) => shotFiles(shot, where)),
  ...paths.flatMap(recording),
];

export const keptName = ({ kind, name, from }: Wanted, { scenario, step }: Where): string =>
  `${scenario}.${step}.${kind}.${name}${from.slice(from.lastIndexOf('.'))}`;
