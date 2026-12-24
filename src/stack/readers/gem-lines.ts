// What one line of a Gemfile says: a gem, the start of a group block, or its end.

// The names of `group :a, :b do`, or null for any other line.
export const groupNames = (line: string): string | null => {
  const text = line.trim();
  if (!/^group(?![A-Za-z0-9_])/.test(text)) return null;
  const rest = text.slice(5).trimEnd();
  if (!/(?<![A-Za-z0-9_])do$/.test(rest)) return null;
  const inner = rest.slice(0, -2).trim();
  const names = inner.startsWith('(') ? inner.slice(1).trim() : inner;
  return names.endsWith(')') ? names.slice(0, -1) : names;
};

export type Gem = { readonly pkg: string; readonly rest: string };

export const gemOf = (line: string): Gem | null => {
  const text = line.trimStart();
  const head = /^gem(?![A-Za-z0-9_])[ \t\r\n]*(?:\([ \t\r\n]*)?(["'])/.exec(text);
  if (!head) return null;
  const [opening, quote = ''] = head;
  const end = text.indexOf(quote, opening.length);
  const pkg = end < 0 ? '' : text.slice(opening.length, end);
  return pkg && !/["']/.test(pkg) ? { pkg, rest: text.slice(end + 1) } : null;
};

export const isEnd = (line: string): boolean => /^\s*end(?![A-Za-z0-9_])/.test(line);
