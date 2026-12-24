// build.gradle: what `dependencies` blocks of the runtime declare.
import { mirrored, wordBefore } from './backwards';
import { gradlePieces, type GradlePiece } from './gradle-pieces';
import { problemAt, type Dependency, type Manifest, type Read } from './read';

const RUNTIME = /^["']?(?:implementation|api|runtimeOnly|compile|runtime)["']?\b/;
const COORDINATES = /["']([\w.-]+:[\w.-]+)(?::[^"']*)?["']/;
const MAX_STATEMENT = 300;

type Script = {
  readonly text: string;
  readonly mirror: string;
  // The names of the blocks that are open.
  readonly blocks: string[];
  readonly deps: Dependency[];
  readonly problems: string[];
};

type Place = { readonly line: number; readonly isStart: boolean };

// Looks at no more than two names: a file can open any number of blocks.
const isRuntime = (blocks: readonly string[]): boolean => {
  const [outer, inner] = blocks;
  if (blocks.length === 1) return outer === 'dependencies';
  const isForAll = outer === 'allprojects' || outer === 'subprojects';
  return blocks.length === 2 && isForAll && inner === 'dependencies';
};

// The code of the line that starts here, without a comment at its end.
const CODE = /^(?:[^\n/]|\/(?![/*]))*/;

const codeAt = (text: string, at: number): string =>
  CODE.exec(text.slice(at, at + MAX_STATEMENT))?.[0] ?? '';

const statement = (script: Script, at: number, line: number): void => {
  if (!isRuntime(script.blocks)) return;
  const code = codeAt(script.text, at);
  if (!RUNTIME.test(code)) return;
  const pkg = COORDINATES.exec(code.replace(RUNTIME, ''))?.[1];
  if (pkg !== undefined) script.deps.push({ pkg, line });
  else if (/\blibs\./.test(code)) {
    script.problems.push(problemAt(line, 'version catalog not read'));
  }
};

// Keeps the blocks up to date, and answers whether a statement begins after this piece.
const mark = ({ blocks, mirror }: Script, { text, at }: GradlePiece): boolean => {
  if (text === '{') blocks.push(wordBefore(mirror, at));
  if (text === '}') blocks.pop();
  return text === '{' || text === '}' || text === ';';
};

const step = (script: Script, place: Place, piece: GradlePiece): Place => {
  const { text, at } = piece;
  if (text === '\n') return { line: place.line + 1, isStart: true };
  if (text.startsWith('/*')) {
    return { ...place, line: place.line + text.split('\n').length - 1 };
  }
  if (text.startsWith('//')) return place;
  if (place.isStart) statement(script, at, place.line);
  const isStart = mark(script, piece);
  return isStart === place.isStart ? place : { line: place.line, isStart };
};

export const readGradle = (text: string): Read<Manifest> => {
  const script: Script = { text, mirror: mirrored(text), blocks: [], deps: [], problems: [] };
  const start: Place = { line: 1, isStart: true };
  gradlePieces(text).reduce((place, piece) => step(script, place, piece), start);
  return { value: { name: null, deps: script.deps }, problems: script.problems };
};
