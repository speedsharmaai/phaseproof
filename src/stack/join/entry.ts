// The shapes of the map as it is written to .phaseproof/stack.json.
import type { Operation } from '../readers/spec';

export type Evidence = {
  readonly type: string;
  readonly file?: string;
  readonly line?: number | undefined;
  readonly note?: string | undefined;
  // The manifest an included file belongs to.
  readonly root?: string;
};

export type Deployed = {
  readonly name: string | undefined;
  readonly image?: string;
  readonly ports?: readonly (string | undefined)[];
};

export type Contract =
  | { readonly source: 'spec'; readonly file: string }
  | { readonly source: 'sdk'; readonly package: string }
  | { readonly source: 'calls' };

export type EntryFacts = {
  readonly kind: string;
  // How sure the kind is.
  readonly rank: number;
  readonly display?: string;
  readonly service?: Deployed;
  readonly sdk?: string;
  readonly operations?: readonly (Operation & { readonly file: string })[];
  readonly contract?: Contract;
  // The broker a channel goes through.
  readonly via?: string;
};

export type Entry = {
  readonly kind: string;
  readonly name: string;
  readonly folder: string;
  readonly strength: 'strong' | 'weak';
  readonly evidence: readonly Evidence[];
  readonly via?: string;
  readonly service?: Deployed;
  readonly operations?: EntryFacts['operations'];
  readonly contract?: Contract;
};

type Row = { readonly folder: string; readonly file: string; readonly line: number | undefined };

export type Candidate = {
  readonly name: string;
  readonly kind: string;
  readonly key: string;
  readonly folder: string;
  readonly file: string;
  readonly line: number;
  readonly use?: { readonly file: string; readonly line: number };
};

export type Unused = Row & {
  readonly package: string;
  readonly kind: string;
  readonly name: string;
};

export type Built = {
  readonly service: string;
  readonly file: string;
  readonly line: number;
  readonly context: string;
  readonly app: boolean;
};

export type UnmatchedSpec = {
  readonly file: string;
  readonly title: string;
  readonly type: 'openapi' | 'asyncapi';
  readonly operations: readonly string[];
};
