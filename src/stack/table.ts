// What the table of known packages says: each service's kind, its names and its packages.
import TABLE from './packages.json' with { type: 'json' };

export const KIND = {
  database: 'database',
  cache: 'cache',
  queue: 'queue',
  realtime: 'realtime',
  outsideApi: 'outside API',
  ownService: 'own service',
} as const;

// The order entries are listed in.
export const KIND_ORDER: readonly string[] = Object.values(KIND);

// A service of this kind is reached over HTTP, and its packages never make an entry.
export const HTTP = 'http';

// How manifests are told apart.
export const ECOSYSTEMS = ['npm', 'pip', 'go', 'maven', 'composer', 'gem'] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];

type Service = { readonly kind: string; readonly names: readonly string[]; readonly sdk?: boolean };
type Listed = Service & Readonly<Partial<Record<Ecosystem, readonly string[]>>>;

const SERVICES: ReadonlyMap<string, Listed> = new Map<string, Listed>(
  Object.entries(TABLE.services),
);

export const serviceNamed = (name: string): Service | undefined => SERVICES.get(name);

export const kindOf = (name: string): string | undefined => SERVICES.get(name)?.kind;

// The service each name of an image or an env key stands for.
export const ALIASES: ReadonlyMap<string, string> = new Map(
  [...SERVICES]
    .filter(([, service]) => service.kind !== HTTP)
    .flatMap(([key, service]) => [key, ...service.names].map((name) => [name, key] as const)),
);

const packagesOf = (ecosystem: Ecosystem): ReadonlyMap<string, string> =>
  new Map(
    [...SERVICES].flatMap(([key, service]) =>
      (service[ecosystem] ?? []).map((pkg) => [pkg, key] as const),
    ),
  );

const PACKAGES: ReadonlyMap<Ecosystem, ReadonlyMap<string, string>> = new Map(
  ECOSYSTEMS.map((ecosystem) => [ecosystem, packagesOf(ecosystem)]),
);

// A package as the table writes it: pip ignores case and `_`, Go puts a version in the path.
const asListed = (ecosystem: Ecosystem, pkg: string): string => {
  if (ecosystem === 'pip') return pkg.toLowerCase().replace(/_/g, '-');
  return ecosystem === 'go' ? pkg.replace(/\/v\d+$/, '') : pkg;
};

export const packageKey = (ecosystem: Ecosystem, pkg: string): string | undefined =>
  PACKAGES.get(ecosystem)?.get(asListed(ecosystem, pkg));

// The name a package is imported by, where it differs from the package's own name.
export const importedAs = (
  ecosystem: 'pip' | 'maven' | 'composer',
  pkg: string,
): string | undefined => {
  const names: Readonly<Record<string, string>> = TABLE.imports[ecosystem];
  return names[pkg];
};
