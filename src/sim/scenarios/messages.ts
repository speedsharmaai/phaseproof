// What the broker's command line prints.
import { attempt, parseJson } from '../../kernel';
import { cutTo, StepFail, type Hide } from './step-fail';

export const jsonLines = (text: string): readonly unknown[] =>
  text.split('\n').flatMap((line) => {
    if (!line.trim()) return [];
    const parsed = attempt(() => parseJson(line));
    return parsed.ok ? [parsed.value] : [];
  });

export type Row = { readonly p: number; readonly o: number; readonly v: string | undefined };

export const rows = (text: string): readonly Row[] =>
  text.split('\n').flatMap((line) => {
    const match = /^(\d+) (\d+)(?: (.*))?$/.exec(line.trim());
    return match ? [{ p: Number(match[1]), o: Number(match[2]), v: match[3] }] : [];
  });

export type Ends = Readonly<Record<string, number>>;

type Described = { readonly topic: string; readonly output: string; readonly hide: Hide };

const endOf = ({ topic, hide }: Described, line: string): readonly [string, number][] => {
  const match = /^(\d+)\s.*\s(\d+)\s*$/.exec(line);
  if (match) return [[String(match[1]), Number(match[2])]];
  if (!/^\d/.test(line)) return [];
  throw new StepFail(
    'offsets',
    `could not read where ${topic} ends: a partition row was not in the expected form ` +
      `(${cutTo(hide, line, 80)})`,
  );
};

// The high watermark of every partition in `rpk topic describe -p`, empty ones too.
export const endsIn = (described: Described): Ends => {
  const lines = described.output.split('\n').map((line) => line.trim());
  const ends = Object.fromEntries(lines.flatMap((line) => endOf(described, line)));
  if (!Object.keys(ends).length && lines.filter(Boolean).length > 1) {
    throw new StepFail(
      'offsets',
      `could not read where ${described.topic} ends: its description was not in the expected ` +
        'form',
    );
  }
  return ends;
};
