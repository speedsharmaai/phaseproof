import { lstatSync, readlinkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { isDoc } from '../phase/index.ts';
import { hostsOther } from '../phase/io/index.ts';
import { approvalFile, inStateDir, isActive, loadConfig, ppPath, readJson, readText, reviewFile, scopeHash, sha256, toProjectPath, writeJson } from './project.mjs';

const TIMEOUT_MS = 20000;
const git = (root, args, input) =>
  spawnSync('git', ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotePath=false', ...args], {
    cwd: root,
    input,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: TIMEOUT_MS,
  });
const zlist = (r) => (r.status === 0 ? r.stdout.split('\0').filter(Boolean) : null);
const isCode = (rel, docPaths) => !inStateDir(rel) && !isDoc(rel, docPaths);

const timedOut = (r) => Boolean(r.error || r.signal);

function contentHashes(root, paths, why) {
  const out = Object.create(null);
  const regular = [];
  for (const path of paths) {
    try {
      const st = lstatSync(join(root, path));
      if (st.isSymbolicLink()) out[path] = `link:${sha256(readlinkSync(join(root, path)))}`;
      else if (st.isFile()) regular.push(path);
      else out[path] = 'not-a-file';
    } catch {
      out[path] = 'deleted';
    }
  }
  if (!regular.length) return out;
  if (regular.some((p) => p.includes('\n'))) return null;
  const r = git(root, ['hash-object', '--no-filters', '--stdin-paths'], `${regular.map((p) => join(root, p)).join('\n')}\n`);
  if (timedOut(r)) why.reason = 'git took longer than 20 seconds to hash the changed files';
  const oids = r.status === 0 ? r.stdout.trim().split('\n') : [];
  if (oids.length !== regular.length) return null;
  regular.forEach((p, i) => {
    out[p] = oids[i];
  });
  return out;
}

export function codeFingerprint(root, base, why = {}) {
  if (typeof base !== 'string' || !/^[0-9a-f]{7,64}$/.test(base)) return null;
  const { docPaths } = loadConfig(root);
  const diff = git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative', '--name-only', '-z', base, '--', '.']);
  const others = git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']);
  if (timedOut(diff) || timedOut(others)) why.reason = 'git took longer than 20 seconds to list the changed files';
  const tracked = zlist(diff);
  const untracked = zlist(others);
  if (!tracked || !untracked) return null;
  const t = contentHashes(root, tracked.filter((p) => isCode(p, docPaths)), why);
  const u = contentHashes(root, untracked.filter((p) => isCode(p, docPaths)), why);
  return t && u ? { tracked: t, untracked: u } : null;
}

export function hiddenFromDiff(root) {
  const r = git(root, ['ls-files', '-v', '-z', '--', '.']);
  if (r.status !== 0) return [];
  return r.stdout
    .split('\0')
    .filter((entry) => /^([a-z]|S) /.test(entry))
    .map((entry) => entry.slice(2));
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string');
export const isFingerprint = (fp) => fp !== null && typeof fp === 'object' && isMap(fp.tracked) && isMap(fp.untracked);

const kind = (fp, p) => (Object.hasOwn(fp.tracked, p) ? 'tracked' : Object.hasOwn(fp.untracked, p) ? 'untracked' : null);
const value = (fp, p) => (Object.hasOwn(fp.tracked, p) ? fp.tracked[p] : fp.untracked[p]);

export function driftSince(before, now) {
  const changed = [];
  const fresh = [];
  const paths = new Set([before, now].flatMap((fp) => [...Object.keys(fp.tracked), ...Object.keys(fp.untracked)]));
  for (const p of [...paths].sort()) {
    const was = kind(before, p);
    const is = kind(now, p);
    if (was && is && value(before, p) === value(now, p)) continue;
    (was || is === 'tracked' ? changed : fresh).push(p);
  }
  return { changed, fresh };
}

const CODE_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-code\.md$/;
export const reviewRecordFile = (root, phase) => ppPath(root, 'runs', `phase-${phase}-code-review.json`);
const baseOf = (approval) => approval?.base ?? approval?.head ?? null;

export function recordReview(root, file, seen = null) {
  const rel = toProjectPath(root, String(file ?? ''));
  const m = rel ? CODE_REVIEW.exec(rel) : null;
  if (!m || !isActive(root)) return false;
  const phase = m[1];
  const text = readText(reviewFile(root, phase, 'code'));
  const base = baseOf(readJson(approvalFile(root, phase), null));
  if (!text || !base) return false;
  const review = sha256(text);
  rmSync(reviewRecordFile(root, phase), { force: true });
  const fingerprint = seen ?? codeFingerprint(root, base);
  const record = { phase, recordedAt: new Date().toISOString(), base, review };
  writeJson(reviewRecordFile(root, phase), fingerprint ? { ...record, fingerprint } : { ...record, error: `git could not list the code that differs from the approval's base ${base.slice(0, 12)}` });
  return Boolean(fingerprint);
}

const inGit = (root) => git(root, ['rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';

export function reviewDrift(root, phase, approval, reviewText) {
  const unknown = (why) => ({ changed: [], fresh: [], unknown: why });
  const skip = (why) => ({ changed: [], fresh: [], skipped: true, warning: `code changes made after the code review were not compared: ${why}` });
  if (!baseOf(approval)) return inGit(root) ? skip('the phase was approved before the repository had a commit') : { changed: [], fresh: [] };
  const tool = hostsOther(root) ? 'the file tool of the session' : 'the Write or Edit tool';
  const record = readJson(reviewRecordFile(root, phase), null);
  if (!record) return skip(`there is no record of the code it saw. The record is made when the review is saved with ${tool}; a review saved another way, or a git call that timed out, leaves none`);
  if (record.review !== sha256(reviewText)) return skip(`the review file is not the one that was recorded. It was changed some other way than ${tool}`);
  if (!isFingerprint(record.fingerprint)) return skip(typeof record.error === 'string' ? record.error : 'the record is damaged');
  const why = {};
  const now = codeFingerprint(root, record.base, why);
  if (!now) return unknown(why.reason ? `${why.reason}; run the gate again` : 'git could not list or read the code as it is now (an unreadable file, or a file name with a line break, can cause this). Fix that, or gitignore the file');
  const hidden = hiddenFromDiff(root);
  const drift = driftSince(record.fingerprint, now);
  return hidden.length ? { ...drift, warning: `files marked assume-unchanged or skip-worktree are not compared with the review: ${hidden.slice(0, 5).join(', ')}${hidden.length > 5 ? ` and ${hidden.length - 5} more` : ''}` } : drift;
}

export function fingerprintOf(root, phase, kind, base) {
  if (kind === 'docs') return scopeHash(root, phase);
  const fp = codeFingerprint(root, base);
  if (!fp) return null;
  // One list: adding or committing a new file unchanged must not change the fingerprint. The empty second list keeps earlier hashes of committed code.
  return sha256(JSON.stringify([Object.entries({ ...fp.tracked, ...fp.untracked }).sort(([a], [b]) => (a < b ? -1 : 1)), []]));
}

export const docsRecordFile = (root, phase) => ppPath(root, 'runs', `phase-${phase}-docs-review.json`);

export function recordDocsReview(root, file) {
  const rel = toProjectPath(root, String(file ?? ''));
  const m = rel ? /^\.phaseproof\/reviews\/phase-(\d{1,3})-docs\.md$/.exec(rel) : null;
  if (!m || !isActive(root)) return false;
  const text = readText(reviewFile(root, m[1], 'docs'));
  const fingerprint = scopeHash(root, m[1]);
  if (!text || !fingerprint) return false;
  writeJson(docsRecordFile(root, m[1]), { phase: m[1], recordedAt: new Date().toISOString(), review: sha256(text), fingerprint });
  return true;
}
