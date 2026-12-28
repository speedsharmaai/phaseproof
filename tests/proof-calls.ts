// The report's steps, with the project folder first, as the tests pass it.
import { htmlOf, markup } from '../src/proof/page/markup';
import { buildModel as build } from '../src/proof/io/model';
import { checkOut as check } from '../src/proof/io/out';
import {
  renameRetry as retry,
  writeReport as report,
  writeSingle as single,
  type Rename,
  type Report,
  type ReportOptions,
  type SingleOptions,
} from '../src/proof/io/write';

type Run = Parameters<typeof build>[1];
type Hide = Parameters<typeof build>[2];

export const esc = (value: unknown): string => htmlOf(markup`${value}`);

export const buildModel = (
  root: string,
  phase: Run['phase'],
  record: Run['record'],
  { hide, fresh }: { readonly hide?: Hide; readonly fresh?: Run['fresh'] } = {},
): ReturnType<typeof build> =>
  build(root, { phase, record, ...(fresh === undefined ? {} : { fresh }) }, hide);

export const checkOut = (
  root: string,
  wanted: string,
  files: readonly string[],
  cwd?: string,
): string => check(root, { wanted, cwd }, files);

export const renameRetry = (from: string, to: string, rename?: Rename): ReturnType<typeof retry> =>
  retry(from, to, { rename });

export const writeReport = (
  root: string,
  phase: string,
  record: Parameters<typeof report>[0]['record'],
  options?: ReportOptions,
): Report => report({ root, phase, record }, options);

export const writeSingle = (
  root: string,
  _phase: string,
  drawn: Report,
  options?: SingleOptions,
): string => single(root, drawn, options);
