// What the output of a test run says about why it failed.
import { stripVTControlCharacters } from 'node:util';

export type Run = {
  readonly code: number;
  // It was stopped at its limit.
  readonly isLate: boolean;
  readonly output: string;
};

// The code could not load, start or compile. Node, Vitest, Jest, tsc and esbuild word it so.
const LOAD: readonly RegExp[] = [
  /\bSyntaxError\b(?!.*\bJSON\b)/,
  /\bERR_(?:MODULE_NOT_FOUND|REQUIRE_\w+|UNSUPPORTED_DIR_IMPORT|PACKAGE_PATH_NOT_EXPORTED)\b/,
  /\bERR_(?:UNKNOWN_FILE_EXTENSION|(?:INVALID|UNSUPPORTED)_TYPESCRIPT_SYNTAX)\b/,
  /Cannot find (?:module|package)\b/,
  /does not provide an export named|Named export .* not found|Class extends value/,
  /Failed to (?:parse source|load url|resolve import|resolve entry)/,
  /Transform failed|TransformError|\[PARSE_ERROR\]|Parse failed|Build failed with \d+ error/,
  /(?:✘|\bX) \[ERROR\]|\berror TS\d+|\bTypeCheckError\b|Unable to compile TypeScript/,
  /Test suite failed to run|Failed Suites \d+/,
];

const COVERAGE: readonly RegExp[] = [
  /Coverage for \S+ \([\d.]+%\) does not meet/,
  /Uncovered \S+ \(\d+\) exceed/,
  /coverage threshold for .* not met/,
  /% \w+ coverage does not meet threshold/,
];

// A test that failed, or an error that ended the run.
const FAILED: readonly RegExp[] = [
  /^(?:#|ℹ) (?:fail|cancelled) [1-9]/,
  /^not ok /,
  /\b(?:Tests|Test Files|Test Suites):?\s+\d+ failed/,
  /^FAIL\s|^● (?!Console)|^[✖×✕] /,
  /\bErrors\s+\d+ error|Unhandled (?:Errors?|Rejection)/,
  /^(?:Uncaught )?(?:[A-Z]\w*)?Error\b|\bERR_ASSERTION\b|^Node\.js v\d/,
];

const SKIPPED = /^(?:#|ℹ) skipped [1-9]|\bTests:?\s.*\b[1-9]\d* skipped/m;

// Without colours and times, so that the same line of two runs is the same line.
export const linesOf = (output: string): readonly string[] =>
  stripVTControlCharacters(output)
    .split(/\r\n|\n|\r/)
    .map((line) => line.replace(/\bduration_ms:? [\d.]+|\b[\d.]+ ?m?s\b/g, '').trim())
    .filter((line) => line !== '');

export const hasSkippedTests = (output: string): boolean =>
  SKIPPED.test(linesOf(output).join('\n'));

const matching = (lines: readonly string[], patterns: readonly RegExp[]): string | undefined =>
  lines.find((line) => patterns.some((pattern) => pattern.test(line)));

// `noise` is what the runs with nothing undone printed, which says nothing about this one.
const freshLines = (output: string, noise: ReadonlySet<string>): readonly string[] =>
  linesOf(output).filter((line) => !noise.has(line));

// A run that fails only because coverage fell below a limit has passed.
export const hasPassed = ({ code, isLate, output }: Run, noise: ReadonlySet<string>): boolean => {
  if (isLate) return false;
  if (code === 0) return true;
  const fresh = freshLines(output, noise);
  return (
    matching(linesOf(output), COVERAGE) !== undefined &&
    matching(fresh, LOAD) === undefined &&
    matching(fresh, FAILED) === undefined
  );
};

const NOT_CALLABLE = /([#\p{ID_Continue}$]+)[)\]'"]* is not a (?:function|constructor)/u;

export type Failure = { readonly kind: 'load' | 'name'; readonly line: string };

// `changed` holds the names whose declarations the change adds or removes.
export const failureOf = (
  output: string,
  noise: ReadonlySet<string>,
  changed: ReadonlySet<string>,
): Failure | null => {
  const fresh = freshLines(output, noise);
  // Node shows its own line that threw above the message, which says more.
  const load =
    matching(
      fresh.filter((line) => !line.startsWith('throw ')),
      LOAD,
    ) ?? matching(fresh, LOAD);
  if (load !== undefined) return { kind: 'load', line: load };
  const name = fresh.find((line) => {
    const called = NOT_CALLABLE.exec(line)?.[1];
    return /\bReferenceError\b/.test(line) || (called !== undefined && changed.has(called));
  });
  return name === undefined ? null : { kind: 'name', line: name };
};
