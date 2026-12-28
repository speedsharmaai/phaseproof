// The hook entries each other tool reads, in its own shape.
import { join } from 'node:path';
import { HOST_PLACES, type HOST_NAMES } from '../phase';

export type HostName = (typeof HOST_NAMES)[number];
export type Groups = Readonly<Record<string, unknown>>;
export type HostSpec = {
  readonly path: string;
  readonly at: readonly string[];
  readonly event: string;
  readonly base?: Readonly<Record<string, unknown>>;
};

type Entry = (command: string, matcher?: string) => object;

const matching = (matcher: string | undefined): object =>
  matcher === undefined ? {} : { matcher };

const plain: Entry = (command, matcher) => ({
  ...matching(matcher),
  hooks: [{ type: 'command', command, timeout: 30 }],
});

const gemini: Entry = (command, matcher) => ({
  ...matching(matcher),
  hooks: [{ name: 'phaseproof', type: 'command', command, timeout: 30000 }],
});

const copilot: Entry = (command, matcher) => ({
  type: 'command',
  ...matching(matcher),
  bash: command,
  powershell: command,
  timeoutSec: 30,
});

const ENTRIES: Readonly<Record<HostName, Entry>> = {
  codex: plain,
  copilot,
  gemini,
  antigravity: plain,
};

const SHELL_AND_FILES: Readonly<Partial<Record<HostName, string>>> = {
  copilot: 'create|edit|str_replace_editor|apply_patch|bash|powershell',
  gemini: '^(write_file|replace|run_shell_command)$',
  antigravity: '^(write_file|edit_file|run_command)$',
};

const hookCommand = (pluginRoot: string, file: string, host: HostName): string =>
  `node ${JSON.stringify(join(pluginRoot, 'scripts', file))} --host ${host}`;

export const installGroups = (host: HostName, pluginRoot: string): Groups => ({
  [HOST_PLACES[host].event]: ENTRIES[host](
    hookCommand(pluginRoot, 'hook.mjs', host),
    SHELL_AND_FILES[host],
  ),
});

export const codexGroups = (pluginRoot: string): Groups => ({
  PreToolUse: {
    matcher: 'apply_patch|Bash',
    hooks: [
      {
        type: 'command',
        command: hookCommand(pluginRoot, 'hook.mjs', 'codex'),
        timeout: 30,
        statusMessage: 'phaseproof is checking this call',
      },
    ],
  },
  PostToolUse: {
    matcher: 'apply_patch|Bash',
    hooks: [
      { type: 'command', command: hookCommand(pluginRoot, 'post.mjs', 'codex'), timeout: 60 },
    ],
  },
});
