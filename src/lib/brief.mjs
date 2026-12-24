import { closeSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { basename, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describeFact, factsCovering } from '../reviews/io/index.ts';
import { inStateDir, phaseDir, readText } from './project.mjs';
import { pluginFile } from '../phase/io/index.ts';

const MAX_NEW_FILE = 8 * 1024 * 1024;
const AGENT = { code: 'code-reviewer', docs: 'doc-reviewer' };
const SECRET = /^(\.env(\..*)?|\.npmrc|\.netrc|credentials(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|crt|cer|jks|keystore|kdbx))$/i;
export const looksSecret = (rel) => SECRET.test(basename(rel)) || rel.split(/[\\/]/).includes('.aws');

const git = (root, args) => spawnSync('git', ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 60000 });
const list = (r) => (r.status === 0 ? r.stdout.split('\0').filter(Boolean) : null);

function hasNul(path) {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(8000);
    return buf.subarray(0, readSync(fd, buf, 0, 8000, 0)).includes(0);
  } finally {
    closeSync(fd);
  }
}

function codeParts(root, base, left) {
  const skip = (path, why) => left.push({ path, why });
  const numstat = git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative', '--numstat', '-z', base, '--', '.']);
  const others = list(git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']));
  if (numstat.status !== 0 || !others) throw new Error(`git could not list the changes since ${base.slice(0, 12)}`);
  const parts = [];
  const tracked = [];
  for (const rec of numstat.stdout.split('\0').filter(Boolean)) {
    const [added, , ...rest] = rec.split('\t');
    const path = rest.join('\t');
    if (inStateDir(path)) continue;
    if (looksSecret(path)) skip(path, 'looks like a secret');
    else if (added === '-') skip(path, 'binary');
    else tracked.push(path);
  }
  for (const path of tracked) {
    const d = git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative', base, '--', path]);
    if (d.status !== 0) throw new Error(`git could not diff ${path}`);
    parts.push({ path, text: d.stdout });
  }
  for (const path of others) {
    if (inStateDir(path)) continue;
    if (looksSecret(path)) skip(path, 'looks like a secret');
    else {
      const st = lstatSync(join(root, path));
      if (!st.isFile()) skip(path, 'not a regular file');
      else if (st.size > MAX_NEW_FILE) throw new Error(`${path} is new and ${Math.round(st.size / 1048576)} MB, more than any brief can hold. Commit it, or add it to .gitignore if it is output`);
      else if (hasNul(join(root, path))) skip(path, 'binary');
      else parts.push({ path, text: `new file ${path}\n${readFileSync(join(root, path), 'utf8')}` });
    }
  }
  return parts;
}

const read = (root, rel) => readText(join(root, rel));
const preface = (p) =>
  p.kind === 'http'
    ? 'You are reviewing from text only. You cannot run commands or open other files; the gate runs the tests. Judge what is here, and say so when you would need more.'
    : 'You run in the project folder in read-only mode. You can read files and run the tests and the commands in the Check lines, as the instructions say.';

export function buildBrief(root, { kind, phase, provider, base = null }) {
  const agent = readText(pluginFile('agents', `${AGENT[kind]}.md`));
  if (!agent) throw new Error(`the reviewer instructions agents/${AGENT[kind]}.md are missing from the plugin`);
  const dir = phaseDir(root, phase);
  const scope = dir && readText(join(dir, 'scope.md'));
  if (!scope) throw new Error(`phase ${phase} has no scope.md to review`);
  const sections = [{ path: 'reviewer instructions', text: agent.replace(/^---[\s\S]*?\n---\n/, '').trim() }, { path: 'scope.md', text: scope }];
  const tasks = readText(join(dir, 'tasks.md'));
  if (tasks) sections.push({ path: 'tasks.md', text: tasks });
  const left = [];
  if (kind === 'docs') {
    const learned = read(root, 'docs/learnings.md');
    if (learned) sections.push({ path: 'docs/learnings.md', text: learned });
  } else {
    if (!base) throw new Error('phase has no approval base to take the diff from');
    const diff = codeParts(root, base, left);
    const facts = factsCovering(root, diff.map((d) => d.path));
    if (facts.length) sections.push({ path: 'bound facts', text: facts.map((f) => describeFact(root, f)).join('\n') });
    sections.push(...diff.map((d) => ({ ...d, diff: true })));
  }
  const text = [
    preface(provider),
    `Phase ${phase}, ${kind} review.${base ? ` Base commit: ${base}.` : ''}`,
    ...sections.map((s) => `===== ${s.diff ? `diff: ${s.path}` : s.path} =====\n${s.text}`),
    left.length ? `===== left out of this brief (${left.length}) =====\n${left.map((l) => `${l.path} (${l.why})`).join('\n')}` : '',
    'Reply in the shape the instructions give. Your first line must be exactly `VERDICT: PASS` or `VERDICT: FAIL`, with nothing before it.',
  ].filter(Boolean).join('\n\n');
  const largest = [...sections].sort((a, b) => b.text.length - a.text.length).slice(0, 3).map((s) => `${s.path} (${s.text.length.toLocaleString('en-US')})`);
  return { text, left, largest };
}

export function checkSize(brief, limit, name) {
  if (brief.text.length <= limit) return;
  throw new Error(`the brief is ${brief.text.length.toLocaleString('en-US')} characters and ${name} accepts at most ${limit.toLocaleString('en-US')}. Largest parts: ${brief.largest.join(', ')}. Nothing was sent. Split the phase, or raise maxChars for ${name} if its model takes more`);
}
