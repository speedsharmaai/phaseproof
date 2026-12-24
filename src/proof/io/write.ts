// The last step: the report folder under .phaseproof/proof/, the zip and the single file.
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync } from 'node:fs';
import { rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, sha256, toLf } from '../../kernel';
import { ppPath } from '../../phase';
import { pluginFile } from '../../phase/io';
import { copyHashed } from '../../sim/io';
import type { Asset } from '../evidence';
import type { Model } from '../model';
import { render } from '../page/render';
import { ReportRefusal } from '../refusal';
import { field } from '../stored';
import { zip } from '../zip';
import { redactedModel, type Redacted } from './model';
import type { Request } from './read';

export const SINGLE_LIMIT = 25 * 1024 * 1024;

export const remove = (path: string): void =>
  rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

export const proofDir = (root: string): string => ppPath(root, 'proof');
export const reportDir = (root: string, phase: string): string =>
  join(proofDir(root), `phase-${phase}`);
export const zipFile = (root: string, phase: string): string =>
  join(proofDir(root), `proof-phase-${phase}.zip`);
export const singleFile = (root: string, phase: string): string =>
  join(proofDir(root), `proof-phase-${phase}.html`);

export const templateText = (name: string): string =>
  toLf(readFileSync(pluginFile('templates', 'proof', name), 'utf8'));

// The same for the same runs of a phase.
export const reportId = (record: unknown): string =>
  sha256(JSON.stringify([field(record, 'runs'), field(record, 'phase')])).slice(0, 16);

const ownFolder = (root: string): string => {
  const dir = proofDir(root);
  mkdirSync(dir, { recursive: true });
  if (!lstatSync(dir).isDirectory()) {
    throw new ReportRefusal(
      '.phaseproof/proof is a link or not a folder. Remove it, then run this again',
    );
  }
  return dir;
};

// Copies each evidence file while hashing it; one that is not what the run recorded is not kept,
// and the page says so where it would have been.
const copyAsset = (asset: Asset, dir: string): string | null => {
  const name = `assets/${asset.sha256.slice(0, 32)}.${asset.ext}`;
  const to = join(dir, ...name.split('/'));
  const copied = attempt(
    () => lstatSync(asset.from).isFile() && copyHashed(asset.from, to).sha256 === asset.sha256,
  );
  if (copied.ok && copied.value) return name;
  rmSync(to, { force: true });
  return null;
};

const copyAssets = (assets: readonly Asset[], dir: string): readonly (string | null)[] => {
  mkdirSync(join(dir, 'assets'), { recursive: true });
  return assets.map((asset) => copyAsset(asset, dir));
};

const RETRY: readonly unknown[] = ['EPERM', 'EACCES', 'EBUSY'];

const wait = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

export type Rename = (from: string, to: string) => void;

export type Attempts = { readonly rename?: Rename | undefined; readonly most?: number };

// Windows refuses a rename for a moment while a scanner or a viewer holds a file of the folder.
export const renameRetry = (
  from: string,
  to: string,
  { rename = renameSync, most = 6 }: Attempts = {},
): void => {
  for (const tried of Array.from({ length: Math.max(most, 1) }, (_, i) => i + 1)) {
    const done = attempt(() => rename(from, to));
    if (done.ok) return;
    if (!RETRY.includes(field(done.error, 'code')) || tried >= most) throw done.error;
    wait(50 * tried);
  }
};

export type Drawn = {
  readonly css: string;
  readonly js: string;
  readonly reportId: string;
  readonly model: Model;
  readonly skipped: number;
  readonly replaced: number;
};

export type Report = {
  readonly dir: string;
  readonly files: readonly string[];
  readonly built: Redacted;
  readonly page: Drawn;
  readonly assetFiles: readonly (string | null)[];
};

type Staged = { readonly root: string; readonly phase: string; readonly staging: string };

// The new folder takes the place of the old one only once the page is in it.
const putInPlace = ({ root, phase, staging }: Staged, rename: Rename | undefined): string => {
  const dir = reportDir(root, phase);
  remove(dir);
  // An older zip or single file of this phase would look like it is the new one.
  rmSync(zipFile(root, phase), { force: true });
  rmSync(singleFile(root, phase), { force: true });
  renameRetry(staging, dir, { rename });
  return dir;
};

export type ReportOptions = { readonly fresh?: boolean; readonly rename?: Rename };

// Builds the folder of a phase's report from the record of its last compare.
export const writeReport = (
  request: Omit<Request, 'fresh'>,
  { fresh = false, rename }: ReportOptions = {},
): Report => {
  const { root, phase, record } = request;
  const built = redactedModel({ ...request, fresh });
  const { model, skipped, replaced, assets } = built;
  const staging = mkdtempSync(join(ownFolder(root), '.building-'));
  try {
    const files = copyAssets(assets, staging);
    const look = { css: templateText('report.css'), js: templateText('report.js') };
    const page = { ...look, reportId: reportId(record), model, skipped, replaced };
    const src = (n: number): string | null => files[n] ?? null;
    writeFileSync(join(staging, 'index.html'), render(model, { ...page, src }));
    const dir = putInPlace({ root, phase, staging }, rename);
    const kept = [...new Set(files.filter((file) => file !== null))].sort();
    return { dir, files: ['index.html', ...kept], built, page, assetFiles: files };
  } finally {
    remove(staging);
  }
};

const dataOf = ({ dir, assetFiles }: Report, n: number): string | null => {
  const file = assetFiles[n];
  if (!file) return null;
  const kind = file.endsWith('.webm') ? 'video/webm' : 'image/png';
  return `data:${kind};base64,${readFileSync(join(dir, file)).toString('base64')}`;
};

export type SingleOptions = { readonly limit?: number };

export const writeSingle = (
  root: string,
  report: Report,
  { limit = SINGLE_LIMIT }: SingleOptions = {},
): string => {
  const { dir, page, files } = report;
  const total = files.slice(1).reduce((sum, file) => sum + statSync(join(dir, file)).size, 0);
  if (total > limit) {
    throw new ReportRefusal(
      `the pictures and videos are ${Math.ceil(total / 1024 / 1024)} MB, over the ${Math.round(limit / 1024 / 1024)} MB a single file holds. Use --zip instead`,
    );
  }
  const file = singleFile(root, page.model.phase);
  writeFileSync(file, render(page.model, { ...page, src: (n) => dataOf(report, n) }));
  return file;
};

export const writeZip = (root: string, report: Report): string => {
  const { phase } = report.page.model;
  const file = zipFile(root, phase);
  const entries = report.files.map((name) => ({
    name: `proof-phase-${phase}/${name}`,
    data: readFileSync(join(report.dir, name)),
  }));
  writeFileSync(file, zip(entries));
  return file;
};
