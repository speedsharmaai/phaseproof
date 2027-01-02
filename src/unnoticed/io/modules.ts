// `node_modules` in the copy: a copy-on-write clone on macOS, and else a folder of links, so that a
// cache a runner keeps there lands in the copy.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../kernel';

const cloned = (from: string, to: string): Promise<boolean> =>
  new Promise((resolve) => {
    const child = spawn('cp', ['-Rc', from, to], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });

const isFolder = (path: string): boolean => {
  const found = attempt(() => statSync(path));
  return found.ok && found.value.isDirectory();
};

// A junction is the link to a folder that Windows lets anyone make.
const link = (from: string, to: string): void => symlinkSync(from, to, 'junction');

const linkPackages = (from: string, to: string): void => {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    if (name.startsWith('@')) linkPackages(source, join(to, name));
    // Of what starts with a dot only `.bin` is not a cache.
    else if ((name === '.bin' || !name.startsWith('.')) && isFolder(source)) {
      link(source, join(to, name));
    }
  }
};

export const bringModules = async (
  from: string,
  to: string,
  platform: NodeJS.Platform,
): Promise<void> => {
  rmSync(to, { recursive: true, force: true });
  // The folder itself can be a link, and a clone of the link would write into the project.
  const real = realpathSync.native(from);
  if (platform === 'darwin' && (await cloned(real, to))) return;
  rmSync(to, { recursive: true, force: true });
  linkPackages(real, to);
};

// Each `node_modules` from the top of the repository down to where the commands run, as paths
// from the top.
export const modulesOnTheWay = (top: string, below: string): readonly string[] => {
  const parts = below.split('/').filter(Boolean);
  return Array.from({ length: parts.length + 1 }, (_, depth) =>
    [...parts.slice(0, depth), 'node_modules'].join('/'),
  ).filter((path) => existsSync(join(top, path)));
};
