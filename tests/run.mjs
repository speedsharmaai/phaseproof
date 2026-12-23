// The root `npm test`: phaseproof's own tests/*.test.mjs, named one by one. Node 20 does not expand a
// glob and a bare `node --test` walks into examples/, so the list is built here and works the same on
// Node 20 and 22, and in cmd.exe, pwsh and sh.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isMain } from './internals/lib/main.mjs';

const DIR = fileURLToPath(new URL('./', import.meta.url));

export const testFiles = () =>
  readdirSync(DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.test.mjs'))
    .map((e) => `tests/${e.name}`)
    .sort();

if (isMain(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const r = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...testFiles()], { cwd: root, stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
}
