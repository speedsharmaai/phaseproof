// pyproject.toml, both the standard list and Poetry's table.
import { Unreadable } from '../yaml';
import { pipName } from './pip-name';
import { problemAt, type Manifest, type Read } from './read';
import { bracketDepth, quotedStrings, tableHead } from './toml';

type Found = { readonly deps: Manifest['deps']; readonly problems: string[] };

type Place = {
  readonly table: string;
  // How deep in the brackets of a dependency list that goes over several lines.
  readonly depth: number;
  readonly name: string | null;
};

const listed = (found: Found, text: string, line: number): void => {
  for (const each of quotedStrings(text)) {
    if (/extra\s*==/.test(each)) continue;
    const pkg = pipName(each.trim());
    if (pkg === null) found.problems.push(problemAt(line, 'a dependency this reader cannot parse'));
    else found.deps.push({ pkg, line });
  }
};

const poetry = (found: Found, text: string, line: number): void => {
  const pkg = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(text)?.[1];
  if (pkg === undefined) {
    found.problems.push(problemAt(line, 'a dependency line this reader cannot parse'));
  } else if (pkg.toLowerCase() !== 'python' && !/\boptional\s*=\s*true\b/.test(text)) {
    found.deps.push({ pkg, line });
  }
};

const openList = (found: Found, text: string, line: number): number => {
  if (!text.includes('[')) {
    throw new Unreadable(problemAt(line, 'dependencies that are not a list'));
  }
  const list = text.slice(text.indexOf('['));
  listed(found, list, line);
  return bracketDepth(list);
};

const enterTable = (found: Found, table: string, line: number): void => {
  if (!/^tool\.poetry\.dependencies\./.test(table)) return;
  const why = 'a dependency written as its own table, which this reader does not read';
  found.problems.push(problemAt(line, why));
};

// A line of a table, outside any dependency list.
const inTable = (found: Found, place: Place, { text, line }: Line): Place => {
  const head = tableHead(text);
  if (head !== null) {
    enterTable(found, head, line);
    return { ...place, table: head };
  }
  const isList = place.table === 'project' && /^dependencies\s*=/.test(text);
  const depth = isList ? openList(found, text, line) : place.depth;
  if (place.table === 'tool.poetry.dependencies' && text) poetry(found, text, line);
  return { ...place, depth };
};

type Line = { readonly text: string; readonly line: number };

const nameOf = ({ table, name }: Place, text: string): string | null => {
  const found = /^name\s*=\s*["']([^"']+)["']/.exec(text)?.[1];
  const isOwn = table === 'project' || table === 'tool.poetry';
  return found !== undefined && isOwn ? found : name;
};

const step = (found: Found, place: Place, current: Line): Place => {
  if (place.depth > 0) {
    listed(found, current.text, current.line);
    const delta = bracketDepth(current.text);
    return delta ? { ...place, depth: place.depth + delta } : place;
  }
  const next = inTable(found, place, current);
  return { ...next, name: nameOf(next, current.text) };
};

const uncommented = (line: string): string =>
  line.includes('#') ? line.replace(/(^|\s)#.*$/, '') : line;

export const readPyproject = (text: string): Read<Manifest> => {
  const found: Found = { deps: [], problems: [] };
  const lines = text
    .split('\n')
    .map((raw, index) => ({ text: uncommented(raw).trim(), line: index + 1 }));
  const start: Place = { table: '', depth: 0, name: null };
  const { name } = lines.reduce((place, line) => step(found, place, line), start);
  return { value: { name, deps: found.deps }, problems: found.problems };
};
