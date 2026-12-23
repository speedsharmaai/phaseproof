// Places a test reads or starts that move when the source moves. Paths from the repository root,
// except the helper programs, which are ready to hand to Node.
import { fileURLToPath } from 'node:url';

export const SOURCE_ROOT = 'src';
export const SOURCE_DIRS = ['src', 'src/cli', 'src/entries', 'src/lib'];
export const LIB_DIR = 'src/lib';
export const SIM_DIR = 'src/lib/sim';

const helper = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// The built copy: it loads the source, which plain Node cannot do on every version we test.
export const CLI_CHILD = helper('../.build/tests/fixtures/cli-child.mjs');
export const PREPARE_EXAMPLE = helper('e2e/prepare-example.mjs');
