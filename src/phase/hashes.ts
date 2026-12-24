// The hashes an approval signs. A change here closes code on every approved project.
import { sha256, toLf } from '../kernel';

// Ticking a task off is not a change of scope.
const unticked = (text: string): string =>
  toLf(text).replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[xX]\]/gm, '$1[ ]');

export type Signed = {
  readonly docs: readonly { readonly name: string; readonly text: string }[];
  readonly locked: readonly { readonly path: string; readonly digest: string }[];
  // Present when the phase asks for proof: every entry under sim/, in the order it was walked.
  readonly sim: Readonly<Record<string, string>> | null;
};

export type ScopeHashes = { readonly folded: string; readonly raw: string };

const hashOf = (signed: Signed, normalize: (name: string, text: string) => string): string => {
  const parts = [
    ...signed.docs.map(({ name, text }) => `${name}\n${normalize(name, text)}`),
    ...signed.locked.map(({ path, digest }) => `locked ${path}\n${digest}`),
    ...(signed.sim ? [`sim\n${JSON.stringify(Object.entries(signed.sim))}`] : []),
  ];
  return sha256(parts.join('\n---\n'));
};

// `raw` is what versions before 0.9 signed. Both are accepted.
export const scopeHashesOf = (signed: Signed): ScopeHashes => ({
  folded: hashOf(signed, (name, text) => (name === 'tasks.md' ? unticked(text) : toLf(text))),
  raw: hashOf(signed, (_name, text) => text),
});

// The hash of sim/ that the run records, the approval and the gate compare.
export const simHash = (files: Readonly<Record<string, unknown>>): string =>
  sha256(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))));
