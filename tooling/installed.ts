// The build tools have their own package, which a fresh clone has not installed.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const INSTALL = 'cd tooling && pnpm install --frozen-lockfile --ignore-scripts';

export const missingTools = (root: string): string | null =>
  existsSync(join(root, 'tooling', 'node_modules', 'esbuild'))
    ? null
    : `The build tools are not installed. Install them with: ${INSTALL}`;

export const requireTools = (root: string): void => {
  const problem = missingTools(root);
  if (problem === null) return;
  process.stderr.write(`${problem}\n`);
  process.exit(1);
};
