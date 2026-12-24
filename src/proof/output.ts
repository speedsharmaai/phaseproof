// Writes a report to disk: the folder under .phaseproof/proof/, a copy for --out, the zip and the single file.
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { copyHashed } from '../lib/sim/evidence.mjs';
import { ManifestError, loadManifest } from '../lib/sim/manifest.mjs';
import { loadScenarios } from '../lib/sim/scenario.mjs';
import { buildModel, reportId, templateText } from './build';
import { MAX_ENV_FILES, MAX_PER_LINE, MAX_SECRETS, MIN_LENGTH, collectSecrets, makeRedactor } from '../lib/proof/redact.mjs';
import { render } from './page/render';
import { zip } from './zip';
import { ReportRefusal } from './refusal';
import { fold, ppPath, writeTarget } from '../lib/project.mjs';

export const SINGLE_LIMIT = 25 * 1024 * 1024;
const MARKER = '.phaseproof-report.json';
const OURS = /^(index\.html|assets\/[0-9a-f]{16,64}\.(png|webm))$/;
const remove = (path) => rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

export const proofDir = (root) => ppPath(root, 'proof');
export const reportDir = (root, phase) => join(proofDir(root), `phase-${phase}`);
export const zipFile = (root, phase) => join(proofDir(root), `proof-phase-${phase}.zip`);
export const singleFile = (root, phase) => join(proofDir(root), `proof-phase-${phase}.html`);

function ownFolder(root) {
  const dir = proofDir(root);
  mkdirSync(dir, { recursive: true });
  if (!lstatSync(dir).isDirectory()) throw new ReportRefusal('.phaseproof/proof is a link or not a folder. Remove it, then run this again');
  return dir;
}

// Copies each evidence file while hashing it; one that is not what the run recorded is not kept.
function copyAssets(assets, dir) {
  mkdirSync(join(dir, 'assets'), { recursive: true });
  return assets.map((a) => {
    const name = `assets/${a.sha256.slice(0, 32)}.${a.ext}`;
    const to = join(dir, ...name.split('/'));
    try {
      if (lstatSync(a.from).isFile() && copyHashed(a.from, to).sha256 === a.sha256) return name;
    } catch {
      // missing or unreadable: the page says so where the file would have been
    }
    rmSync(to, { force: true });
    return null;
  });
}

const RETRY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Windows refuses a rename for a moment while a scanner or a viewer holds a file of the folder.
export function renameRetry(from, to, rename = renameSync, attempts = 6) {
  for (let i = 1; ; i++) {
    try {
      return rename(from, to);
    } catch (e) {
      if (!RETRY.has(e.code) || i >= attempts) throw e;
      wait(50 * i);
    }
  }
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// What the redaction could not use, so the reader knows to look for it.
function redactionNotes(found, hide) {
  const notes = [];
  const named = (files) => hide.text(`${files.slice(0, 10).join(', ')}${files.length > 10 ? ` and ${files.length - 10} more` : ''}`);
  const share = 'so values from there may show on this page. Read it through before you share it.';
  if (found.unread.length) notes.push(`${plural(found.unread.length, 'env file')} could not be read (${named(found.unread)}), ${share}`);
  for (const { file, names } of found.unclear) {
    // The whole sentence goes through the redactor: a name can hold what a value does.
    notes.push(hide.text(`${file}: the value of ${names.slice(0, 30).join(', ')}${names.length > 30 ? ` and ${names.length - 30} more` : ''} is written in a way this report does not fully read, so it may show on this page. If it is a secret, add its value to "redact" in sim.json.`));
  }
  if (found.skipped.length) notes.push(`${plural(found.skipped.length, 'env file')} skipped, over the limit of ${MAX_ENV_FILES} (${named(found.skipped)}), ${share}`);
  if (found.crowded.length) notes.push(`${plural(found.crowded.length, 'env file')} ${found.crowded.length === 1 ? 'has' : 'have'} a line with more than ${MAX_PER_LINE} assignments (${named(found.crowded)}), ${share}`);
  if (found.unsearched) notes.push(`${plural(found.unsearched, 'folder')} not searched for env files, over the limit, ${share}`);
  if (found.dropped) notes.push(`${plural(found.dropped, 'secret value')} skipped, over the limit of ${MAX_SECRETS}, and may show on this page. The "redact" list of sim.json is never skipped.`);
  if (found.short) notes.push(`${found.short} ${found.short === 1 ? 'entry' : 'entries'} under "redact" in sim.json ${found.short === 1 ? 'is' : 'are'} shorter than ${MIN_LENGTH} characters and ${found.short === 1 ? 'is' : 'are'} not used.`);
  return notes;
}

function redactedModel(root, phase, record, fresh) {
  let manifest;
  try {
    manifest = loadManifest(root);
  } catch (e) {
    if (!(e instanceof ManifestError)) throw e;
    throw new ReportRefusal(`${e.message}. No page is written, because the "redact" list cannot be trusted`);
  }
  let scenarios = [];
  try {
    scenarios = loadScenarios(root, manifest);
  } catch {
    // the run records carry the scenarios as they ran
  }
  // Built once as it is, to find the header values the runs saw; then again with every project value hidden.
  const plain = buildModel(root, phase, record, { fresh }).model;
  const found = collectSecrets(root, { manifest, scenarios: [scenarios, plain] });
  const redactor = makeRedactor(found.secrets, Object.keys(manifest.services ?? {}));
  const built = buildModel(root, phase, record, { fresh, hide: redactor });
  const notes = redactionNotes(found, redactor);
  built.model.notes.push(...notes);
  return { built, model: built.model, skipped: notes.length, replaced: redactor.count };
}

// Builds the folder of a phase's report from the record of its last compare. Returns the redacted model and where things are.
export function writeReport(root, phase, record, { fresh = false, rename } = {}) {
  const { built, ...redacted } = redactedModel(root, phase, record, fresh);
  const parent = ownFolder(root);
  const staging = mkdtempSync(join(parent, '.building-'));
  try {
    const files = copyAssets(built.assets, staging);
    const page = { css: templateText('report.css'), js: templateText('report.js'), reportId: reportId(record), ...redacted };
    writeFileSync(join(staging, 'index.html'), render(page.model, { ...page, src: (n) => files[n] }));
    const dir = reportDir(root, phase);
    remove(dir);
    // An older zip or single file of this phase would look like it is the new one.
    rmSync(zipFile(root, phase), { force: true });
    rmSync(singleFile(root, phase), { force: true });
    renameRetry(staging, dir, rename);
    const kept = [...new Set(files.filter(Boolean))].sort();
    return { dir, files: ['index.html', ...kept], built, page, assetFiles: files };
  } finally {
    remove(staging);
  }
}

export function writeSingle(root, phase, report, { limit = SINGLE_LIMIT } = {}) {
  const { dir, page, assetFiles } = report;
  const total = report.files.slice(1).reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  if (total > limit) throw new ReportRefusal(`the pictures and videos are ${Math.ceil(total / 1024 / 1024)} MB, over the ${Math.round(limit / 1024 / 1024)} MB a single file holds. Use --zip instead`);
  const data = (n) => (assetFiles[n] ? `data:${assetFiles[n].endsWith('.webm') ? 'video/webm' : 'image/png'};base64,${readFileSync(join(dir, assetFiles[n])).toString('base64')}` : null);
  const file = singleFile(root, phase);
  writeFileSync(file, render(page.model, { ...page, src: data }));
  return file;
}

export function writeZip(root, phase, report) {
  const file = zipFile(root, phase);
  writeFileSync(file, zip(report.files.map((name) => ({ name: `proof-phase-${phase}/${name}`, data: readFileSync(join(report.dir, name)) }))));
  return file;
}

const inside = (rel) => rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);

function marked(dir) {
  try {
    const file = join(dir, MARKER);
    if (!lstatSync(file).isFile()) return null;
    const { files } = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(files) && files.every((f) => typeof f === 'string' && OURS.test(f)) ? files : null;
  } catch {
    return null;
  }
}

// Where --out may write: a new or empty folder, or an earlier report of ours. Inside the project only where git ignores it.
export function checkOut(root, wanted, files, cwd = process.cwd()) {
  const no = (why) => {
    throw new ReportRefusal(`--out ${wanted}: ${why}`);
  };
  const dir = writeTarget(root, resolve(cwd, wanted));
  const home = realpathSync.native(root);
  if (dir === home || inside(relative(dir, home))) no('that folder holds the project. Give a folder of its own for the report');
  const rel = relative(home, dir);
  if (inside(rel)) {
    if (fold(rel.split(sep)[0]) === fold('.phaseproof')) no('.phaseproof/ is phaseproof\'s own. The report is already in .phaseproof/proof/');
    const paths = [...files, MARKER].map((f) => `${rel.split(sep).join('/')}/${f}`);
    const r = spawnSync('git', ['check-ignore', '-z', '--stdin'], { cwd: home, input: `${paths.join('\0')}\0`, encoding: 'utf8', timeout: 20000 });
    if (r.status !== 0 && r.status !== 1) no('it is inside the project and git cannot say whether it is ignored. Give a folder outside the project');
    if (r.stdout.split('\0').filter(Boolean).length !== paths.length) no('it is inside the project and git does not ignore it, so the report would count as changed code at the gate. Add the folder to .gitignore, or give one outside the project');
  }
  if (!existsSync(dir)) return dir;
  if (!statSync(dir).isDirectory()) no('that is a file, not a folder');
  const names = readdirSync(dir);
  if (!names.length) return dir;
  const before = marked(dir);
  if (!before) no('that folder holds files phaseproof did not write, and it never clears such a folder. Give a new or empty one');
  if (names.includes('assets') && !lstatSync(join(dir, 'assets')).isDirectory()) no('its assets entry is not a plain folder');
  for (const f of files) if (!before.includes(f) && existsSync(join(dir, f))) no(`${f} there is not from an earlier report, so it is not overwritten`);
  return dir;
}

export function writeOut(root, wanted, report, cwd) {
  const dir = checkOut(root, wanted, report.files, cwd);
  for (const f of marked(dir) ?? []) rmSync(join(dir, f), { force: true });
  mkdirSync(dir, { recursive: true });
  // The marker first: a copy cut off half way is still known as ours.
  writeFileSync(join(dir, MARKER), `${JSON.stringify({ files: report.files })}\n`);
  for (const f of report.files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(report.dir, f), join(dir, f));
  }
  try {
    if (!report.files.some((f) => f.startsWith('assets/'))) rmdirSync(join(dir, 'assets'));
  } catch {
    // not there, or holding files that are not ours
  }
  return dir;
}
