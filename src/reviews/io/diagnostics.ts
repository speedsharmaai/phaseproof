// What `doctor` says about the providers the roles name.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isRecord } from '../../kernel';
import { realOf } from '../../kernel/io';
import { isLocalHost, type Provider } from '../../phase';
import { allowState, loadProviders, loadRoles, readAllowed } from '../../phase/io';
import { recordedPath } from '../recorded';

export type Diagnosis = { readonly level: 'ok' | 'warn'; readonly text: string };

const ok = (text: string): Diagnosis => ({ level: 'ok', text });
const warn = (text: string): Diagnosis => ({ level: 'warn', text });

// A connection attempt of its own process, so that the answer can be waited for.
const PROBE =
  'const s=require("net").connect(+process.argv[2],process.argv[1]);s.on("connect",()=>process.exit(0));s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),1500)';

type HttpProvider = Extract<Provider, { readonly kind: 'http' }>;

const probe = (name: string, provider: HttpProvider): Diagnosis => {
  const { hostname, port } = new URL(provider.baseUrl);
  const host = hostname.replace(/^\[|\]$/g, '');
  const tried = spawnSync(process.execPath, ['-e', PROBE, host, port || '80'], { timeout: 4000 });
  return tried.status === 0
    ? ok(`${name} is allowed and answering on ${hostname}:${port}`)
    : warn(`${name} is allowed but nothing answers on ${hostname}:${port}. Start the local server`);
};

const updatedSince = (path: string, record: unknown): string => {
  const resolved = isRecord(record) ? record['resolved'] : undefined;
  if (!resolved) return '';
  const now = realOf(path);
  if (now === resolved) return '';
  return `. The program behind ${path} changed since it was allowed (it was ${resolved}, it is now ${now}), usually an update of the tool; it is run from the same path as before`;
};

const program = (root: string, name: string): Diagnosis => {
  const record = readAllowed(root).providers[name];
  const recorded = recordedPath(record);
  return recorded.kind === 'path' && existsSync(recorded.path)
    ? ok(`${name} is allowed, program found${updatedSince(recorded.path, record)}`)
    : warn(
        `${name}: the program recorded by allow is gone. The owner runs /phaseproof:allow ${name}`,
      );
};

type Named = { readonly name: string; readonly provider: Provider };

const diagnose = (root: string, { name, provider }: Named, env: NodeJS.ProcessEnv): Diagnosis => {
  const state = allowState(root, provider, name);
  if (state !== 'allowed') {
    return warn(
      `${name} is set as a reviewer but is ${state}. The owner runs /phaseproof:allow ${name}; until then it is never called`,
    );
  }
  if (provider.kind === 'command') return program(root, name);
  if (provider.keyEnv && !env[provider.keyEnv]) {
    return warn(`${name}: the environment variable ${provider.keyEnv} is not set`);
  }
  return isLocalHost(provider) ? probe(name, provider) : ok(`${name} is allowed, key variable set`);
};

export const providerDiagnostics = (
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Diagnosis[] => {
  const { providers } = loadProviders(root);
  const { outside, table } = loadRoles(root);
  const names = new Set([
    ...outside.map((reviewer) => reviewer.provider),
    ...table.flatMap((row) => row.first?.provider ?? []),
  ]);
  return [...names].flatMap((name) => {
    const provider = providers[name];
    return provider ? [diagnose(root, { name, provider }, env)] : [];
  });
};
