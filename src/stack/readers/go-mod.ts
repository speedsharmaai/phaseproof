// go.mod. Indirect requirements are left out.
import { problemAt, type Manifest, type Read } from './read';

type Found = { readonly deps: Manifest['deps']; readonly problems: string[] };

type Line = { readonly text: string; readonly line: number };

const requirement = (found: Found, { text, line }: Line, isListed: boolean): void => {
  const pattern = isListed ? /^(\S+)\s+v\S+/ : /^require\s+(\S+)\s+v\S+/;
  const pkg = pattern.exec(text)?.[1];
  if (pkg !== undefined) {
    if (!/\/\/\s*indirect/.test(text)) found.deps.push({ pkg, line });
  } else if (isListed && text && !text.startsWith('//')) {
    found.problems.push(problemAt(line, 'a require line this reader cannot parse'));
  }
};

export const readGoMod = (text: string): Read<Manifest> => {
  const found: Found = { deps: [], problems: [] };
  const lines = text.split('\n').map((raw) => raw.trim());
  // Answers whether the line after this one is inside `require ( ... )`.
  const step = (isListed: boolean, current: string, index: number): boolean => {
    if (/^require\s*\($/.test(current)) return true;
    if (isListed && current === ')') return false;
    requirement(found, { text: current, line: index + 1 }, isListed);
    return isListed;
  };
  lines.reduce(step, false);
  const modules = lines.flatMap((line) => /^module\s+(\S+)/.exec(line)?.[1] ?? []);
  return {
    value: { name: modules.at(-1) ?? null, deps: found.deps },
    problems: found.problems,
  };
};
