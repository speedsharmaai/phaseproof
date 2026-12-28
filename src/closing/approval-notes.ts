// What `approve` tells the owner about what was signed.
import { DEFAULT_CONFIG, describeRole, differsFromDefaults, usableDocPath } from '../phase';
import { weakReviewerNote, type Budget, type Config, type Outside, type Row } from '../phase';
import { parseVerdict } from '../reviews';
import { listed } from './words';

export type Opening = {
  readonly noGit: string | null;
  readonly isLost: boolean;
  readonly quick: boolean;
  readonly existingDocs: string | null;
  readonly allowance: string;
  readonly locked: readonly string[];
  readonly wasLocked: readonly string[];
};

export type Signing = {
  readonly quick: boolean;
  readonly table: readonly Row[];
  readonly used: { readonly model: string; readonly effort: string } | null;
  readonly described: readonly string[];
  readonly docsOutside: readonly Outside[];
};

export type Plan = {
  readonly config: Config;
  readonly runs: readonly string[];
  readonly budget: Budget | null;
};

const quickNote = (existingDocs: string | null): string =>
  existingDocs && !parseVerdict(existingDocs).pass
    ? 'Approved as quick even though its docs review failed.'
    : 'Approved as quick: no docs review.';

const LOST =
  'The earlier approval could not be read, so what changed in the scope since then was not checked, and tests and budget are compared from this approval on.';

export const openingNotes = (opening: Opening): readonly string[] => {
  const { noGit, isLost, quick, existingDocs, allowance, locked, wasLocked } = opening;
  const dropped = wasLocked.filter((path) => !locked.includes(path));
  return [
    ...(noGit ? [noGit] : []),
    ...(isLost ? [LOST] : []),
    ...(quick ? [quickNote(existingDocs)] : []),
    ...(allowance ? [`The scope allows removing tests: ${allowance}.`] : []),
    ...(locked.length ? [`Locked tests, closed to edits until the gate: ${listed(locked)}.`] : []),
    ...(dropped.length ? [`No longer locked: ${listed(dropped)}.`] : []),
  ];
};

const signedNote = (table: readonly Row[]): string => {
  const changed = differsFromDefaults(table);
  return changed.length
    ? `Roles signed: ${changed.map(describeRole).join(', ')}; the others are at their defaults.`
    : 'Roles signed: all seven at their defaults.';
};

const startNote = ({ table, used }: Signing): string => {
  if (!used) {
    return 'No doc-reviewer start was recorded for this phase, so the model behind the docs review is not known.';
  }
  const signed = table.find((row) => row.role === 'doc-reviewer');
  const last = `${used.model}/${used.effort}`;
  return used.model === signed?.model && used.effort === signed.effort
    ? `The last recorded doc-reviewer start used ${last}, the one being signed.`
    : `Warning: the last recorded doc-reviewer start used ${last}, but doc-reviewer is being signed as ${signed?.model}/${signed?.effort}.`;
};

const skippedNote = (docsOutside: readonly Outside[]): string => {
  const names = docsOutside.map((o) => `${o.provider}${o.required ? ' (required)' : ''}`);
  return `Skipped, because this is a quick approval with no docs review: ${names.join(', ')} as outside doc reviewer.`;
};

export const roleNotes = (signing: Signing): readonly string[] => {
  const { quick, table, described, docsOutside } = signing;
  const weak = weakReviewerNote(table);
  return [
    signedNote(table),
    ...(quick ? [] : [startNote(signing)]),
    ...(described.length ? [`Outside reviewers signed: ${described.join('; ')}.`] : []),
    ...(quick && docsOutside.length ? [skippedNote(docsOutside)] : []),
    ...(weak ? [`Warning: ${weak}`] : []),
  ];
};

const checksNote = (checks: readonly string[], runs: readonly string[]): string => {
  if (checks.length) return `The gate will run: ${checks.join(' ; ')}.`;
  return runs.length
    ? 'No project checks are configured.'
    : 'No checks are configured, so the gate cannot pass until .phaseproof/config.json has some.';
};

const count = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

const budgetNote = ({ lines, files }: Budget): string => {
  const parts = [
    lines !== null ? count(lines, 'line') : null,
    files !== null ? count(files, 'file') : null,
  ];
  return `Budget: ${parts.filter(Boolean).join(', ')} of code.`;
};

const docsNote = (docPaths: readonly string[]): string => {
  const usable = docPaths.filter(usableDocPath).join(', ');
  return `Always writable as docs: ${usable || 'Markdown files only'}.`;
};

export const planNotes = ({ config, runs, budget }: Plan): readonly string[] => {
  const { checks, docPaths } = config;
  const numbered = runs.map((run, at) => `(${at + 1}) ${run}`).join(' ');
  const isDefault = JSON.stringify(docPaths) === JSON.stringify(DEFAULT_CONFIG.docPaths);
  return [
    checksNote(checks, runs),
    ...(runs.length ? [`For this phase it also runs: ${numbered}.`] : []),
    ...(budget ? [budgetNote(budget)] : []),
    ...(isDefault ? [] : [docsNote(docPaths)]),
  ];
};
