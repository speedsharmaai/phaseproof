// The names of the keys in an env file. Values are never kept.
export type EnvName = { readonly key: string; readonly line: number };

// A value in quotes goes on until a quote that no backslash stands before.
const CLOSERS: Readonly<Record<string, RegExp>> = {
  '"': /(?<!\\)"/,
  "'": /(?<!\\)'/,
  '`': /(?<!\\)`/,
};

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(["'`]?)/;

export const readEnv = (text: string): EnvName[] => {
  const keys: EnvName[] = [];
  // Takes the closing quote that is awaited, and answers the one awaited after the line.
  const step = (awaited: RegExp | null, line: string, index: number): RegExp | null => {
    if (awaited) return awaited.test(line) ? null : awaited;
    const found = ASSIGNMENT.exec(line);
    if (!found) return null;
    const [assignment, key = '', quote = ''] = found;
    keys.push({ key, line: index + 1 });
    const closer = CLOSERS[quote];
    return closer && !closer.test(line.slice(assignment.length)) ? closer : null;
  };
  text.split('\n').reduce(step, null);
  return keys;
};
