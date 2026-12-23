// Places a test reads or starts that move when the source moves. Paths from the repository root,
// except the helper programs, which are ready to hand to Node.
import { fileURLToPath } from 'node:url';

export const SOURCE_ROOT = 'scripts';
export const SOURCE_DIRS = ['scripts', 'scripts/lib'];
export const LIB_DIR = 'scripts/lib';
export const SIM_DIR = 'scripts/lib/sim';

const helper = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

export const CLI_CHILD = helper('fixtures/cli-child.mjs');
export const PREPARE_EXAMPLE = helper('e2e/prepare-example.mjs');
