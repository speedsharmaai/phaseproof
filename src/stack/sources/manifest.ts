// The source: package manifests.
import type { ConfigFinding, Unread } from '../findings';
import { folderOf } from '../folders';
import { ECOSYSTEM_OF, MANIFEST, type ManifestKind } from '../names';
import { readGemfile } from '../readers/gemfile';
import { readGoMod } from '../readers/go-mod';
import { readGradle } from '../readers/gradle';
import { readComposer, readNpm } from '../readers/package-json';
import { readPom } from '../readers/pom';
import { readPyproject } from '../readers/pyproject';
import type { Manifest, Read } from '../readers/read';
import { readRequirements, type Include } from '../readers/requirements';

type Found = Manifest & { readonly includes?: readonly Include[] };

const READERS: Readonly<Record<ManifestKind, (text: string) => Read<Found>>> = {
  npm: readNpm,
  composer: readComposer,
  goMod: readGoMod,
  pom: readPom,
  gradle: readGradle,
  gemfile: readGemfile,
  pyproject: readPyproject,
  requirements: readRequirements,
};

// JSON and XML are read whole; of the others a very long line is left out.
export const isReadWhole = (kind: ManifestKind | undefined): boolean =>
  kind === MANIFEST.npm || kind === MANIFEST.composer || kind === MANIFEST.pom;

export const unreadLines = (file: string, problems: readonly string[]): readonly Unread[] =>
  problems.map((reason) => ({ file, reason }));

export const manifestFinding = (file: string, kind: ManifestKind, text: string): ConfigFinding => {
  const { value, problems } = READERS[kind](text);
  const { name, deps, includes } = value;
  const ecosystem = ECOSYSTEM_OF[kind];
  return {
    unread: unreadLines(file, problems),
    inputs: [file],
    holding: {
      kind: 'manifest',
      manifest: { file, folder: folderOf(file), name, deps, ecosystem },
    },
    ...(includes ? { includes } : {}),
  };
};
