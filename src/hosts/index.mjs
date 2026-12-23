import * as antigravity from './antigravity.mjs';
import * as claude from './claude.mjs';
import * as codex from './codex.mjs';
import * as copilot from './copilot.mjs';
import * as gemini from './gemini.mjs';

export const HOSTS = { claude, codex, copilot, gemini, antigravity };

export const hostArg = (argv) => {
  const at = argv.indexOf('--host');
  return at === -1 ? 'claude' : argv[at + 1];
};
