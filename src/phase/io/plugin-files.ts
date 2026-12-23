import { existsSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_MARK = '.claude-plugin';

const foldersUp = (dir: string): readonly string[] => {
  const parent = dirname(dir);
  return parent === dir ? [dir] : [dir, ...foldersUp(parent)];
};

// It never throws, because the hook loads it. Without the mark it takes the folder above the
// file's own, which is right for scripts/ and bin/.
// The result ends with a separator: `install` records the plugin's folder in that form.
export const findPluginRoot = (file: string): string => {
  const up = foldersUp(dirname(file));
  const marked = up.find((dir) => existsSync(join(dir, PLUGIN_MARK)));
  return join(marked ?? up[1] ?? dirname(file), sep);
};

export const PLUGIN_ROOT: string = findPluginRoot(fileURLToPath(import.meta.url));

export const pluginFile = (...parts: readonly string[]): string => join(PLUGIN_ROOT, ...parts);
