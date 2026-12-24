// The copy for --out, and where it may be written.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { readdirSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { attempt, foldName, parseJson, readOrDefault } from '../../kernel';
import { writeTarget } from '../../kernel/io';
import { ReportRefusal } from '../refusal';
import { field } from '../stored';
import type { Report } from './write';

const MARKER = '.phaseproof-report.json';
const OURS = /^(index\.html|assets\/[0-9a-f]{16,64}\.(png|webm))$/;
const GIT_TIMEOUT_MS = 20_000;

const inside = (path: string): boolean =>
  path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);

const isOurs = (value: unknown): value is string => typeof value === 'string' && OURS.test(value);

// The files an earlier report of ours left in a folder, or null when it is not one.
const marked = (dir: string): readonly string[] | null =>
  readOrDefault(() => {
    const file = join(dir, MARKER);
    if (!lstatSync(file).isFile()) return null;
    const files = field(parseJson(readFileSync(file, 'utf8')), 'files');
    return Array.isArray(files) && files.every(isOurs) ? files : null;
  }, null);

type No = (why: string) => never;

type Place = { readonly home: string; readonly dir: string; readonly files: readonly string[] };

// Inside the project a report may only stand where git ignores it.
const checkIgnored = ({ home, dir, files }: Place, no: No): void => {
  const fromHome = relative(home, dir);
  if (!inside(fromHome)) return;
  if (foldName(fromHome.split(sep)[0] ?? '') === foldName('.phaseproof')) {
    no(".phaseproof/ is phaseproof's own. The report is already in .phaseproof/proof/");
  }
  const paths = [...files, MARKER].map((file) => `${fromHome.split(sep).join('/')}/${file}`);
  const git = spawnSync('git', ['check-ignore', '-z', '--stdin'], {
    cwd: home,
    input: `${paths.join('\0')}\0`,
    encoding: 'utf8',
    timeout: GIT_TIMEOUT_MS,
  });
  if (git.status !== 0 && git.status !== 1) {
    no(
      'it is inside the project and git cannot say whether it is ignored. Give a folder outside the project',
    );
  }
  if (git.stdout.split('\0').filter(Boolean).length !== paths.length) {
    no(
      'it is inside the project and git does not ignore it, so the report would count as changed code at the gate. Add the folder to .gitignore, or give one outside the project',
    );
  }
};

// A folder that is there must be empty or hold an earlier report of ours.
const checkOwn = ({ dir, files }: Place, no: No): void => {
  if (!statSync(dir).isDirectory()) no('that is a file, not a folder');
  const names = readdirSync(dir);
  if (!names.length) return;
  const before = marked(dir);
  if (!before) {
    no(
      'that folder holds files phaseproof did not write, and it never clears such a folder. Give a new or empty one',
    );
  }
  if (names.includes('assets') && !lstatSync(join(dir, 'assets')).isDirectory()) {
    no('its assets entry is not a plain folder');
  }
  const foreign = files.find((file) => !before?.includes(file) && existsSync(join(dir, file)));
  if (foreign !== undefined) {
    no(`${foreign} there is not from an earlier report, so it is not overwritten`);
  }
};

export type Target = { readonly wanted: string; readonly cwd?: string | undefined };

// Where --out may write: a new or empty folder, or an earlier report of ours.
export const checkOut = (
  root: string,
  { wanted, cwd = process.cwd() }: Target,
  files: readonly string[],
): string => {
  const no: No = (why) => {
    throw new ReportRefusal(`--out ${wanted}: ${why}`);
  };
  const dir = writeTarget(root, resolve(cwd, wanted));
  const home = realpathSync.native(root);
  if (dir === home || inside(relative(dir, home))) {
    no('that folder holds the project. Give a folder of its own for the report');
  }
  const place = { home, dir, files };
  checkIgnored(place, no);
  if (existsSync(dir)) checkOwn(place, no);
  return dir;
};

// Removed only when it is empty: a folder that is not there, or holds files that are not ours,
// stays as it is.
const dropIfEmpty = (folder: string): void => {
  attempt(() => rmdirSync(folder));
};

export const writeOut = (root: string, report: Report, target: Target): string => {
  const dir = checkOut(root, target, report.files);
  for (const file of marked(dir) ?? []) rmSync(join(dir, file), { force: true });
  mkdirSync(dir, { recursive: true });
  // The marker first: a copy cut off half way is still known as ours.
  writeFileSync(join(dir, MARKER), `${JSON.stringify({ files: report.files })}\n`);
  for (const file of report.files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(report.dir, file), join(dir, file));
  }
  if (!report.files.some((file) => file.startsWith('assets/'))) dropIfEmpty(join(dir, 'assets'));
  return dir;
};
