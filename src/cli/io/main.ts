import { existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { allPassed, overBudget } from '../../gate/index.ts';
import { codeFingerprint, measure } from '../../gate/io/index.ts';
import { doctor } from '../../install/io/index';
import { phrase } from '../../hosts/index.ts';
import { installHost, hostProblems, uninstallHost } from '../../install/io/index';
import { hostsOther, installedHosts } from '../../phase/io/index.ts';
import { HOST_NAMES } from '../../phase/index.ts';
import { hostsTable, formatHosts, LIMITS } from '../../install/index';
import { hostDiagnostics } from '../../install/io/index';
import { allowProvider, assertWritable, providerRows, removeProvider } from '../../lib/providers.mjs';
import {
  describeFact,
  factsCovering,
  factsFor,
  loadFacts,
  outsideLines,
  outsideReport,
  providerDiagnostics,
  report,
  runReviews,
  takeLock,
  thirdRoundFailure,
} from '../../reviews/io/index.ts';
import { RootUnreadable, scanStack } from '../../stack/io/index.ts';
import { formatStack } from '../../stack/index.ts';
import { InitRefusal, simInit } from '../../lib/sim/init.mjs';
import { SimRefusal, simDown, simStatus, simUp } from '../../lib/sim/run.mjs';
import { runEnv, simRun } from '../../lib/sim/session.mjs';
import { simDrift } from '../../lib/sim/drift.mjs';
import { onlineSetup } from '../../lib/sim/online.mjs';
import { onlineSim } from '../../gate/index.ts';
import { simCompare } from '../../lib/sim/compare.mjs';
import { browserDiagnostics, simPullBrowser } from '../../lib/sim/browser.mjs';
import { dockerDiagnostics } from '../../lib/sim/env.mjs';
import { judgeProof, proofCommand } from '../../proof/io/index.ts';
import { ReportRefusal } from '../../proof/index.ts';
import { ManifestError } from '../../lib/sim/manifest.mjs';
import { DockerError } from '../../lib/sim/docker.mjs';
import { EFFORTS, MODELS, PRESETS, ROLES, describeRole, differsFromDefaults, formatRoles, loadRoles } from '../../lib/roles.mjs';
import {
  approvalFile,
  blockFile,
  changedSim,
  configChanged,
  configWhat,
  currentPhase,
  findRoot,
  gateFile,
  isActive,
  loadConfig,
  loadState,
  lockedTests,
  padPhase,
  phaseDir,
  proofRequired,
  ppPath,
  readJson,
  readText,
  reviewFile,
  runFile,
  scopeChanged,
  scopeBudget,
  writeJson,
} from '../../lib/project.mjs';
import { parseVerdict } from '../../reviews/index.ts';
import { Refusal, refuse, listed, describe } from '../../closing/index.ts';
import { addUnionMerge, approvePhase, checkResults, gatePhase } from '../../closing/io/index.ts';
import { signProof } from '../../lib/sim/proof.mjs';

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

const asRefusal = (fn) => {
  try {
    return fn();
  } catch (e) {
    throw e instanceof Refusal ? e : new Refusal(e.message);
  }
};

function requireActive(root) {
  if (!isActive(root)) refuse('this project is not tracked yet. Run: phaseproof init');
  const phase = currentPhase(root);
  if (!phase) refuse('.phaseproof/state.json cannot be read or has no valid phase number. Run: phaseproof doctor');
  return { ...loadState(root), phase };
}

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
    approvePhase({ root, current: requireActive(root).phase }, args, { hostProblems, signProof, out });
  },

  check(root, args, out) {
    const { phase: current } = requireActive(root);
    const phase = padPhase(args[0] ?? current);
    const results = checkResults(root, phase);
    out(describe(results));
    if (!allPassed(results)) refuse('checks failing');
  },

  gate(root, args, out) {
    gatePhase({ root, current: requireActive(root).phase }, args, { hostProblems, signProof, out });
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
    asRefusal(() => installHost(root, args[0], out));
    out(LIMITS[args[0]].join('\n'));
  },

  uninstall(root, args, out) {
    requireActive(root);
    if (args.length !== 1 || !HOST_NAMES.includes(args[0])) refuse(`usage: phaseproof uninstall <${HOST_NAMES.join('|')}>`);
    asRefusal(() => uninstallHost(root, args[0], out));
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
      result = await proofCommand(runEnv(root), args, out);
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
