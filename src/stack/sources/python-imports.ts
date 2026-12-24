// The top-level modules a Python file imports, each with the first line that does.
import { withoutStrings } from './python-strings';

const MAX_CONTINUED = 200;

export type Imported = { readonly line: number; readonly top: string };

const modulesOf = (statement: string): readonly string[] => {
  if (/^import[ \t]/.test(statement)) {
    return statement
      .slice(7)
      .split(',')
      .flatMap((name) => /^([A-Za-z_]\w*)/.exec(name.trim())?.[1] ?? []);
  }
  const from = /^from\s+([A-Za-z_]\w*)(?:\.[\w.]*)?\s+import\b/.exec(statement)?.[1];
  return from === undefined ? [] : [from];
};

// Where to go on from, and whether that line still ends the list of names before it.
type Place = { readonly resumeAt: number; readonly closedAt: number };

// The names in `from x import (` go over lines, and are passed over up to the `)`.
const passList = (lines: readonly string[], at: number): Place => {
  const limit = Math.min(lines.length, at + MAX_CONTINUED);
  const offset = lines.slice(at + 1, limit).findIndex((line) => line.includes(')'));
  if (offset < 0) return { resumeAt: limit, closedAt: -1 };
  return { resumeAt: at + 1 + offset, closedAt: at + 1 + offset };
};

export const pythonImports = (lines: readonly string[]): readonly Imported[] => {
  const clean = withoutStrings(lines);
  const seen = new Map<string, number>();
  const step = (place: Place, written: string, index: number): Place => {
    // Every statement looked for has the word in it, so other lines are not taken apart.
    if (index < place.resumeAt || !written.includes('import')) return place;
    const line = index === place.closedAt ? written.slice(written.indexOf(')') + 1) : written;
    const statements = line.split(';').map((part) => part.trim());
    for (const top of statements.flatMap(modulesOf)) {
      if (!seen.has(top)) seen.set(top, index + 1);
    }
    const opens = /^from\s+[\w.]+\s+import\s*\($/.test(statements.at(-1) ?? '');
    return opens ? passList(clean, index) : place;
  };
  clean.reduce(step, { resumeAt: 0, closedAt: -1 });
  return [...seen].map(([top, line]) => ({ line, top }));
};
