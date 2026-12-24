import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { attempt, readOrDefault } from '../results';

export const realOf = (file: string): string | null =>
  readOrDefault(() => realpathSync(file), null);

const extensions = (env: NodeJS.ProcessEnv): readonly string[] => {
  if (process.platform !== 'win32') return [''];
  return ['', ...(env['PATHEXT'] || '.EXE;.CMD;.BAT').split(';').filter(Boolean)];
};

const isRunnable = (file: string): boolean =>
  attempt(() => {
    if (!statSync(file).isFile()) throw new Error('not a file');
    accessSync(file, constants.X_OK);
  }).ok;

// The file that would run for this name: from PATH for a bare name, else from `root`.
export const resolveProgram = (
  root: string,
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null => {
  const isBare = !/[\\/]/.test(name);
  const folders = isBare ? (env['PATH'] || '').split(delimiter).filter(Boolean) : [root];
  for (const folder of folders) {
    for (const extension of extensions(env)) {
      const file = isAbsolute(name)
        ? `${name}${extension}`
        : join(resolve(root, folder), `${name}${extension}`);
      if (isRunnable(file)) return file;
    }
  }
  return null;
};
