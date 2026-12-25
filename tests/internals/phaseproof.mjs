// The command line as a test runs it: with the fake docker it swapped in, and printing as the
// entry does when the test takes no output.
import { main as run } from '../../src/cli/io/main.ts';
import { client } from './lib/sim/docker.mjs';
import { stopper } from './lib/sim/signals.mjs';

export { COMMAND_NAMES } from '../../src/cli/io/commands/index.ts';

const engine = { stopper, docker: client };

export const main = (argv, options = {}) => run(argv, { out: console.log, err: console.error, ...options, engine });
