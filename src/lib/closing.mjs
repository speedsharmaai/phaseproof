// Approving a phase and closing it: the rules of `approve` and `gate`.
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { allPassed, overBudget } from '../gate/index.ts';
import { codeFingerprint, fingerprintOf, lockIssues, measure, reviewDrift, runChecks, testTampering } from '../gate/io/index.ts';
import { usableDocPath } from '../phase/index.ts';
import { hostProblems, installedHosts } from './install.mjs';
import { allowState, loadProviders } from './providers.mjs';
import { brokenRulings } from '../reviews/index.ts';
import {
  confirmFacts,
  describeOutside,
  firstReview,
  firstReviewer,
  judgeFacts,
  judgeOutside,
  outsideInUse,
  strictFirst,
} from '../reviews/io/index.ts';
import { ProofRefusal, signProof } from './sim/proof.mjs';
import { judgeProof } from '../proof/io/index.ts';
import { describeRole, differsFromDefaults, loadRoles, appliedState, appliedFor, unsignedStart, weakReviewerNote } from './roles.mjs';
import {
  approvalFile,
  blockFile,
  changedLocked,
  changedSim,
  DEFAULT_CONFIG,
  configChanged,
  configHash,
  configWhat,
  ensureLine,
  gateFile,
  gitHead,
  gateRuns,
  loadConfig,
  lockedDigests,
  lockedTests,
  padPhase,
  phaseDirs,
  proofRequired,
  ppPath,
  SCOPE_LINES,
  readJson,
  readText,
  reviewFile,
  runFile,
  scopeChanged,
  scopeMatches,
  scopeBudget,
  scopeHash,
  scopeField,
  scopeList,
  scopeText,
  sha256,
  writeJson,
} from './project.mjs';
import { parseVerdict } from '../reviews/index.ts';

export class Refusal extends Error {}
export const refuse = (msg) => {
  throw new Refusal(msg);
};

function requireOneFolder(root, phase) {
  const dirs = phaseDirs(root, phase);
  if (dirs.length > 1) refuse(`phase ${phase} has ${dirs.length} folders (${dirs.map((d) => d.split(/[\\/]/).pop()).join(', ')}). Keep one; a quick fix waits for the current phase or goes into its scope.`);
  return dirs[0] ?? null;
}

const removalAllowance = (root, phase) => scopeList(scopeText(root, phase), SCOPE_LINES.removesTests).join(', ');

const MAX_WARNINGS = 50;

function proofFor(root, phase) {
  const word = (scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? 'none').toLowerCase();
  if (word === 'none') return null;
  if (word !== 'required') refuse('**Proof:** in scope.md must say "required" or "none"');
  try {
    return signProof(root);
  } catch (e) {
    throw e instanceof ProofRefusal ? new Refusal(e.message) : e;
  }
}

function requireLockable(root, phase) {
  const issues = lockIssues(root, phase);
  if (issues.length) refuse(issues[0]);
  return lockedTests(root, phase);
}

export const listed = (paths, max = 10) => `${paths.slice(0, max).join(', ')}${paths.length > max ? ` and ${paths.length - max} more` : ''}`;

function testWarnings(root, phase, approval) {
  try {
    const base = approval.base ?? approval.head ?? null;
    if (base === null) {
      return [gitHead(root) === null && !existsSync(join(root, '.git')) ? 'tests were not compared: this project is not a git repository' : 'tests were not compared: this phase was approved before the repository had any history'];
    }
    const tests = testTampering(root, base, removalAllowance(root, phase));
    const all = [
      ...(tests?.unverifiable ? [`tests were not compared: the approval's base commit ${String(tests.unverifiable).slice(0, 12)} is gone (rebase or gc). /phaseproof:approve ${phase} --new-base records a new one`] : []),
      ...(tests?.unchecked ? [`tests were not compared: ${tests.unchecked}`] : []),
      ...(tests?.removed ?? []).map((f) => `possible deleted test: ${f} (restore it, stage a move with git add -A, or have the owner list it under **Removes tests:**)`),
      ...(tests?.skipped ?? []).map((s) => `possible skip or focus added in ${s.file}: ${s.line}`),
      ...(tests?.incomplete ? ['the skip check could not read every test diff'] : []),
    ];
    return all.length > MAX_WARNINGS ? [...all.slice(0, MAX_WARNINGS), `and ${all.length - MAX_WARNINGS} more`] : all;
  } catch (e) {
    return [`tests were not compared: ${e.message}`];
  }
}

function gitNote(root) {
  if (gitHead(root) !== null) return null;
  const inRepo = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, encoding: 'utf8', timeout: 20000 }).stdout?.trim() === 'true';
  const off = 'so the shell guard, the test comparison, the budget and the "code changed after review" check are off';
  return inRepo ? `The repository has no commits yet, ${off}. Commit once and approve again.` : `This project is not a git repository, ${off}. Run git init, commit once and approve again.`;
}

const UNION = 'runs/reviews.jsonl merge=union';
const NO_EOL_CHANGE = ['runs/roles-applied.jsonl -text', 'runs/outside-reviews.jsonl -text', 'reviews/phase-*-*.*.md -text'];

export function addUnionMerge(root) {
  ensureLine(ppPath(root, '.gitattributes'), UNION);
  ensureLine(ppPath(root, '.gitattributes'), NO_EOL_CHANGE[0]);
  if (outsideInUse(root)) for (const line of NO_EOL_CHANGE.slice(1)) ensureLine(ppPath(root, '.gitattributes'), line);
  ensureLine(ppPath(root, '.gitignore'), 'cache/');
  ensureLine(ppPath(root, '.gitignore'), 'proof/');
}

function requireReview(root, phase, kind) {
  const text = readText(reviewFile(root, phase, kind));
  const v = parseVerdict(text);
  if (!v.pass) refuse(`${kind} review for phase ${phase}: ${v.reason} (.phaseproof/reviews/phase-${phase}-${kind}.md)`);
  return text;
}

function requireFirst(root, phase, kind, text, approval = null) {
  if (!strictFirst(root, kind)) return null;
  const found = firstReview(root, { phase, kind }, { text, approval });
  if (!found.ok) refuse(`${kind} review for phase ${phase}: ${found.why} (.phaseproof/reviews/phase-${phase}-${kind}.md)`);
  return found;
}

function requireHosts(root, approval = null) {
  const problems = hostProblems(root);
  if (problems.length) refuse(problems[0]);
  const missing = (Array.isArray(approval?.hosts) ? approval.hosts : []).filter((h) => !installedHosts(root).includes(h));
  if (missing.length) refuse(`phase was approved with ${missing.join(', ')} installed, but .phaseproof/approvals/hosts.json no longer lists it. The owner runs phaseproof install ${missing[0]}, then approves again`);
}

export function checkResults(root, phase) {
  const commands = [...loadConfig(root).checks, ...gateRuns(root, phase)];
  if (!commands.length) refuse('no checks configured. Add commands to "checks" in .phaseproof/config.json, or to **Gate runs:** in the phase scope');
  const results = runChecks(root, commands);
  const approval = readJson(approvalFile(root, phase), null);
  const base = approval?.base ?? approval?.head ?? null;
  const fingerprint = base ? codeFingerprint(root, base) : null;
  writeJson(runFile(root, phase), { phase, ranAt: new Date().toISOString(), head: gitHead(root), results, ...(fingerprint ? { base, fingerprint } : {}) });
  return results;
}

const indent = (text) => text.split('\n').map((line) => `      ${line}`).join('\n');
export const describe = (results) =>
  results.map((r) => `  ${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.cmd} (${r.ms} ms)${r.code !== 0 && r.tail ? `\n${indent(r.tail)}` : ''}`).join('\n');

export function approvePhase(root, current, args, out) {
  const unknown = args.filter((a) => a.startsWith('--') && !['--quick', '--new-base'].includes(a));
  if (unknown.length) refuse(`unknown option ${unknown.join(', ')}. Options: --quick, --new-base`);
  const phase = padPhase(args.find((a) => !a.startsWith('--')) ?? current);
  if (phase !== current) refuse(`current phase is ${current}, not ${phase}`);
  const dir = requireOneFolder(root, phase);
  if (!dir || !existsSync(join(dir, 'scope.md'))) refuse(`write phases/phase-${phase}-<name>/scope.md first`);
  const previous = readJson(approvalFile(root, phase), null);
  const existingDocs = readText(reviewFile(root, phase, 'docs'));
  const quick = args.includes('--quick');
  requireHosts(root);
  const docsText = quick ? existingDocs : requireReview(root, phase, 'docs');
  if (!quick) requireFirst(root, phase, 'docs', docsText);
  const docs = docsText ? sha256(docsText) : null;
  if (existsSync(join(dir, 'screens.md'))) requireReview(root, phase, 'design');
  const locked = requireLockable(root, phase);
  const proof = proofFor(root, phase);
  const roles = loadRoles(root);
  if (roles.problems.length) refuse(`${roles.problems[0].key} ${roles.problems[0].message} (.phaseproof/config.json)`);
  const outside = roles.outside;
  const refused = outside.find((o) => o.required && allowState(root, loadProviders(root).providers[o.provider], o.provider) !== 'allowed');
  if (refused) refuse(`required outside reviewer ${refused.provider} is not allowed. The owner runs /phaseproof:allow ${refused.provider} first`);
  const docsOutside = outside.filter((o) => o.role === 'doc-reviewer');
  if (!quick && docsOutside.length) {
    const judged = judgeOutside(root, { phase, kind: 'docs', fingerprint: scopeHash(root, phase) }, docsOutside);
    if (judged.failures.length) refuse(judged.failures[0]);
  }
  const scope = scopeHash(root, phase);
  if (!quick && previous?.scopeHash && !scopeMatches(root, phase, previous.scopeHash) && previous.docsReview === docs) {
    refuse(`phase ${phase} scope changed since the last approval. Get a fresh docs review first.`);
  }
  const head = gitHead(root);
  const base = args.includes('--new-base') ? head : (previous?.base ?? previous?.head ?? head);
  addUnionMerge(root);
  writeJson(approvalFile(root, phase), { phase, approvedAt: new Date().toISOString(), head, base, size: quick ? 'quick' : 'full', scopeHash: scope, docsReview: docs, configHash: configHash(root), ...(roles.present ? { roles: roles.table.map(({ role, model, effort }) => ({ role, model, effort })), ...appliedState(root) } : {}), ...(outside.length ? { outside } : {}), locked: lockedDigests(root, phase), ...(proof ? { proof: { files: proof.files, docker: proof.docker } } : {}), ...(installedHosts(root).length ? { hosts: installedHosts(root) } : {}) });
  const unblocked = existsSync(blockFile(root, phase));
  if (unblocked) rmSync(blockFile(root, phase));
  const notes = [];
  const noGit = gitNote(root);
  if (noGit) notes.push(noGit);
  if (quick) notes.push(existingDocs && !parseVerdict(existingDocs).pass ? 'Approved as quick even though its docs review failed.' : 'Approved as quick: no docs review.');
  if (removalAllowance(root, phase)) notes.push(`The scope allows removing tests: ${removalAllowance(root, phase)}.`);
  if (locked.length) notes.push(`Locked tests, closed to edits until the gate: ${listed(locked)}.`);
  const dropped = Object.keys(previous?.locked && typeof previous.locked === 'object' ? previous.locked : {}).filter((p) => !locked.includes(p));
  if (dropped.length) notes.push(`No longer locked: ${listed(dropped)}.`);
  if (roles.present) {
    const changed = differsFromDefaults(roles.table);
    notes.push(changed.length ? `Roles signed: ${changed.map(describeRole).join(', ')}; the others are at their defaults.` : 'Roles signed: all seven at their defaults.');
    if (!quick) {
      const used = appliedFor(root, 'doc-reviewer', phase);
      const signed = roles.table.find((r) => r.role === 'doc-reviewer');
      if (!used) notes.push('No doc-reviewer start was recorded for this phase, so the model behind the docs review is not known.');
      else if (used.model === signed.model && used.effort === signed.effort) notes.push(`The last recorded doc-reviewer start used ${used.model}/${used.effort}, the one being signed.`);
      else notes.push(`Warning: the last recorded doc-reviewer start used ${used.model}/${used.effort}, but doc-reviewer is being signed as ${signed.model}/${signed.effort}.`);
    }
    const signedNow = outside.filter((o) => !quick || o.role !== 'doc-reviewer');
    if (signedNow.length) notes.push(`Outside reviewers signed: ${signedNow.map((o) => describeOutside(root, o)).join('; ')}.`);
    if (quick && docsOutside.length) notes.push(`Skipped, because this is a quick approval with no docs review: ${docsOutside.map((o) => `${o.provider}${o.required ? ' (required)' : ''}`).join(', ')} as outside doc reviewer.`);
    const weak = weakReviewerNote(roles.table);
    if (weak) notes.push(`Warning: ${weak}`);
  }
  const { checks, docPaths } = loadConfig(root);
  const runs = gateRuns(root, phase);
  notes.push(checks.length ? `The gate will run: ${checks.join(' ; ')}.` : runs.length ? 'No project checks are configured.' : 'No checks are configured, so the gate cannot pass until .phaseproof/config.json has some.');
  if (runs.length) notes.push(`For this phase it also runs: ${runs.map((c, i) => `(${i + 1}) ${c}`).join(' ')}.`);
  const budget = scopeBudget(root, phase);
  const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (budget) notes.push(`Budget: ${[budget.lines !== null ? count(budget.lines, 'line') : null, budget.files !== null ? count(budget.files, 'file') : null].filter(Boolean).join(', ')} of code.`);
  if (JSON.stringify(docPaths) !== JSON.stringify(DEFAULT_CONFIG.docPaths)) notes.push(`Always writable as docs: ${docPaths.filter(usableDocPath).join(', ') || 'Markdown files only'}.`);
  out(`phase ${phase} approved. Code is open for this phase.${unblocked ? ' Block cleared.' : ''}${notes.length ? ` ${notes.join(' ')}` : ''}`);
  if (proof) {
    const d = proof.docker;
    out([`Proof required. Signed ${Object.keys(proof.files).length} files under sim/. They are closed to edits now; a change by any route closes code until you approve again.`, ...(proof.lines.length ? ['What the overlay does to each service:', ...proof.lines] : []), d ? `docker: ${d.path}, endpoint ${d.endpoint ?? 'unknown'}, daemon ${String(d.daemonId).slice(0, 12)}. sim run uses this program and refuses any other daemon.` : 'Docker was not found or is not answering, so no docker program is recorded. sim run refuses until you approve again with Docker running.'].join('\n'));
  }
}

export function gatePhase(root, current, args, out) {
  const phase = padPhase(args[0] ?? current);
  requireHosts(root);
  if (!existsSync(approvalFile(root, phase))) refuse(`phase ${phase} was never approved`);
  requireOneFolder(root, phase);
  if (existsSync(blockFile(root, phase))) refuse(`phase ${phase} is blocked. The owner has to approve it again first`);
  if (scopeChanged(root, phase)) {
    const locked = changedLocked(root, phase);
    const sim = changedSim(root, phase);
    refuse(locked.length ? `locked test ${listed(locked)} changed since phase ${phase} was approved. The owner restores it, or approves again` : sim.length ? `${listed(sim)} under sim/ changed since phase ${phase} was approved with proof required. The owner looks at the change and approves again` : `phase ${phase} scope changed since approval (scope.md, tasks.md, screens.md or the list of locked tests). Review it and approve again`);
  }
  if (configChanged(root, phase)) refuse(`the ${configWhat(root)} in .phaseproof/config.json changed since phase ${phase} was approved. The owner approves again`);
  const approval = (readJson(approvalFile(root, phase), {}) ?? {});
  requireHosts(root, approval);
  const rolesNow = loadRoles(root);
  if (rolesNow.problems.length) refuse(`${rolesNow.problems[0].key} ${rolesNow.problems[0].message} (.phaseproof/config.json)`);
  const unsigned = unsignedStart(root, phase, approval);
  if (unsigned) refuse(`${unsigned}. The owner approves again, then the review is made again`);
  const docs = approval.size === 'quick' ? readText(reviewFile(root, phase, 'docs')) : requireReview(root, phase, 'docs');
  if (approval.size !== 'quick') requireFirst(root, phase, 'docs', docs, approval);
  const code = requireReview(root, phase, 'code');
  const first = requireFirst(root, phase, 'code', code, approval);
  // Before the code review comparison, so an edit after the proof run is named as that.
  const proven = proofRequired(root, phase) ? judgeProof(root, phase) : null;
  if (proven && proven.state !== 'passed') refuse(proven.why);
  const drift = reviewDrift(root, phase, { approval, reviewText: code });
  if (drift.unknown) refuse(`code could not be compared with the code review: ${drift.unknown}`);
  if (first?.stale && !drift.changed.length && !drift.fresh.length) refuse(`${first.stale}`);
  if (first?.via === 'fetched' && drift.skipped) refuse(`code review for phase ${phase}: the record of what the fetched review saw is missing or damaged, so the code cannot be compared with it. The owner allows the provider again (phaseproof allow ${firstReviewer(root, 'code')?.provider ?? '<provider>'}), and then the review is run again: phaseproof review code`);
  if (drift.changed.length) {
    refuse(`code changed after the code review was saved: ${listed(drift.changed)}. Review the current code again. If a check, formatter or build wrote these files, commit or gitignore that output before the review`);
  }
  const signed = (approval.outside ?? []).filter((o) => o.role === 'code-reviewer');
  const outsideJudged = signed.length ? judgeOutside(root, { phase, kind: 'code', fingerprint: fingerprintOf(root, phase, { kind: 'code', base: approval.base ?? approval.head ?? null }) }, signed) : { failures: [], warnings: [] };
  if (outsideJudged.failures.length) refuse(outsideJudged.failures.join('\n'));
  let judged = null;
  try {
    const fp = codeFingerprint(root, approval.base ?? approval.head ?? null);
    if (fp) judged = judgeFacts(root, [...Object.keys(fp.tracked), ...Object.keys(fp.untracked)], code);
  } catch {}
  const where = (facts) => listed(facts.map((f) => `${f.source}:${f.line}`));
  const broken = brokenRulings(code);
  if (broken.length) {
    const named = judged?.broken.length ? where(judged.broken) : broken.map((id) => `[${id}]`).join(', ');
    refuse(`the code review says bound fact ${named} is broken. Fix the code, or, if the scope meant to change that rule, update the fact; then get a new code review`);
  }
  const tests = testWarnings(root, phase, approval);
  const over = overBudget(scopeBudget(root, phase), measure(root, approval.base ?? approval.head ?? null));
  const changed = proven?.record.changed ?? [];
  const warnings = [
    ...(changed.length ? [`scenarios changed as listed under **Changes behaviour:** (${listed(changed)}). Read the proof report before trusting this gate: .phaseproof/proof/phase-${phase}/index.html`] : []),
    ...(drift.warning ? [drift.warning] : []),
    ...outsideJudged.warnings,
    ...drift.fresh.slice(0, 10).map((f) => `untracked file that appeared after the code review: ${f}`),
    ...(drift.fresh.length > 10 ? [`and ${drift.fresh.length - 10} more untracked files that appeared after the code review`] : []),
    ...(over ? [`this phase changed ${over}. Split the rest into the next phase, or the owner raises the budget and approves again`] : []),
    ...(judged?.outdated.length ? [`the code review says bound fact ${where(judged.outdated)} is outdated. Update it in its file`] : []),
    ...(judged?.unruled.length ? [`the code review did not rule on bound fact ${where(judged.unruled)}, which covers the changed code, so it is not marked checked`] : []),
    ...tests,
  ];
  const results = checkResults(root, phase);
  out(describe(results));
  if (warnings.length) out(`check before trusting this gate (warnings, the gate does not block on them):\n  ${warnings.join('\n  ')}`);
  if (!allPassed(results)) refuse('checks failing, gate stays open');
  // A check can rewrite code, so a phase that needs proof is judged again on what the checks left.
  if (proven) {
    const wrote = 'A check changed the code while the gate ran: git has to ignore what it writes (and stop tracking it if it is tracked), or the check has to stop writing it';
    const after = judgeProof(root, phase);
    if (after.state !== 'passed') refuse(`${after.why}. ${wrote}`);
    const later = reviewDrift(root, phase, { approval, reviewText: code });
    if (later.unknown) refuse(`code could not be compared with the code review: ${later.unknown}`);
    if (later.changed.length) refuse(`code changed after the code review was saved: ${listed(later.changed)}. ${wrote}, then review again`);
    if (signed.length) {
      const again = judgeOutside(root, { phase, kind: 'code', fingerprint: fingerprintOf(root, phase, { kind: 'code', base: approval.base ?? approval.head ?? null }) }, signed);
      if (again.failures.length) refuse(`${again.failures.join('\n')}\n${wrote}, then review again`);
    }
  }
  writeJson(gateFile(root, phase), {
    phase,
    passedAt: new Date().toISOString(),
    head: gitHead(root),
    checks: results.map(({ cmd, code: c, ms }) => ({ cmd, code: c, ms })),
    reviews: { docs: docs ? sha256(docs) : null, code: sha256(code) },
    warnings,
    testWarnings: tests,
  });
  let checked = 0;
  try {
    checked = confirmFacts(root, phase, judged?.holds ?? []);
  } catch {}
  if (checked) out(`${checked} bound fact${checked === 1 ? '' : 's'} checked at this gate`);
  out(`phase ${phase} gate: PASS`);
}
