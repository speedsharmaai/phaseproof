// The root `npm test`: phaseproof's own tests/*.test.mjs, built into .build/tests/ and named one by
// one. Node 20 does not expand a glob and a bare `node --test` walks into examples/, so the list is
// built here and works the same on every Node, and in cmd.exe, pwsh and sh.
// `--built` runs what is already built, which is how Node 20 runs them.
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isMain } from './is-main.mjs';

const DIR = fileURLToPath(new URL('./', import.meta.url));
// The golden test imports nothing from phaseproof, so it runs from its own source.
const UNBUNDLED = 'tests/shipped.test.mjs';

export const INSTALL_TOOLING = 'cd tooling && pnpm install --frozen-lockfile --ignore-scripts';

export const testFiles = () =>
  readdirSync(DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.test.mjs'))
    .map((e) => `tests/${e.name}`)
    .sort();

export const builtFile = (file) => (file === UNBUNDLED ? file : `.build/${file}`);

export const plan = (argv) => ({
  build: !argv.includes('--built'),
  nodeArgs: argv.filter((arg) => arg !== '--built'),
});

// Why the tests cannot be built here, or null.
export const cannotBuild = ({ installed, stripsTypes }) => {
  if (!stripsTypes) return 'Building needs Node 22.18 or newer. On an older Node, build with a newer one first and then run: npm run test:built';
  if (!installed) return `The build tools are not installed. Install them with: ${INSTALL_TOOLING}`;
  return null;
};

if (isMain(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { build, nodeArgs } = plan(process.argv.slice(2));
  const run = (args) => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' }).status ?? 1;
  const problem = build
    ? cannotBuild({ installed: existsSync(`${root}tooling/node_modules/esbuild`), stripsTypes: Boolean(process.features.typescript) })
    : null;
  const files = testFiles().map(builtFile);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  } else if (build && run(['tooling/build.ts'])) process.exitCode = 1;
  else if (files.some((file) => !existsSync(`${root}${file}`))) {
    console.error('The tests are not built. Run: npm test, or node tooling/build.ts --tests with Node 22.18 or newer.');
    process.exitCode = 1;
  } else // Without the flag a failure points into the bundle.
    process.exitCode = run(['--enable-source-maps', '--test', ...nodeArgs, ...files]);
}
