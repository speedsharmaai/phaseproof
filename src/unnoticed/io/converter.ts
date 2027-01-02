// The JavaScript a TypeScript file gives, from the project's own TypeScript, else from Node.
import { existsSync, realpathSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { dirname, join } from 'node:path';
import { attempt, field, isRecord, listOf } from '../../kernel';
import type { Convert, Converted } from '../effect';
import { hasJsxIn, scan } from '../scan';

const UNKNOWN: Converted = { state: 'unknown' };
const BROKEN: Converted = { state: 'broken' };
const ES_NEXT = 99;
const COMMON_JS = 1;
const KEEP_JSX = 1;

type Transpile = (source: string, options: object) => unknown;

const isTranspile = (value: unknown): value is Transpile => typeof value === 'function';

const load = (folder: string): Transpile | null => {
  const loaded = attempt((): unknown => nodeModule.createRequire(join(folder, 'x.js'))(folder));
  if (!loaded.ok || !isRecord(loaded.value)) return null;
  const transpile = field(loaded.value, 'transpileModule');
  return isTranspile(transpile) ? transpile : null;
};

// The TypeScript in the nearest `node_modules` from the file up to the top, and no further.
const realOf = (path: string): string => {
  const found = attempt(() => realpathSync.native(path));
  return found.ok ? found.value : path;
};

const installed = (top: string, folder: string): string | null => {
  const here = join(folder, 'node_modules', 'typescript');
  if (existsSync(join(here, 'package.json'))) return here;
  const up = dirname(folder);
  return folder === top || up === folder ? null : installed(top, up);
};

// `export =` and `import x = require()` give no output at all as ES modules. The other files keep
// ES modules, because CommonJS output loses the attributes of an import.
const isCommonJs = (path: string, source: string): boolean => {
  const tokens = scan(source, hasJsxIn(path)) ?? [];
  const has = (first: string, at: number): boolean =>
    tokens.slice(at, at + 4).some(({ text }) => text === '=') && tokens[at]?.text === first;
  return (
    /\.cts$/.test(path) ||
    tokens.some((token, at) => {
      const isExport = token.text === 'export' && tokens[at + 1]?.text === '=';
      return isExport || (has('import', at) && tokens[at + 1]?.kind === 'word');
    })
  );
};

// Decorators give types to the code at run time, so a change of one can change what runs.
const optionsFor = (path: string, source: string): object => ({
  fileName: path,
  reportDiagnostics: true,
  compilerOptions: {
    target: ES_NEXT,
    module: isCommonJs(path, source) ? COMMON_JS : ES_NEXT,
    jsx: KEEP_JSX,
    removeComments: true,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
  },
});

const byTypeScript = (transpile: Transpile, path: string, source: string): Converted => {
  const ran = attempt(() => transpile(source, optionsFor(path, source)));
  if (!ran.ok || !isRecord(ran.value)) return UNKNOWN;
  const code = field(ran.value, 'outputText');
  if (listOf(field(ran.value, 'diagnostics')).length > 0) return BROKEN;
  return typeof code === 'string' ? { state: 'ok', code } : UNKNOWN;
};

export type Strip = (source: string) => unknown;

const isStrip = (value: unknown): value is Strip => typeof value === 'function';

// Node warns that its type stripping is experimental, which is not about the user's code.
export const quietly =
  (strip: Strip): Strip =>
  (source) => {
    const emit = process.emitWarning;
    Reflect.set(process, 'emitWarning', (...warning: readonly unknown[]) => {
      if (!String(warning[0]).includes('stripTypeScriptTypes'))
        Reflect.apply(emit, process, warning);
    });
    try {
      return strip(source);
    } finally {
      Reflect.set(process, 'emitWarning', emit);
    }
  };

// Not there before Node 22.13, and a named import of it would not load at all.
export const nodeStrip = (): Strip | null => {
  const strip: unknown = Reflect.get(nodeModule, 'stripTypeScriptTypes');
  return isStrip(strip) ? quietly(strip) : null;
};

const refused = (error: unknown): Converted => {
  const code = isRecord(error) ? field(error, 'code') : null;
  return code === 'ERR_INVALID_TYPESCRIPT_SYNTAX' ? BROKEN : UNKNOWN;
};

// Node keeps a decorator and drops the types it would have been given.
const mayBeDecorated = (source: string): boolean =>
  scan(source, false)?.some(({ kind, text }) => kind === 'punct' && text === '@') ?? true;

export const byNode = (strip: Strip | null, path: string, source: string): Converted => {
  if (!strip || /\.tsx$/.test(path)) return UNKNOWN;
  const ran = attempt(() => strip(source));
  if (!ran.ok) return refused(ran.error);
  if (typeof ran.value !== 'string' || mayBeDecorated(source)) return UNKNOWN;
  return { state: 'ok', code: ran.value };
};

// `top` is the top of the repository, and every path is from `root`.
export const converterFor = (top: string, root: string): Convert => {
  const loaded = new Map<string, Transpile | null>();
  // The first text asked for a path is the one it has now, which every part is compared with.
  const known = new Map<string, readonly [source: string, converted: Converted]>();
  const strip = nodeStrip();
  const transpileFor = (path: string): Transpile | null => {
    // git and Node can write one folder two ways, and the search must not go on above the top.
    const folder = installed(realOf(top), realOf(join(root, dirname(path))));
    if (folder === null) return null;
    if (!loaded.has(folder)) loaded.set(folder, load(folder));
    return loaded.get(folder) ?? null;
  };
  return (path, source) => {
    const [text, found] = known.get(path) ?? [];
    if (found && text === source) return found;
    const transpile = transpileFor(path);
    const converted = transpile
      ? byTypeScript(transpile, path, source)
      : byNode(strip, path, source);
    if (!found) known.set(path, [source, converted]);
    return converted;
  };
};
