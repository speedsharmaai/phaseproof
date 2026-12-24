// The few shapes of TOML that pyproject.toml needs: table heads, strings and brackets.
// A quoted string, or a quote that is never closed.
const STRING = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^']*'|["']/g;

const contentOf = (quoted: string): string =>
  quoted.startsWith('"') ? quoted.slice(1, -1).replace(/\\([\s\S])/g, '$1') : quoted.slice(1, -1);

// The strings on a line, up to the first one that is never closed.
export const quotedStrings = (line: string): readonly string[] => {
  const found: string[] = [];
  for (const [quoted] of line.matchAll(STRING)) {
    if (quoted.length === 1) break;
    found.push(contentOf(quoted));
  }
  return found;
};

const lengthOf = (pattern: RegExp, line: string): number => pattern.exec(line)?.[0].length ?? 0;

export const tableHead = (line: string): string | null => {
  const open = lengthOf(/^\[*/, line);
  const close = line.length - lengthOf(/(?<!\])\]+$/, line);
  if (open === 0 || close === line.length) return null;
  const name = line.slice(open, close).trim();
  return name && !name.includes(']') ? name : null;
};

// Strings are stepped over, so a bracket inside one does not count. An open string takes the rest.
const BRACKET = /"[^"\\]*(?:\\[\s\S]?[^"\\]*)*"?|'[^']*'?|[[\]]/g;

const STEPS: Readonly<Record<string, number>> = { '[': 1, ']': -1 };

export const bracketDepth = (line: string): number =>
  (line.match(BRACKET) ?? []).reduce((depth, piece) => depth + (STEPS[piece] ?? 0), 0);
