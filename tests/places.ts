// Where the tests find the source and the programs they start.
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE_ROOT = 'src';
export const SIM_DIR = 'src/sim';

const source = fileURLToPath(new URL('../src/', import.meta.url));

// Every folder of the source, read from disk so that a new one is not left out.
export const SOURCE_DIRS: readonly string[] = [
  SOURCE_ROOT,
  ...readdirSync(source, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(`${source}${name}`).isDirectory())
    .map((name) => `${SOURCE_ROOT}/${name.replaceAll('\\', '/')}`),
];

const program = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// The built copy: it loads the source, which plain Node cannot do on every version we test.
export const CLI_CHILD = program('../.build/tests/fixtures/cli-child.mjs');
export const UNNOTICED_CHILD = program('../.build/tests/fixtures/unnoticed-child.mjs');
export const PREPARE_EXAMPLE = program('e2e/prepare-example.mjs');
