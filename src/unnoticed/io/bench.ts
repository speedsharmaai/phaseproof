// The copy, its runs and its parse checks, as the order of runs asks for them.
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bench, Versions } from '../bench';
import type { Convert } from '../effect';
import type { SourceFile } from '../split';
import type { Copy } from './copy';
import { runCommand } from './runner';

// Node reads these itself. The project's TypeScript, or Node's type stripping, reads the rest.
const BY_NODE = /\.[cm]?js$/;

export type Setting = {
  readonly copy: Copy;
  // The folder of the commands, and where paths of files start, from the top of the repository.
  readonly below: string;
  readonly env: NodeJS.ProcessEnv;
  readonly files: readonly SourceFile[];
  readonly convert: Convert;
  readonly signal: AbortSignal;
  readonly say: (what: string) => void;
};

const passesNodeCheck = (file: string, env: NodeJS.ProcessEnv): Promise<boolean> =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { env, stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });

// Of a `.js` file that may be either kind, `node --check` can pass an ES module that is broken. So
// the text is checked as each kind it can be, and parses if one of them reads it.
const parsesByNode = async (
  path: string,
  text: string,
  { copy, env }: Pick<Setting, 'copy' | 'env'>,
): Promise<boolean> => {
  const kinds = path.endsWith('.js') ? ['.mjs', '.cjs'] : [path.slice(path.lastIndexOf('.'))];
  for (const kind of kinds) {
    const file = join(copy.temp, `check${kind}`);
    writeFileSync(file, text);
    const isParsed = await passesNodeCheck(file, env);
    rmSync(file);
    if (isParsed) return true;
  }
  return false;
};

export const benchIn = (setting: Setting): Bench => {
  const { copy, below, env, files, convert, signal, say } = setting;
  const current = new Map(files.map((file) => [file.path, file.current]));
  const write = (versions: Versions): void => {
    for (const [path, text] of versions) copy.write(join(below, path), text);
  };
  const restore = (versions: Versions): void =>
    write(new Map([...versions.keys()].map((path) => [path, current.get(path) ?? ''])));
  const parsesNow = new Map<string, Promise<boolean>>();
  const byNode = async (path: string, text: string): Promise<boolean> => {
    const isParsed = parsesNow.get(path) ?? parsesByNode(path, current.get(path) ?? '', setting);
    parsesNow.set(path, isParsed);
    return (await isParsed) && !(await parsesByNode(path, text, setting));
  };
  return {
    run: async (command, versions, limitMs) => {
      write(versions);
      const cwd = join(copy.folder, below);
      const run = await runCommand({ command, cwd, env, limitMs, signal });
      restore(versions);
      return run;
    },
    breaksSyntax: async (path, text) => {
      if (BY_NODE.test(path)) return byNode(path, text);
      const now = convert(path, current.get(path) ?? '');
      return now.state !== 'broken' && convert(path, text).state === 'broken';
    },
    now: () => Date.now(),
    say,
  };
};
