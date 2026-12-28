// What install would write, and every reason to write nothing at all.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from '../../kernel';
import { readJson, readText } from '../../kernel/io';
import { HOST_PLACES } from '../../phase';
import { PLUGIN_ROOT } from '../../phase/io';
import { codexSkill, type CodexSkill } from '../codex-skill';
import type { HostName } from '../host-config';
import { hooksAt } from '../merge';
import { problemWith } from './paths';

const NO_SKILL = new Set([
  'approve',
  'allow',
  'install',
  'uninstall',
  'stack',
  'simulate',
  'proof',
]);

export type Planned = { readonly path: string; readonly what: string } & (
  | { readonly kind: 'hooks' }
  | { readonly kind: 'skill'; readonly text: string }
  | { readonly kind: 'section' }
);

export const codexSkills = (pluginRoot: string = PLUGIN_ROOT): CodexSkill[] => {
  const dir = join(pluginRoot, 'skills');
  return readdirSync(dir)
    .filter((name) => !NO_SKILL.has(name))
    .sort()
    .flatMap(
      (name) =>
        codexSkill(readText(join(dir, name, 'SKILL.md')) ?? '', join(pluginRoot, 'templates')) ??
        [],
    );
};

const checkPaths = (root: string, files: readonly Planned[]): void => {
  for (const file of files) {
    const why = problemWith(root, file.path);
    if (why) {
      throw new Error(
        `${file.path} ${why}, so nothing was written. Fix that path, then run install again`,
      );
    }
  }
};

const checkOwnSkills = (root: string, files: readonly Planned[]): void => {
  for (const file of files) {
    if (file.kind !== 'skill') continue;
    const now = readText(join(root, file.path));
    if (now !== null && now !== file.text) {
      throw new Error(
        `${file.path} already exists and is not phaseproof's, so nothing was written. ` +
          'Move it, then run install again',
      );
    }
  }
};

const planCodex = (root: string): Planned[] => {
  const files: Planned[] = [
    {
      path: '.codex/hooks.json',
      kind: 'hooks',
      what: "phaseproof's PreToolUse and PostToolUse entries (existing hooks stay)",
    },
    ...codexSkills().map((skill): Planned => {
      const path = `.agents/skills/${skill.name}/SKILL.md`;
      return { path, kind: 'skill', what: 'a Codex skill', text: skill.text };
    }),
    { path: 'AGENTS.md', kind: 'section', what: 'a short section between phaseproof markers' },
  ];
  checkPaths(root, files);
  checkOwnSkills(root, files);
  return files;
};

const planConfig = (root: string, host: HostName): Planned[] => {
  const files: Planned[] = [
    {
      path: HOST_PLACES[host].path,
      kind: 'hooks',
      what: "phaseproof's hook entry (existing entries stay)",
    },
  ];
  checkPaths(root, files);
  return files;
};

export const planFor = (root: string, host: HostName): Planned[] =>
  host === 'codex' ? planCodex(root) : planConfig(root, host);

const hostsNamed = (group: unknown): string[] => {
  const text = `${JSON.stringify(group)}`.replaceAll('\\"', '"');
  return [...text.matchAll(/hook\.mjs\S*\s+--host ([\w-]+)/g)].map((match) => `${match[1]}`);
};

// A phaseproof entry already in the config, found by the fixed `--host <name>` argument in its
// command, and not in the record: a second one would run twice and uninstall would put back a file
// that still holds the first.
export const refuseStaleEntry = (root: string, host: HostName): void => {
  const spec = HOST_PLACES[host];
  const events = hooksAt(readJson(join(root, spec.path), null), spec.at);
  const isStale = (list: unknown): boolean =>
    Array.isArray(list) && list.some((group: unknown) => hostsNamed(group).includes(host));
  if (isRecord(events) && Object.values(events).some(isStale)) {
    throw new Error(
      `${spec.path} already holds a phaseproof entry for ${host} (a command with --host ${host}) ` +
        'that the record does not list, so nothing was written. Remove that entry by hand, or run ' +
        `phaseproof uninstall ${host} if the record is there, then run install again`,
    );
  }
};
