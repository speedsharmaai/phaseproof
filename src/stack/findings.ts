// What each source of the map finds, before anything is put together.
import type { Dependency } from './readers/read';
import type { Include } from './readers/requirements';
import type { EnvName } from './readers/env';
import type { Service } from './readers/compose';
import type { Spec } from './readers/spec';
import type { Workload } from './readers/workloads';
import type { Ecosystem } from './table';

export type Unread =
  | { readonly file: string; readonly reason: string }
  // How many more problems a file has than are listed.
  | { readonly file: string; readonly more: number };

type Placed = { readonly file: string; readonly folder: string };

export type ManifestFile = Placed & {
  readonly name: string | null;
  readonly deps: readonly Dependency[];
  readonly ecosystem: Ecosystem;
};

export type ComposeFile = Placed & { readonly services: readonly Service[] };
export type WorkloadFile = Placed & {
  readonly type: 'kubernetes' | 'helm';
  readonly workloads: readonly Workload[];
};
export type SpecFile = Placed & { readonly spec: Spec };
export type EnvFile = Placed & { readonly keys: readonly EnvName[] };

export type Source = Placed & { readonly rel: string; readonly ecosystem: Ecosystem };

// What one configuration file holds.
export type Holding =
  | { readonly kind: 'manifest'; readonly manifest: ManifestFile }
  | { readonly kind: 'compose'; readonly compose: ComposeFile }
  | { readonly kind: 'workloads'; readonly workloads: WorkloadFile }
  | { readonly kind: 'specs'; readonly specs: readonly SpecFile[] }
  | { readonly kind: 'env'; readonly env: EnvFile };

export type ConfigFinding = {
  readonly unread: readonly Unread[];
  // The files that were read, which make the map stale when they change.
  readonly inputs: readonly string[];
  readonly holding?: Holding;
  // Requirements files still to be followed, for the manifest it holds.
  readonly includes?: readonly Include[];
};
