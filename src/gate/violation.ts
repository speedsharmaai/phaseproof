// What the agent and the owner are told when a command wrote code that is closed.
import { firstFew } from './fingerprint';

export type Changes = {
  readonly changed: readonly string[];
  readonly committed: readonly string[];
  // Taken from the stored record, so a damaged one can put something else than a path here.
  readonly discarded?: readonly unknown[];
  // Changed files that held work of the owner's that was not committed.
  readonly overwritten?: readonly string[];
};

const SHOWN = 10;

const list = (files: readonly unknown[]): string => firstFew(files, SHOWN);

const sentence = (files: readonly unknown[] | undefined, say: (names: string) => string) =>
  files?.length ? [say(list(files))] : [];

const shortened = (reason: string): string => {
  const [first = ''] = reason.replace(/^phaseproof: /, '').split(/\.\s/);
  return `${first.replace(/\.$/, '')}.`;
};

export const describeViolation = (
  phaseReason: string,
  { changed, committed, discarded, overwritten }: Changes,
  what = 'shell command',
): string =>
  [
    ...sentence(
      changed,
      (names) => `phaseproof: code changed during that ${what} while code is closed: ${names}.`,
    ),
    ...sentence(
      overwritten,
      (names) =>
        `phaseproof: these files already had the owner's uncommitted changes, and the command overwrote them: ${names}.`,
    ),
    ...sentence(
      discarded,
      (names) =>
        `phaseproof: uncommitted changes that existed before the command are gone now: ${names}.`,
    ),
    ...sentence(
      committed,
      (names) =>
        `phaseproof: HEAD moved during that command (commit, reset or checkout), and the code it points to differs from before: ${names}.`,
    ),
    'phaseproof did not touch any file. Do not modify, restore, move or delete these files, and do not run git checkout, restore, reset, stash or clean to "fix" this.',
    'Stop, tell the owner exactly what you ran, and wait for their decision.',
    `Code is closed because ${shortened(phaseReason)}`,
  ].join(' ');

export const ownerNotice = (
  { changed, committed, discarded, overwritten = [] }: Changes,
  what = 'shell command',
): string => {
  const plain = changed.filter((path) => !overwritten.includes(path));
  const parts = [
    ...sentence(plain, (names) => `changed ${names}`),
    ...sentence(overwritten, (names) => `overwrote your uncommitted changes in ${names}`),
    ...sentence(discarded, (names) => `wiped your uncommitted changes in ${names}`),
    ...sentence(committed, (names) => `moved HEAD, so the committed code in ${names} is different`),
  ];
  return `phaseproof: while the phase is closed, a ${what} ${parts.join('; ')}. phaseproof did not touch any file. Claude was asked to stop and wait for you.`;
};
