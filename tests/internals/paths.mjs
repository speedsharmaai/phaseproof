// Places a test reads or starts that move when the source moves. Paths from the repository root,
// except the helper programs, which are ready to hand to Node.
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE_ROOT = 'src';
const source = fileURLToPath(new URL('../../src/', import.meta.url));
// Every folder of the source, read from disk so that a new one is not left out.
export const SOURCE_DIRS = ['src', ...readdirSync(source, { recursive: true })
  .filter((name) => statSync(`${source}${name}`).isDirectory())
  .map((name) => `src/${name.replaceAll('\\', '/')}`)];
export const LIB_DIR = 'src/lib';
export const SIM_DIR = 'src/lib/sim';

const helper = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// The built copy: it loads the source, which plain Node cannot do on every version we test.
export const CLI_CHILD = helper('../.build/tests/fixtures/cli-child.mjs');
export const PREPARE_EXAMPLE = helper('e2e/prepare-example.mjs');
