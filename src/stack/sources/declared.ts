// What the manifests and env files declare, as the things to look for in the code.
import { canon } from '../canon';
import type { EnvFile, ManifestFile } from '../findings';
import type { Dependency } from '../readers/read';
import { packageKey } from '../table';
import { importPattern, pipModule } from './import-lines';

// A dependency that the table knows, whose import line is still to be found.
export type Wanted = {
  readonly dep: Dependency;
  readonly key: string;
  readonly pattern: RegExp | null;
  readonly module: string | null;
};

export type Declaring = { readonly manifest: ManifestFile; readonly wanted: readonly Wanted[] };

export type EnvKey = {
  readonly key: string;
  readonly line: number;
  readonly file: string;
  readonly folder: string;
  readonly name: string;
};

const wantedOf = ({ ecosystem, deps }: ManifestFile): readonly Wanted[] => {
  const named = new Set<string>();
  return deps.flatMap((dep) => {
    const key = packageKey(ecosystem, dep.pkg);
    if (!key || dep.dev || named.has(dep.pkg)) return [];
    named.add(dep.pkg);
    const pattern = importPattern(ecosystem, dep.pkg);
    const module = ecosystem === 'pip' ? pipModule(dep.pkg) : null;
    return [{ dep, key, pattern, module }];
  });
};

export const declaring = (manifests: readonly ManifestFile[]): readonly Declaring[] =>
  manifests.map((manifest) => ({ manifest, wanted: wantedOf(manifest) }));

// Names that say what a value is, not which service it belongs to.
const GENERIC: ReadonlySet<string> = new Set([
  '',
  'host',
  'url',
  'api',
  'database',
  'db',
  'app',
  'public',
  'service',
  'server',
  'backend',
  'frontend',
  'site',
  'web',
  'base',
]);

const ENV_KEY = /(?:^|_)(?:URL|URI|HOST|BROKERS|ENDPOINT|API_KEY|DSN)$/;

const keysOf = ({ file, folder, keys }: EnvFile, own: ReadonlySet<string>): readonly EnvKey[] => {
  const seen = new Set<string>();
  return keys.flatMap(({ key, line }) => {
    if (seen.has(key)) return [];
    seen.add(key);
    const name = canon(key);
    const isService = ENV_KEY.test(key) && !GENERIC.has(name) && !own.has(name);
    return isService ? [{ key, line, file, folder, name }] : [];
  });
};

// The names of the project's own applications.
export const appNames = (manifests: readonly ManifestFile[]): ReadonlySet<string> =>
  new Set(manifests.flatMap(({ name }) => (name ? [canon(name)] : [])));

export const envKeys = (envs: readonly EnvFile[], own: ReadonlySet<string>): readonly EnvKey[] =>
  envs.flatMap((env) => keysOf(env, own));
