// package.json and composer.json, with the line each dependency is written on.
import { attempt, isRecord, parseJson } from '../../kernel';
import { Unreadable } from '../yaml';
import type { Manifest, Read } from './read';

type Section = { readonly line: number; readonly keys: Map<string, number> };
type Token = { readonly text: string; readonly line: number };

// Strings, punctuation, and runs of anything else. Strings in valid JSON hold no line break.
const TOKEN = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"|[{}[\]:]|[^\s"{}[\]:]+/g;

const tokensOf = (text: string): readonly Token[] =>
  text
    .split('\n')
    .flatMap((line, index) =>
      (line.match(TOKEN) ?? []).map((token) => ({ text: token, line: index + 1 })),
    );

const unescaped = (quoted: string | undefined): string =>
  (quoted ?? '').slice(1, -1).replace(/\\([\s\S])/g, '$1');

// `path` holds the key each open object stands under; an array, and what is in it, has none.
type Path = readonly (string | null)[];

// A key of the top object opens a section, and a key of a section is one of its names.
const noteKey = (sections: Map<string, Section>, path: Path, key: Token): void => {
  const name = unescaped(key.text);
  const [, above] = path;
  if (path.length === 1 && !sections.has(name)) {
    sections.set(name, { line: key.line, keys: new Map() });
  } else if (path.length === 2 && typeof above === 'string') {
    const keys = sections.get(above)?.keys;
    if (keys && !keys.has(name)) keys.set(name, key.line);
  }
};

const standsUnder = (tokens: readonly Token[], brace: number): string | null =>
  tokens[brace - 1]?.text === ':' ? unescaped(tokens[brace - 2]?.text) : null;

const followBrackets = (path: (string | null)[], tokens: readonly Token[], at: number): void => {
  const text = tokens[at]?.text;
  if (text === '{') path.push(standsUnder(tokens, at));
  else if (text === '[') path.push(null);
  else if (text === '}' || text === ']') path.pop();
};

// Where each top key and each key below it is written. The text is known to be valid JSON.
export const sectionsOf = (text: string): ReadonlyMap<string, Section> => {
  const tokens = tokensOf(text);
  const sections = new Map<string, Section>();
  const path: (string | null)[] = [];
  for (const [index, token] of tokens.entries()) {
    const isKey = token.text.startsWith('"') && tokens[index + 1]?.text === ':';
    if (isKey) noteKey(sections, path, token);
    else followBrackets(path, tokens, index);
  }
  return sections;
};

const objectOf = (text: string): Readonly<Record<string, unknown>> => {
  const parsed = attempt(() => parseJson(text));
  if (!parsed.ok) throw new Unreadable('not valid JSON');
  if (!isRecord(parsed.value)) throw new Unreadable('not a JSON object');
  return parsed.value;
};

const jsonManifest = (text: string, section: string): Read<Manifest> => {
  const json = objectOf(text);
  const found = sectionsOf(text).get(section);
  const block = json[section] === undefined ? {} : json[section];
  if (!isRecord(block)) throw new Unreadable(`${section} is not an object of names and versions`);
  const deps = Object.keys(block).map((pkg) => ({
    pkg,
    line: found?.keys.get(pkg) ?? found?.line ?? 1,
  }));
  const name = typeof json['name'] === 'string' ? json['name'] : null;
  return { value: { name, deps }, problems: [] };
};

export const readNpm = (text: string): Read<Manifest> => jsonManifest(text, 'dependencies');

export const readComposer = (text: string): Read<Manifest> => {
  const { value, problems } = jsonManifest(text, 'require');
  const deps = value.deps.filter(({ pkg }) => pkg !== 'php' && !pkg.startsWith('ext-'));
  return { value: { ...value, deps }, problems };
};
