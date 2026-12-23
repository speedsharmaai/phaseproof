// Writes the tools and their levels, from the table `phaseproof hosts` prints, for the home page. Not in git.
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostsTable } from '../../scripts/lib/hosts.mjs';

const SHOWN = ['tested live', 'built from the docs', 'advisory'];
const HIDDEN = 'not supported yet';

export function hostGroups(rows) {
  const unknown = rows.find((row) => ![...SHOWN, HIDDEN].includes(row.level));
  if (unknown) throw new Error(`${unknown.name}: the home page has no group for the level "${unknown.level}"`);
  return Object.fromEntries(SHOWN.map((level) => [level, rows.filter((row) => row.level === level).map((row) => row.name)]));
}

export const writeHosts = (file, rows = hostsTable()) => writeFileSync(file, `${JSON.stringify(hostGroups(rows), null, 2)}\n`);

const isMain = () => Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isMain()) writeHosts(join(fileURLToPath(new URL('../', import.meta.url)), '.vitepress/theme/hosts.json'));
