// What compose, Kubernetes and Helm files run.
import { posix } from 'node:path';
import { canon, serviceOfImage } from '../canon';
import type { ComposeFile, ManifestFile, WorkloadFile } from '../findings';
import { HTTP, KIND, serviceNamed } from '../table';
import { attach, RANK } from './attach';
import type { Built, Deployed } from './entry';
import type { Registry } from './registry';

// What the other sources say about the project's own applications.
export type Apps = {
  readonly names: ReadonlySet<string>;
  readonly folders: ReadonlySet<string>;
  readonly ownerFolder: (folder: string) => string;
  // The names that env keys give to services.
  readonly envStems: ReadonlySet<string>;
};

// The deepest folder with a manifest that holds a folder.
export const ownerFolders = (manifests: readonly ManifestFile[]) => {
  const known = new Map<string, string>();
  const search = (folder: string): string =>
    manifests
      .map((manifest) => manifest.folder)
      .filter((own) => own === '.' || folder === own || folder.startsWith(`${own}/`))
      .reduce((best, own) => (best === '.' || own.length > best.length ? own : best), '.');
  return (folder: string): string => {
    const found = known.get(folder) ?? search(folder);
    known.set(folder, found);
    return found;
  };
};

type Running = {
  readonly name: string | undefined;
  readonly line: number;
  readonly image: string | undefined;
  readonly imageLine?: number | undefined;
  readonly ports?: readonly (string | undefined)[];
};

type Deployment = {
  readonly type: 'compose' | 'kubernetes' | 'helm';
  readonly file: string;
  readonly folder: string;
  // Set for a service that is one of the project's own.
  readonly isOwn: boolean;
};

// `${IMAGE:-redis:7}` stands for its default.
const imageOf = (written: string | undefined): string | undefined =>
  String(written ?? '').replace(/^\$\{[A-Za-z_]\w*:?-(.+)\}$/, '$1') || undefined;

const deployedAs = ({ name, ports }: Running, image: string | undefined): Deployed => ({
  name,
  ...(image ? { image } : {}),
  ...(ports?.length ? { ports } : {}),
});

type Target = { readonly registry: Registry; readonly apps: Apps };

const deploy = (
  { registry, apps }: Target,
  { type, file, folder, isOwn }: Deployment,
  running: Running,
): void => {
  const image = imageOf(running.image);
  const infrastructure = serviceOfImage(image);
  const evidence = { type, file, line: running.imageLine ?? running.line, note: image };
  const service = deployedAs(running, image);
  const owner = apps.ownerFolder(folder);
  if (infrastructure && serviceNamed(infrastructure)?.kind !== HTTP) {
    attach(registry, { name: infrastructure, folder: owner, evidence: [evidence], service });
  } else if (isOwn) {
    attach(registry, {
      name: canon(running.name),
      folder: owner,
      evidence: [{ ...evidence, line: running.line }],
      kind: KIND.ownService,
      rank: RANK.own,
      display: running.name,
      service,
    });
  }
};

// Answers the services that are built from the project's own folders.
export const joinCompose = (
  registry: Registry,
  apps: Apps,
  composes: readonly ComposeFile[],
): Built[] =>
  composes.flatMap(({ file, folder, services }) =>
    services.flatMap((service): Built[] => {
      const { build, name, line } = service;
      const at = { type: 'compose', file, folder } as const;
      if (!build) {
        deploy({ registry, apps }, { ...at, isOwn: false }, service);
        return [];
      }
      const inside = folder === '.' ? '' : folder;
      const context = posix.normalize(posix.join(inside, build.context)) || '.';
      const app = apps.folders.has(context) || apps.names.has(canon(name));
      deploy({ registry, apps }, { ...at, isOwn: !app }, { ...service, image: undefined });
      return [{ service: name, file, line, context, app }];
    }),
  );

export const joinWorkloads = (
  registry: Registry,
  apps: Apps,
  files: readonly WorkloadFile[],
): void => {
  for (const { type, file, folder, workloads } of files) {
    for (const workload of workloads) {
      const name = canon(workload.name);
      const isOwn = !apps.names.has(name) && apps.envStems.has(name);
      deploy({ registry, apps }, { type, file, folder, isOwn }, workload);
    }
  }
};
