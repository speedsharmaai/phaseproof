// What a file is, told by its name and path.
import type { Ecosystem } from './table';

export const MAX_BYTES = 1024 * 1024;

export const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([
  'node_modules',
  'vendor',
  '.git',
  '.phaseproof',
  'dist',
  'build',
  'out',
  'target',
  '.next',
  '.nuxt',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.gradle',
  '.idea',
  '.terraform',
  '.cache',
]);

export const MANIFEST = {
  npm: 'npm',
  composer: 'composer',
  goMod: 'goMod',
  pom: 'pom',
  gradle: 'gradle',
  gemfile: 'gemfile',
  pyproject: 'pyproject',
  requirements: 'requirements',
} as const;
export type ManifestKind = (typeof MANIFEST)[keyof typeof MANIFEST];

const REQUIREMENTS = /^(?:.+[-_.])?requirements(?:[-_.].*)?\.txt$/i;

const MANIFESTS: readonly (readonly [RegExp, ManifestKind])[] = [
  [/^package\.json$/, MANIFEST.npm],
  [/^composer\.json$/, MANIFEST.composer],
  [/^go\.mod$/, MANIFEST.goMod],
  [/^pom\.xml$/, MANIFEST.pom],
  [/^build\.gradle(?:\.kts)?$/, MANIFEST.gradle],
  [/^Gemfile$/, MANIFEST.gemfile],
  [/^pyproject\.toml$/, MANIFEST.pyproject],
  [REQUIREMENTS, MANIFEST.requirements],
];

export const manifestKind = (name: string): ManifestKind | undefined =>
  MANIFESTS.find(([pattern]) => pattern.test(name))?.[1];

export const ECOSYSTEM_OF: Readonly<Record<ManifestKind, Ecosystem>> = {
  npm: 'npm',
  composer: 'composer',
  goMod: 'go',
  pom: 'maven',
  gradle: 'maven',
  gemfile: 'gem',
  pyproject: 'pip',
  requirements: 'pip',
};

const DEVELOPMENT: ReadonlySet<string> = new Set([
  'dev',
  'test',
  'tests',
  'testing',
  'lint',
  'docs',
  'ci',
  'local',
  'optional',
]);

export const isDevRequirements = (name: string): boolean =>
  /requirements/i.test(name) &&
  REQUIREMENTS.test(name) &&
  name
    .replace(/\.txt$/i, '')
    .toLowerCase()
    .split(/[-_.]/)
    .some((word) => DEVELOPMENT.has(word));

export const isEnvFile = (name: string): boolean => /^(?:\.env(?:\..+)?|.+\.env)$/i.test(name);

export const isJsonSpec = (name: string): boolean =>
  /^(?:openapi|swagger|asyncapi).*\.json$/i.test(name);

export const isUnrecognised = (name: string): boolean =>
  /^(?:Cargo\.toml|mix\.exs|build\.sbt|pubspec\.yaml|Package\.swift|project\.clj|Pipfile|setup\.py|setup\.cfg|.+\.csproj)$/.test(
    name,
  );

export const isConfig = (name: string): boolean =>
  isEnvFile(name) || /\.ya?ml$/i.test(name) || isJsonSpec(name) || manifestKind(name) !== undefined;

const SOURCES: readonly (readonly [RegExp, Ecosystem])[] = [
  [/\.(?:[cm]?[jt]s|[jt]sx)$/, 'npm'],
  [/\.py$/, 'pip'],
  [/\.go$/, 'go'],
  [/\.(?:java|kt|scala)$/, 'maven'],
  [/\.php$/, 'composer'],
  [/\.rb$/, 'gem'],
];

export const sourceEcosystem = (name: string): Ecosystem | undefined =>
  SOURCES.find(([pattern]) => pattern.test(name))?.[1];

export const isTestPath = (path: string): boolean =>
  /(?:^|\/)(?:tests?|__tests__|spec|e2e|__mocks__|testdata)\/|\.(?:test|spec)\.[^./]+$|(?:^|\/)test_[^/]*\.py$|_test\.(?:go|py)$|Tests?\.java$|(?:^|\/)conftest\.py$/.test(
    path,
  );
