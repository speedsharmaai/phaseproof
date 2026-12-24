// requirements.txt and the files it includes.
import { pipName } from './pip-name';
import { problemAt, type Dependency, type Manifest, type Read } from './read';

export type Include = {
  readonly path: string;
  readonly line: number;
  readonly constraint?: true;
};

export type Requirements = Manifest & { readonly includes: Include[] };

type Line = { readonly include?: Include; readonly dep?: Dependency; readonly problem?: string };

const EGG = /[#&]egg=([A-Za-z0-9][A-Za-z0-9._-]*)/;
const FETCHED = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|git\+|file:|\.{0,2}\/|\.$)/;

const includeOf = (text: string, line: number): Include | null => {
  const file = /^(?:-r|--requirement)[\s=]*(\S+)/.exec(text)?.[1];
  if (file !== undefined) return { path: file, line };
  const constraint = /^(?:-c|--constraint)[\s=]*(\S+)/.exec(text)?.[1];
  return constraint === undefined ? null : { path: constraint, line, constraint: true };
};

// One fetched from a URL or a path has no name unless the line gives one.
const fetched = (raw: string, line: number): Line => {
  const egg = EGG.exec(raw.trim())?.[1];
  if (egg !== undefined) return { dep: { pkg: egg, line } };
  return { problem: problemAt(line, 'a URL or path requirement') };
};

const packageOf = (raw: string, line: number): Line => {
  const written = raw.replace(/\s#.*$/, '').trim();
  const text = written.replace(/^(?:-e|--editable)[\s=]+/, (flag) =>
    written.length > flag.length ? '' : flag,
  );
  if (!text || /^[#-]/.test(text) || /extra\s*==/.test(text)) return {};
  if (FETCHED.test(text)) return fetched(raw, line);
  const pkg = pipName(text);
  return pkg === null ? {} : { dep: { pkg, line } };
};

const readLine = (raw: string, line: number): Line => {
  const include = includeOf(raw.replace(/\s#.*$/, '').trim(), line);
  return { ...packageOf(raw, line), ...(include ? { include } : {}) };
};

export const readRequirements = (text: string): Read<Requirements> => {
  const lines = text.split('\n').map((raw, index) => readLine(raw, index + 1));
  return {
    value: {
      name: null,
      deps: lines.flatMap(({ dep }) => dep ?? []),
      includes: lines.flatMap(({ include }) => include ?? []),
    },
    problems: lines.flatMap(({ problem }) => problem ?? []),
  };
};
