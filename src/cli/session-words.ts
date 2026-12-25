// The words of the note a new session gets, from texts already read.
import { field, visibleText } from '../kernel';
import { scopeField } from '../phase';
import type { Verdict } from '../reviews';

export const cut = (text: string, length: number): string =>
  text.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');

export const clip = (text: string, max: number): string =>
  text.length > max ? `${cut(text, max - 3)}...` : text;

export const scopeNote = (scope: string, name: string): string | null => {
  const value = scopeField(scope, name);
  return value ? clip(value, 300) : null;
};

const HEADING = /^##\s+(.+)$/;
const OPEN_TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+(.+)$/;

export const taskInProgress = (tasks: string): string | null => {
  const lines = visibleText(tasks).split('\n');
  const at = lines.findIndex((line) => OPEN_TASK.test(line));
  const task = OPEN_TASK.exec(lines[at] ?? '')?.[1];
  if (task === undefined) return null;
  const heading = lines.slice(0, at).findLast((line) => HEADING.test(line)) ?? '';
  const section = HEADING.exec(heading)?.[1]?.trim();
  return `${section ? `${section}: ` : ''}${task.trim()}`;
};

export const blockerLines = (
  { blockers }: Verdict,
  phase: string,
  isEditedSince: boolean,
): string[] => {
  if (!blockers.length) return [];
  const later = isEditedSince
    ? ' (code was edited after this review, so some may be fixed; the next review decides)'
    : '';
  return [
    `Blockers in the last code review, .phaseproof/reviews/phase-${phase}-code.md${later}:`,
    ...blockers.slice(0, 3).map((blocker) => `  ${clip(blocker.trim(), 200)}`),
    ...(blockers.length > 3 ? [`  and ${blockers.length - 3} more`] : []),
  ];
};

export const failingResults = (run: unknown): unknown[] => {
  const results = field(run, 'results');
  if (!Array.isArray(results)) return [];
  return results.filter((result: unknown) => Boolean(result) && field(result, 'code') !== 0);
};

export const failedRunLines = (failing: readonly unknown[], isEditedSince: boolean): string[] => {
  if (!failing.length) return [];
  const later = isEditedSince ? ' (code was edited after this run; run check again)' : '';
  const commands = failing.slice(0, 3).map((result) => clip(String(field(result, 'cmd')), 120));
  const tail = String(field(failing[0], 'tail') ?? '')
    .split('\n')
    .filter((line) => line.trim())
    .slice(-5);
  return [
    `Last check run failed${later}: ${commands.join(', ')}`,
    ...tail.map((line) => `  ${clip(line, 160)}`),
  ];
};
