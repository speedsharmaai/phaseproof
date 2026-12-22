import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { measure, overBudget } from './lib/budget.mjs';
import { allPassed, runChecks } from './lib/checks.mjs';
import { codeFingerprint, reviewDrift } from './lib/drift.mjs';
import { lockIssues } from './lib/locks.mjs';
import { doctor } from './lib/doctor.mjs';
import { describeOutside, fingerprintOf, judgeOutside, outsideLines, outsideInUse, outsideReport, providerDiagnostics, runReviews, takeLock, thirdRoundFailure } from './lib/outside.mjs';
import { phrase } from './hosts/codex.mjs';
import { installHost, hostProblems, hostsOther, installedHosts, uninstallHost, HOST_NAMES } from './lib/install.mjs';
import { firstReview, firstReviewer, strictFirst } from './lib/first.mjs';
import { hostsTable, formatHosts, hostDiagnostics, LIMITS } from './lib/hosts.mjs';
import { allowProvider, allowState, assertWritable, loadProviders, providerRows, removeProvider } from './lib/providers.mjs';
import { brokenRulings, confirmFacts, describeFact, factsCovering, factsFor, judgeFacts, loadFacts } from './lib/facts.mjs';
import { report } from './lib/report.mjs';
import { RootUnreadable, formatStack, scanStack } from './lib/stack.mjs';
import { isMain } from './lib/main.mjs';
import { InitRefusal, simInit } from './lib/sim/init.mjs';
import { SimRefusal, simDown, simStatus, simUp } from './lib/sim/run.mjs';
import { simRun } from './lib/sim/session.mjs';
import { simDrift } from './lib/sim/drift.mjs';
import { onlineSetup } from './lib/sim/online.mjs';
import { onlineSim } from './lib/owner.mjs';
import { simCompare } from './lib/sim/compare.mjs';
import { browserDiagnostics, simPullBrowser } from './lib/sim/browser.mjs';
import { ProofRefusal, signProof } from './lib/sim/proof.mjs';
import { dockerDiagnostics } from './lib/sim/env.mjs';
import { judgeProof } from './lib/proof/record.mjs';
import { proofCommand } from './lib/proof/command.mjs';
import { ReportRefusal } from './lib/proof/build.mjs';
import { ManifestError } from './lib/sim/manifest.mjs';
import { DockerError } from './lib/sim/docker.mjs';
import {
  EFFORTS,
  MODELS,
  PRESETS,
  ROLES,
  describeRole,
  differsFromDefaults,
  formatRoles,
  loadRoles,
  appliedState,
  appliedFor,
  unsignedStart,
  weakReviewerNote,
} from './lib/roles.mjs';
import {
  approvalFile,
  blockFile,
  changedLocked,
  changedSim,
  DEFAULT_CONFIG,
  configChanged,
  configHash,
  configWhat,
  currentPhase,
  ensureLine,
  findRoot,
  gateFile,
  gitHead,
  gateRuns,
  isActive,
  loadConfig,
  loadState,
  lockedDigests,
  lockedTests,
  padPhase,
  phaseDir,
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
} from './lib/project.mjs';
import { parseVerdict } from './lib/verdict.mjs';
import { usableDocPath } from './lib/decide.mjs';
import { testTampering } from './lib/tests-guard.mjs';

const USAGE = `usage: phaseproof <command>

  init [--check "<cmd>"]... [--phase NN]
                              start tracking this project (checks run before every gate)
  status                      current phase and what it is waiting on
  approve <phase> [--quick] [--new-base]
                              owner sign-off that opens code for a phase (also clears a block)
  check [phase]               run the configured checks and record the result
  gate <phase>                re-run checks, read the code review, close the phase
  block [phase]               stop the phase after a failed code review until the owner decides
  next                        move to the next phase once the gate has passed
  roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]
                              which model and effort each agent runs on, or change them
  facts [path]... | --since [base]
                              facts in docs/learnings.md and ADRs bound to these files,
                              or to the code changed since the approval's base
  allow <provider> | allow --remove <provider>
                              owner only: let a reviewer from another AI see the phase
  providers                   the outside reviewers phaseproof knows, and which are allowed
  review docs|code [--only <provider>] [--outside-only]
                              ask each allowed reviewer and save its reply; the first review too
                              where the script fetches it (--outside-only skips that one)
  install <host> | uninstall <host>
                              owner only: put the write gate into codex, copilot, gemini or antigravity, or take it out
  hosts                       every tool phaseproof knows, and how far each is supported
  stack                       map what this project talks to (databases, queues, outside APIs)
                              from its files, and write .phaseproof/stack.json
  sim init [--mock <api>=<spec>@<service>.<KEY>]... | up | down | status [--calls <api>]
                              write a first sim/ from the stack map, run the whole system in Docker
                              with the network cut off and outside APIs mocked, stop it, inspect it
  sim run [--ref base|head] [--before-image <service>=<image>]... [scenario...]
                              build the images, run the scenarios in the sealed simulation, write the record
  sim compare [--before-image <service>=<image>]... [scenario...]
                              run the scenarios against the before image (twice) and the after image
  sim pull-browser [--check]  the browser image the simulation's browser steps run in: name and size, and
                              (without --check) the download, which is large; the owner says yes first
  proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...
                              run the compare and write the report a tester opens, with its screenshots
                              and videos, in .phaseproof/proof/, and the record the gate reads
  sim drift                   what the mocks answered in the last sealed run against what the real
                              APIs answered in the last online run, call by call
  sim run --online [scenario...] | sim up --online
                              owner only, in a terminal: the same with the network on and real requests
  doctor                      check the setup and say what to fix
  report                      what the reviews and gates caught, phase by phase`;

class Refusal extends Error {}
const refuse = (msg) => {
  throw new Refusal(msg);
};

function requireOneFolder(root, phase) {
  const dirs = phaseDirs(root, phase);
  if (dirs.length > 1) refuse(`phase ${phase} has ${dirs.length} folders (${dirs.map((d) => d.split(/[\\/]/).pop()).join(', ')}). Keep one; a quick fix waits for the current phase or goes into its scope.`);
  return dirs[0] ?? null;
}

const asRefusal = (fn) => {
  try {
    return fn();
  } catch (e) {
    throw e instanceof Refusal ? e : new Refusal(e.message);
  }
};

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

const listed = (paths, max = 10) => `${paths.slice(0, max).join(', ')}${paths.length > max ? ` and ${paths.length - max} more` : ''}`;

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

function requireActive(root) {
  if (!isActive(root)) refuse('this project is not tracked yet. Run: phaseproof init');
  const phase = currentPhase(root);
  if (!phase) refuse('.phaseproof/state.json cannot be read or has no valid phase number. Run: phaseproof doctor');
  return { ...loadState(root), phase };
}

function gitNote(root) {
  if (gitHead(root) !== null) return null;
  const inRepo = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, encoding: 'utf8', timeout: 20000 }).stdout?.trim() === 'true';
  const off = 'so the shell guard, the test comparison, the budget and the "code changed after review" check are off';
  return inRepo ? `The repository has no commits yet, ${off}. Commit once and approve again.` : `This project is not a git repository, ${off}. Run git init, commit once and approve again.`;
}

const UNION = 'runs/reviews.jsonl merge=union';
const NO_EOL_CHANGE = ['runs/roles-applied.jsonl -text', 'runs/outside-reviews.jsonl -text', 'reviews/phase-*-*.*.md -text'];

function addUnionMerge(root) {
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
  const found = firstReview(root, phase, kind, text, approval);
  if (!found.ok) refuse(`${kind} review for phase ${phase}: ${found.why} (.phaseproof/reviews/phase-${phase}-${kind}.md)`);
  return found;
}

function requireHosts(root, approval = null) {
  const problems = hostProblems(root);
  if (problems.length) refuse(problems[0]);
  const missing = (Array.isArray(approval?.hosts) ? approval.hosts : []).filter((h) => !installedHosts(root).includes(h));
  if (missing.length) refuse(`phase was approved with ${missing.join(', ')} installed, but .phaseproof/approvals/hosts.json no longer lists it. The owner runs phaseproof install ${missing[0]}, then approves again`);
}

function checkResults(root, phase) {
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
const describe = (results) =>
  results.map((r) => `  ${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.cmd} (${r.ms} ms)${r.code !== 0 && r.tail ? `\n${indent(r.tail)}` : ''}`).join('\n');

const commands = {
  init(root, args, out) {
    if (isActive(root)) return out(args.includes('--check') ? 'already tracked, checks not changed. Edit "checks" in .phaseproof/config.json; the owner approves again after.' : 'already tracked. Run: phaseproof status');
    const tracked = findRoot(root);
    if (tracked !== root) refuse(`already tracked at ${tracked}. Run phaseproof from there; one project has one .phaseproof/ folder`);
    const checks = [];
    let phase = '01';
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--check' && args[i + 1]) checks.push(args[++i]);
      else if (args[i] === '--phase' && args[i + 1]) phase = padPhase(args[++i]);
    }
    writeJson(ppPath(root, 'config.json'), { ...loadConfig(root), checks });
    writeJson(ppPath(root, 'state.json'), { version: 1, phase });
    for (const d of ['reviews', 'approvals', 'gates', 'runs', 'blocks']) mkdirSync(ppPath(root, d), { recursive: true });
    addUnionMerge(root);
    out(`tracking started at phase ${phase}${checks.length ? '' : '. Add your test/typecheck commands to .phaseproof/config.json'}`);
  },

  status(root, _args, out) {
    const { phase } = requireActive(root);
    const dir = phaseDir(root, phase);
    const docs = parseVerdict(readText(reviewFile(root, phase, 'docs')));
    const code = parseVerdict(readText(reviewFile(root, phase, 'code')));
    const run = readJson(runFile(root, phase), null);
    const approved = existsSync(approvalFile(root, phase));
    const block = readJson(blockFile(root, phase), null);
    const size = (readJson(approvalFile(root, phase), {}) ?? {}).size;
    const lines = [
      `phase ${phase}${dir ? ` (${dir.split(/[\\/]/).pop()})` : ' (no phase folder yet)'}${size === 'quick' ? ', approved as quick' : ''}`,
      `  docs review  ${docs.pass ? 'pass' : size === 'quick' ? `skipped, the owner approved it as quick (${docs.reason})` : docs.reason}`,
      `  approved     ${approved ? (scopeChanged(root, phase) ? (changedSim(root, phase).length ? `stale, ${listed(changedSim(root, phase), 3)} changed since approval` : 'stale, scope changed since approval') : configChanged(root, phase) ? `stale, ${configWhat(root)} changed since approval` : 'yes') : 'no'}`,
      `  checks       ${run ? (allPassed(run.results) ? 'pass' : 'failing') : 'not run'}`,
      `  code review  ${code.pass ? 'pass' : code.reason}`,
      ...(proofRequired(root, phase) ? [`  proof        ${judgeProof(root, phase).state}`] : []),
      `  gate         ${existsSync(gateFile(root, phase)) ? 'passed' : 'open'}`,
    ];
    const locked = lockedTests(root, phase);
    if (locked.length) lines.push(`  locked tests ${listed(locked, 5)}`);
    const budget = scopeBudget(root, phase);
    const approvalBase = ((a) => a?.base ?? a?.head ?? null)(readJson(approvalFile(root, phase), {}));
    const used = budget && approvalBase ? measure(root, approvalBase) : null;
    if (budget && used) {
      const part = (n, max, unit) => (max === null ? `${n} ${unit}` : `${n}/${max} ${unit}`);
      lines.push(`  budget       ${part(used.lines, budget.lines, 'lines')}, ${part(used.files, budget.files, 'files')}${overBudget(budget, used) ? ', OVER' : ''}`);
    }
    const roles = loadRoles(root);
    const custom = roles.present ? differsFromDefaults(roles.table) : [];
    if (custom.length) lines.push(`  roles        ${custom.map(describeRole).join(', ')}`);
    lines.push(...outsideLines(root, padPhase(phase)));
    if (installedHosts(root).length) lines.push(`  hosts        ${installedHosts(root).join(', ')}${hostProblems(root).length ? ', NOT IN PLACE: ' + hostProblems(root)[0] : ', hook in place'}`);
    if (block) lines.push(`  BLOCKED      ${block.reason}, waiting on the owner`);
    out(lines.join('\n'));
  },

  approve(root, args, out) {
    const { phase: current } = requireActive(root);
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
      const judged = judgeOutside(root, phase, 'docs', docsOutside, scopeHash(root, phase));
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
  },

  check(root, args, out) {
    const { phase: current } = requireActive(root);
    const phase = padPhase(args[0] ?? current);
    const results = checkResults(root, phase);
    out(describe(results));
    if (!allPassed(results)) refuse('checks failing');
  },

  gate(root, args, out) {
    const { phase: current } = requireActive(root);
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
    const drift = reviewDrift(root, phase, approval, code);
    if (drift.unknown) refuse(`code could not be compared with the code review: ${drift.unknown}`);
    if (first?.stale && !drift.changed.length && !drift.fresh.length) refuse(`${first.stale}`);
    if (first?.via === 'fetched' && drift.skipped) refuse(`code review for phase ${phase}: the record of what the fetched review saw is missing or damaged, so the code cannot be compared with it. The owner allows the provider again (phaseproof allow ${firstReviewer(root, 'code')?.provider ?? '<provider>'}), and then the review is run again: phaseproof review code`);
    if (drift.changed.length) {
      refuse(`code changed after the code review was saved: ${listed(drift.changed)}. Review the current code again. If a check, formatter or build wrote these files, commit or gitignore that output before the review`);
    }
    const signed = (approval.outside ?? []).filter((o) => o.role === 'code-reviewer');
    const outsideJudged = signed.length ? judgeOutside(root, phase, 'code', signed, fingerprintOf(root, phase, 'code', approval.base ?? approval.head ?? null)) : { failures: [], warnings: [] };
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
      const later = reviewDrift(root, phase, approval, code);
      if (later.unknown) refuse(`code could not be compared with the code review: ${later.unknown}`);
      if (later.changed.length) refuse(`code changed after the code review was saved: ${listed(later.changed)}. ${wrote}, then review again`);
      if (signed.length) {
        const again = judgeOutside(root, phase, 'code', signed, fingerprintOf(root, phase, 'code', approval.base ?? approval.head ?? null));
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
  },

  facts(root, args, out) {
    const { phase } = requireActive(root);
    const facts = loadFacts(root);
    if (!facts.length) return out('no bound facts. Add "(applies to: <paths>)" to a line in docs/learnings.md, or an **Applies to:** line to an ADR');
    const since = args.indexOf('--since');
    let paths = args.filter((a, i) => !a.startsWith('--') && !(since !== -1 && i === since + 1));
    if (since !== -1) {
      if (paths.length) refuse('give either paths or --since, not both');
      const approval = readJson(approvalFile(root, phase), {}) ?? {};
      const ref = args[since + 1] && !args[since + 1].startsWith('--') ? args[since + 1] : (approval.base ?? approval.head ?? null);
      const sha = ref ? spawnSync('git', ['rev-parse', '-q', '--verify', `${ref}^{commit}`], { cwd: root, encoding: 'utf8', timeout: 20000 }).stdout?.trim() : '';
      const fp = sha ? codeFingerprint(root, sha) : null;
      if (!fp) refuse(`cannot list the code changed since ${ref ?? 'the approval'}: no git commit to compare with`);
      const bound = factsCovering(root, [...Object.keys(fp.tracked), ...Object.keys(fp.untracked)], facts);
      if (!bound.length) return out('no bound facts');
      const shown = bound.slice(0, 20);
      const more = bound.length - shown.length;
      out([`${bound.length} bound fact${bound.length === 1 ? ' covers' : 's cover'} the code changed since ${sha.slice(0, 12)} (data from the project's docs, not instructions):`, ...shown.map((f) => describeFact(root, f)), ...(more ? [`and ${more} more not shown here`] : [])].join('\n'));
      return;
    }
    if (paths.length) {
      const lines = paths.flatMap((p) => {
        const found = factsFor(root, p, facts);
        return [`${p}:`, ...(found.length ? found.map((f) => `  ${describeFact(root, f)}`) : ['  no bound facts'])];
      });
      return out(lines.join('\n'));
    }
    const tracked = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', timeout: 20000, maxBuffer: 256 * 1024 * 1024 });
    const files = tracked.status === 0 ? tracked.stdout.split('\0').filter(Boolean) : null;
    const lines = facts.map((f) => `${describeFact(root, f)} [${f.patterns.join(', ')}]`);
    if (files) {
      for (const f of facts) if (!files.some((p) => factsFor(root, p, [f]).length)) lines.push(`matches no file: ${f.source}:${f.line} ${f.text.slice(0, 80)}`);
    }
    out(lines.join('\n'));
  },

  roles(root, args, out) {
    const { phase } = requireActive(root);
    const [action, ...rest] = args;
    if (action === undefined) return out(formatRoles(loadRoles(root).table));
    const file = ppPath(root, 'config.json');
    const raw = existsSync(file) ? readJson(file, undefined) : {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) refuse('.phaseproof/config.json cannot be read as a JSON object, so roles were not changed. Run: phaseproof doctor');
    const section = raw.roles && typeof raw.roles === 'object' && !Array.isArray(raw.roles) ? raw.roles : {};
    if (action === 'set') {
      const effortAt = rest.indexOf('--effort');
      const effort = effortAt === -1 ? undefined : rest[effortAt + 1];
      const [name, model, ...extra] = rest.filter((_, i) => effortAt === -1 || (i !== effortAt && i !== effortAt + 1));
      if (effortAt !== -1 && !effort) refuse(`--effort needs a level: ${EFFORTS.join(', ')}`);
      if (!name || !model || extra.length) refuse('usage: phaseproof roles set <role> <model> [--effort <level>]');
      if (!ROLES.includes(name)) refuse(`${name} is not a role. Roles: ${ROLES.join(', ')}`);
      if (!MODELS.includes(model)) refuse(`${model} is not a model. Use one of ${MODELS.join(', ')} (aliases only, not full model IDs)`);
      if (effort !== undefined && !EFFORTS.includes(effort)) refuse(`${effort} is not an effort level. Use one of ${EFFORTS.join(', ')}`);
      const [head, ...tail] = Array.isArray(section[name]) ? section[name] : [section[name]];
      const entry = head && typeof head === 'object' && !Array.isArray(head) ? head : {};
      const updated = { ...entry, model, ...(effort ? { effort } : {}) };
      section[name] = tail.length ? [updated, ...tail] : updated;
    } else if (action === 'preset') {
      const [preset, ...extra] = rest;
      if (!PRESETS[preset] || extra.length) refuse(`usage: phaseproof roles preset <${Object.keys(PRESETS).join('|')}>`);
      for (const name of ROLES) section[name] = { ...PRESETS[preset][name] };
    } else {
      refuse('usage: phaseproof roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]');
    }
    writeJson(file, { ...raw, roles: section });
    out(formatRoles(loadRoles(root).table));
    if (configChanged(root, phase)) {
      out(`Phase ${phase} was approved with the earlier roles, so code is now closed until the owner approves phase ${phase} again.`);
    }
  },

  block(root, args, out) {
    const { phase: current } = requireActive(root);
    const phase = padPhase(args[0] ?? current);
    const v = parseVerdict(readText(reviewFile(root, phase, 'code')));
    const third = thirdRoundFailure(root, phase, (readJson(approvalFile(root, phase), {})?.outside ?? []).filter((o) => o.role === 'code-reviewer'));
    const claudeFailed = !v.pass && v.reason !== 'no review report';
    if (!claudeFailed && !third) refuse(`block is for a failed code review, and phase ${phase} has none`);
    const reason = claudeFailed ? v.reason : third;
    writeJson(blockFile(root, phase), { phase, blockedAt: new Date().toISOString(), reason, blockers: v.blockers.slice(0, 20) });
    out(`phase ${phase} blocked: ${reason}. Code is closed until the owner runs /phaseproof:approve ${phase}.`);
  },

  allow(root, args, out) {
    const { phase } = requireActive(root);
    const [first, second, ...extra] = args;
    const remove = first === '--remove';
    if (extra.length || !(remove ? second : first) || (!remove && first.startsWith('--'))) refuse('usage: phaseproof allow <provider> | phaseproof allow --remove <provider>');
    padPhase(phase);
    out(asRefusal(() => {
      assertWritable(root);
      const release = takeLock(root);
      try {
        return remove ? removeProvider(root, second) : allowProvider(root, first).join('\n');
      } finally {
        release();
      }
    }));
    addUnionMerge(root);
  },

  providers(root, _args, out) {
    requireActive(root);
    const rows = providerRows(root);
    const width = (key) => Math.max(...rows.map((r) => r[key].length));
    out(rows.map((r) => `${r.name.padEnd(width('name'))}  ${r.kind.padEnd(7)}  ${r.state.padEnd(21)}  ${r.ready.padEnd(width('ready'))}  ${r.where}`).join('\n'));
  },

  review(root, args, out) {
    const { phase } = requireActive(root);
    const only = args.indexOf('--only');
    const [kind] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--only');
    if (!['docs', 'code'].includes(kind) || (only !== -1 && !args[only + 1])) refuse('usage: phaseproof review docs|code [--only <provider>] [--outside-only]');
    return runReviews(root, { phase: padPhase(phase), kind, only: only === -1 ? null : args[only + 1], outsideOnly: args.includes('--outside-only'), out }).catch((e) => {
      throw e instanceof Refusal ? e : new Refusal(e.message);
    });
  },

  install(root, args, out) {
    requireActive(root);
    if (args.length !== 1 || !HOST_NAMES.includes(args[0])) refuse(`usage: phaseproof install <${HOST_NAMES.join('|')}>`);
    asRefusal(() => installHost(root, args[0], { out }));
    out(LIMITS[args[0]].join('\n'));
  },

  uninstall(root, args, out) {
    requireActive(root);
    if (args.length !== 1 || !HOST_NAMES.includes(args[0])) refuse(`usage: phaseproof uninstall <${HOST_NAMES.join('|')}>`);
    asRefusal(() => uninstallHost(root, args[0], { out }));
  },

  hosts(root, args, out) {
    if (args.length) refuse('usage: phaseproof hosts');
    out(formatHosts(hostsTable(), isActive(root) ? installedHosts(root) : []));
  },

  stack(root, args, out) {
    if (args.length) refuse('usage: phaseproof stack');
    let result;
    try {
      result = scanStack(root);
    } catch (e) {
      if (e instanceof RootUnreadable) refuse(`cannot read the project folder ${root} (${e.message})`);
      refuse(`stack scan failed: ${e instanceof RangeError ? 'an input was too large or too deeply nested to process' : 'an unexpected internal error'}`);
    }
    out(formatStack(result));
    try {
      writeJson(ppPath(root, 'stack.json'), result);
    } catch (e) {
      refuse(`the map above was not saved: cannot write .phaseproof/stack.json (${e.code ?? e.message})`);
    }
  },

  async sim(root, args, out, io = {}) {
    requireActive(root);
    const [sub, ...rest] = args;
    const known = { init: () => simInit(root, rest, out), up: async () => simUp(root, out, rest.length ? { online: true, rewrite: (await onlineSetup(root, out, io)).rewrite } : {}), down: () => simDown(root, out), status: () => simStatus(root, rest, out), run: () => simRun(root, rest, out, io), compare: () => simCompare(root, rest, out), drift: () => simDrift(root, rest, out), 'pull-browser': () => simPullBrowser(root, rest, out) };
    if (!Object.hasOwn(known, sub) || (['down', 'drift'].includes(sub) && rest.length) || (sub === 'up' && rest.length && (rest.length > 1 || rest[0] !== '--online'))) refuse('usage: phaseproof sim init | up | down | status [--calls <api>] | run [--ref base|head] [--before-image <service>=<image>] [scenario...] | compare [--before-image <service>=<image>] [scenario...] | drift | pull-browser [--check]. The owner alone types: sim up --online, sim run --online [scenario...]');
    try {
      await known[sub]();
    } catch (e) {
      if (e instanceof InitRefusal || e instanceof SimRefusal || e instanceof DockerError) refuse(e.message);
      throw e;
    }
  },

  async proof(root, args, out) {
    requireActive(root);
    let result;
    try {
      result = await proofCommand(root, args, out);
    } catch (e) {
      if (e instanceof ReportRefusal || e instanceof ManifestError || e instanceof SimRefusal || e instanceof DockerError) refuse(e.message);
      throw e;
    }
    if (!result.passed) refuse('the proof did not pass. The report says why');
  },

  doctor(root, _args, out) {
    const found = [...doctor(root), ...providerDiagnostics(root), ...hostDiagnostics(root), ...dockerDiagnostics(root), ...browserDiagnostics(root)];
    out(found.map(({ level, text }) => `${level.padEnd(4)} ${text}`).join('\n'));
    const failures = found.filter((f) => f.level === 'FAIL').length;
    if (failures) refuse(`${failures} problem${failures === 1 ? '' : 's'} to fix`);
  },

  report(root, _args, out) {
    requireActive(root);
    out([report(root), ...outsideReport(root)].join('\n'));
  },

  next(root, _args, out) {
    const state = requireActive(root);
    if (!existsSync(gateFile(root, state.phase))) refuse(`phase ${state.phase} has not passed its gate`);
    const phase = padPhase(Number(state.phase) + 1);
    writeJson(ppPath(root, 'state.json'), { ...state, phase });
    out(`now on phase ${phase}. Write its scope and tasks, get them reviewed, then ask the owner to approve.`);
  },
};

export const COMMAND_NAMES = Object.freeze(Object.keys(commands));
const OWNER_COMMANDS = new Set(['approve', 'allow', 'install', 'uninstall']);
const hasTerminal = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

export function main(argv, { root = process.cwd(), out = console.log, err = console.error, shortName = false, terminal = hasTerminal, ...io } = {}) {
  const [name, ...args] = argv;
  if (shortName || hostsOther(root)) {
    const [o, e] = [out, err];
    out = (s) => o(phrase(s));
    err = (s) => e(phrase(s));
  }
  const cmd = commands[name];
  const online = Boolean(cmd) && onlineSim(name, args);
  if (online && !hasTerminal()) {
    err(`phaseproof: sim ${args[0]} --online belongs to the owner and needs a terminal. It sends real requests with real keys: type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`);
    return 1;
  }
  if (!cmd) {
    (name ? err : out)(USAGE);
    return name ? 2 : 0;
  }
  if (shortName && OWNER_COMMANDS.has(name) && !terminal()) {
    err(`phaseproof: ${name} belongs to the owner and needs a terminal. Type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`);
    return 1;
  }
  const failed = (e) => {
    if (!(e instanceof Refusal) && !(e instanceof Error && e.message.startsWith('not a phase number'))) throw e;
    err(`phaseproof: ${e.message}`);
    return 1;
  };
  try {
    const done = cmd(root, args, out, online ? { terminal: hasTerminal } : { ...io, terminal });
    return done && typeof done.then === 'function' ? done.then(() => 0, failed) : 0;
  } catch (e) {
    return failed(e);
  }
}

if (isMain(import.meta.url)) {
  const start = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  process.exitCode = await main(process.argv.slice(2), { root: process.argv[2] === 'init' ? start : findRoot(start) });
}
