// The owner saying a project may be sent to a provider, and taking that back.
import { existsSync, renameSync } from 'node:fs';
import { realOf, resolveProgram } from '../../../kernel/io';
import { padPhase } from '../../names';
import { sees, settingsHash, where, isLocalHost } from '../../providers/describe';
import type { Provider } from '../../providers/settings';
import { currentPhase } from '../records';
import { readAllowed, writeAllowed } from './allowed';
import { resetCounts } from './counts';
import { ledgerFile } from './files';
import { appendLedger, readLedger } from './ledger';
import { loadProviders } from './load';
import { assertWritable } from './writable';

const chosen = (root: string, name: string): Provider => {
  const { providers, problems } = loadProviders(root);
  const [own] = problems.filter(
    ({ key }) => key === `providers.${name}` || key.startsWith(`providers.${name}.`),
  );
  if (own) throw new Error(`${own.key} ${own.message} (.phaseproof/config.json)`);
  const provider = Object.hasOwn(providers, name) ? providers[name] : undefined;
  if (provider) return provider;
  const known = Object.keys(providers).join(', ');
  throw new Error(`${name} is not a provider. Known: ${known}`);
};

type Program = { readonly path: string; readonly resolved: string | null };

const programOf = (
  root: string,
  name: string,
  asked: { readonly provider: Provider; readonly env: NodeJS.ProcessEnv },
): Program | null => {
  const { provider, env } = asked;
  if (provider.kind !== 'command') return null;
  const program = provider.command[0] ?? '';
  const path = resolveProgram(root, program, env);
  if (!path) throw new Error(`${program} was not found on PATH, so ${name} cannot be allowed`);
  if (/\.(cmd|bat)$/i.test(path)) {
    throw new Error(
      `${path} is a .cmd or .bat file, which phaseproof does not run. Point the provider's ` +
        'command at the .exe, or at node and the script',
    );
  }
  return { path, resolved: realOf(path) };
};

// A damaged record of reviews is set aside and a new one started.
const repairLedger = (root: string): void => {
  if (readLedger(root).ok) return;
  if (existsSync(ledgerFile(root))) {
    renameSync(ledgerFile(root), `${ledgerFile(root)}.damaged-${Date.now()}`);
  }
  writeAllowed(root, { ...readAllowed(root), ledger: { count: 0, head: '' } });
};

const keyLine = (provider: Provider): string => {
  if (provider.kind !== 'http') return 'Key: none; the tool uses its own sign-in.';
  return provider.keyEnv
    ? `Key: read from the environment variable ${provider.keyEnv}, never written to a file.`
    : 'Key: none needed.';
};

const warnings = (provider: Provider): readonly string[] => {
  const isPlain =
    provider.kind === 'http' &&
    new URL(provider.baseUrl).protocol === 'http:' &&
    !isLocalHost(provider);
  return isPlain
    ? ['Warning: this address is not encrypted, so the phase travels in clear text.']
    : [];
};

type Granted = {
  readonly provider: Provider;
  readonly hash: string;
  readonly program: Program | null;
  readonly phase: string;
};

const report = (name: string, { provider, program, phase }: Granted): string[] => {
  const runs =
    program && provider.kind === 'command'
      ? `${program.path} ${provider.command.slice(1).join(' ')}`
      : where(provider);
  return [
    ...warnings(provider),
    `${name} allowed (${provider.kind}): ${runs}`,
    keyLine(provider),
    sees(provider),
    `Its round count for phase ${phase} starts again. Undo with: phaseproof allow --remove ${name}`,
  ];
};

const record = (root: string, name: string, granted: Granted): void => {
  const { provider, hash, program, phase } = granted;
  const allowed = readAllowed(root);
  const entry = {
    settings: provider,
    hash,
    ...program,
    allowedAt: new Date().toISOString(),
  };
  writeAllowed(root, { ...allowed, providers: { ...allowed.providers, [name]: entry } });
  appendLedger(root, { type: 'reset', provider: name, phase });
  resetCounts(root, { phase, provider: name });
};

export const allowProvider = (
  root: string,
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] => {
  assertWritable(root);
  const provider = chosen(root, name);
  const program = programOf(root, name, { provider, env });
  // Hashed before anything is written, so settings that cannot be signed change no file.
  const hash = settingsHash(provider);
  const granted = { provider, hash, program, phase: padPhase(currentPhase(root)) };
  repairLedger(root);
  record(root, name, granted);
  return report(name, granted);
};

export const removeProvider = (root: string, name: string): string => {
  const allowed = readAllowed(root);
  if (!Object.hasOwn(allowed.providers, name)) throw new Error(`${name} is not allowed`);
  const rest = Object.entries(allowed.providers).filter(([other]) => other !== name);
  writeAllowed(root, { ...allowed, providers: Object.fromEntries(rest) });
  return `${name} is no longer allowed`;
};
