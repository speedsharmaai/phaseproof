// The source: code. What one file says about the things that are wanted from it.
import type { Ecosystem } from '../table';
import type { Wanted } from './declared';
import { pythonImports } from './python-imports';

// The line a file imports each wanted package on, if it does.
export const importLines = (
  lines: readonly string[],
  wanted: readonly Wanted[],
  ecosystem: Ecosystem,
): ReadonlyMap<Wanted, number> => {
  const python =
    ecosystem === 'pip' ? new Map(pythonImports(lines).map(({ top, line }) => [top, line])) : null;
  const lineOf = ({ module, pattern }: Wanted): number => {
    if (python) return python.get(module ?? '') ?? 0;
    return lines.findIndex((text) => pattern?.test(text)) + 1;
  };
  return new Map(
    wanted.flatMap((each) => {
      const line = lineOf(each);
      return line ? [[each, line] as const] : [];
    }),
  );
};

export const wordsOf = (line: string): readonly string[] =>
  line.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];

export const bundlerLine = (lines: readonly string[]): number =>
  lines.findIndex((text) => /^\s*Bundler\.require\b/.test(text)) + 1;
