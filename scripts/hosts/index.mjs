import * as claude from './claude.mjs';
import * as codex from './codex.mjs';

export const HOSTS = { claude, codex };

export const hostArg = (argv) => {
  const at = argv.indexOf('--host');
  return at === -1 ? 'claude' : argv[at + 1];
};
