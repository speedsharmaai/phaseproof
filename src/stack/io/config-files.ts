// Reads the configuration files, and sets apart the source files to look at afterwards.
import type { ConfigFinding, Source } from '../findings';
import { folderOf } from '../folders';
import { isConfig, isDevRequirements, isJsonSpec, isTestPath, isUnrecognised } from '../names';
import { sourceEcosystem } from '../names';
import { configFinding } from '../sources/config';
import { followIncludes } from './includes';
import { readFileText } from './read-file';
import type { File } from './walk';

export type SourceFile = Source & { readonly abs: string };

export type Sorted =
  | { readonly kind: 'config'; readonly finding: ConfigFinding }
  | { readonly kind: 'source'; readonly source: SourceFile }
  | { readonly kind: 'unrecognised'; readonly file: string };

const unread = (file: string, reason: string): readonly Sorted[] => [
  { kind: 'config', finding: { unread: [{ file, reason }], inputs: [] } },
];

// What the included files add to the manifest of the file that includes them.
const withIncluded = (root: string, rel: string, finding: ConfigFinding): ConfigFinding => {
  const { holding, includes } = finding;
  if (holding?.kind !== 'manifest' || !includes) return finding;
  const followed = followIncludes(root, rel, includes);
  const deps = [...holding.manifest.deps, ...followed.deps];
  return {
    unread: [...finding.unread, ...followed.unread],
    inputs: [...finding.inputs, ...followed.inputs],
    holding: { kind: 'manifest', manifest: { ...holding.manifest, deps } },
  };
};

const sourceOf = ({ rel, abs, name }: File): readonly Sorted[] => {
  const ecosystem = sourceEcosystem(name);
  if (!ecosystem || isTestPath(rel)) return [];
  const source = { rel, abs, ecosystem, file: rel, folder: folderOf(rel) };
  return [{ kind: 'source', source }];
};

export const sortFile = (root: string, file: File): readonly Sorted[] => {
  const { rel, abs, name } = file;
  if (isDevRequirements(name)) return [];
  if (isUnrecognised(name)) return [{ kind: 'unrecognised', file: rel }];
  if (!isConfig(name)) return sourceOf(file);
  if (isJsonSpec(name)) return unread(rel, 'JSON specs are not read, only YAML ones');
  const got = readFileText(abs);
  if (!got.ok) return unread(rel, got.reason);
  return [{ kind: 'config', finding: withIncluded(root, rel, configFinding(rel, got.text)) }];
};
