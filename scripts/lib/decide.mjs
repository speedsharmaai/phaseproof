import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  approvalFile,
  blockFile,
  changedLocked,
  changedSim,
  configChanged,
  configWhat,
  currentPhase,
  DEFAULT_CONFIG,
  gateFile,
  inStateDir,
  isActive,
  linkedPath,
  loadConfig,
  lockedTests,
  readJson,
  samePath,
  scopeChanged,
  simZone,
  toProjectPath,
  writeTarget,
} from './project.mjs';
import { ownerAction, ownerSkill } from './owner.mjs';
import { ownerWord } from './words.mjs';
import { phrase } from '../hosts/codex.mjs';
import { firstClosed } from './first.mjs';
import { hookConfigFiles, hostsOther } from './install.mjs';
import { isTestFile } from './tests-guard.mjs';

export { toProjectPath };

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const PROTECTED_IN_BASH = /\.phaseproof[. ]*[\\/]+(gates|approvals|runs|blocks|proof\b|state\.json|reviews[\\/]+phase-\d+-[a-z]+\.[^.\s]+\.)|roles-applied\.jsonl|outside-reviews\.jsonl|phasep~\d+[\\/]+(gates|approvals|runs|blocks|proof|state\.json)\b/iu;
const CLOSED_REVIEWS_IN_BASH = /\.phaseproof[. ]*[\\/]+reviews\b/iu;
const isReview = (rel) => /^\.phaseproof\/reviews\//.test(rel);
const OUTSIDE_REVIEW = /^phase-\d+-[a-z]+\.[^.]*\./i;
const WRITABLE_STATE = [/^\.phaseproof\/reviews\/[a-z0-9._-]+$/, /^\.phaseproof\/config\.json$/];
const writableState = (rel) => WRITABLE_STATE.some((p) => p.test(rel)) && !OUTSIDE_REVIEW.test(rel.split('/').pop());

const allow = { allow: true };
const deny = (reason) => ({ allow: false, reason: `phaseproof: ${reason}` });

export const usableDocPath = (p) => typeof p === 'string' && p.replace(/^[./\\\s]+$/, '') !== '';

export const isDoc = (rel, docPaths) =>
  rel.toLowerCase().endsWith('.md') || docPaths.filter(usableDocPath).some((p) => rel === p.replace(/\/$/, '') || rel.startsWith(p));

export function decide({ root, toolName, toolInput = {} }) {
  if (toolName === 'Bash') return judge({ root, command: String(toolInput.command ?? '') });
  if (!FILE_TOOLS.has(toolName)) return allow;
  const file = toolInput.file_path ?? toolInput.notebook_path;
  return judge({ root, write: file ? [String(file)] : [] });
}

export function judge(call) {
  const d = judgeAll(call);
  return d.allow || (call.host ?? 'claude') === 'claude' ? d : { ...d, reason: phrase(d.reason) };
}

function judgeAll({ root, host = 'claude', write, command, unreadable = false, tool = 'file tool' }) {
  if (!isActive(root)) return allow;
  if (command !== undefined) return judgeCommand(root, host, command);
  if (unreadable && host !== 'codex' && host !== 'claude') return deny(`the path of this ${tool} call could not be read, so it is refused, open or closed. A write whose path cannot be read could be to a file phaseproof guards.`);
  if (unreadable) return deny('this patch names no file path that can be read, so it is refused. Write it in the plain apply_patch form: "*** Add File: path", "*** Update File: path" (with an optional "*** Move to: path") or "*** Delete File: path".');
  for (const file of write ?? []) {
    const d = judgeFile(root, host, file);
    if (!d.allow) return d;
  }
  return allow;
}

function judgeCommand(root, host, cmd) {
  if (PROTECTED_IN_BASH.test(cmd)) return deny('gate, approval, check and state records belong to the phaseproof script: a command that names them is refused, even one that only reads. Use the Read tool to look at them.');
  if (host !== 'claude' && CLOSED_REVIEWS_IN_BASH.test(cmd)) return deny('every file in .phaseproof/reviews/ belongs to the phaseproof script here: a command that names that folder is refused. `phaseproof review` prints the verdict and the blockers.');
  const owner = ownerAction(cmd) ?? ownerWord(cmd);
  if (owner && /online/.test(owner)) {
    const typed = owner.startsWith('sim ') ? owner : /\bup\b/.test(cmd) && !/\brun\b/.test(cmd) ? 'sim up --online' : 'sim run --online';
    return deny(`${typed} belongs to the owner: it sends real requests with real keys. Ask them to type \`phaseproof ${typed}\` in their own terminal.`);
  }
  if (owner) return deny(`${owner} belongs to the owner. Ask them to run ${host === 'claude' ? ownerSkill(owner) : `\`phaseproof ${owner}\` in their own terminal`}.`);
  return allow;
}

function judgeFile(root, host, file) {
  const typed = toProjectPath(root, String(file));
  const target = writeTarget(root, String(file));
  const rel = toProjectPath(root, target);
  const linked = hardLinked(target);
  if ((rel && inStateDir(rel)) || (typed && inStateDir(typed))) {
    if (typed === rel && !linked && writableState(rel) && !(host !== 'claude' && isReview(rel)) && !firstClosed(root, rel)) return allow;
    return deny(`${rel ?? typed} is written by the phaseproof script, not by hand.`);
  }
  if (!rel) return allow;
  if (hookConfigFiles(root).some((p) => samePath(p, rel))) return deny(`${rel} holds the hook phaseproof installed. The owner changes it with phaseproof uninstall and install, not the agent.`);

  const locked = lockedReason(root, rel);
  if (locked !== undefined && (locked || !linked)) return locked ? deny(locked) : allow;

  const phase = currentPhase(root);
  const zone = simZone(root, rel, phase);
  if (zone === 'signed') return deny(`${rel} is signed with phase ${phase}, which needs proof: the simulation was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they approve again after the change.`);
  if (zone === 'open' && typed === rel && !linked && !linkedPath(root, rel)) return allow;
  const docPaths = phase && configChanged(root, phase) ? DEFAULT_CONFIG.docPaths : loadConfig(root).docPaths;
  if (isDoc(rel, docPaths) && !linked) return allow;

  const reason = closedReason(root);
  return reason ? deny(reason) : allow;
}

function hardLinked(path) {
  try {
    const st = lstatSync(path);
    return st.isFile() && st.nlink > 1;
  } catch {
    return false;
  }
}

const listsPath = (root, paths, rel) => paths.some((p) => samePath(toProjectPath(root, p) ?? '', rel));

function lockedReason(root, rel) {
  const phase = currentPhase(root);
  if (!phase) return undefined;
  const approval = readJson(approvalFile(root, phase), null);
  if (approval) {
    const locked = approval.locked && typeof approval.locked === 'object' ? Object.keys(approval.locked) : [];
    if (!listsPath(root, locked, rel) && !aliases(root, locked, rel)) return undefined;
    return `${rel} is a locked test of phase ${phase}: it was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they edit it themselves and approve again.`;
  }
  if (!listsPath(root, lockedTests(root, phase), rel) || !isTestFile(rel) || linkedPath(root, rel)) return undefined;
  return committed(root, rel) ? undefined : null;
}

const realPath = (root, rel) => {
  try {
    return realpathSync.native(join(root, rel));
  } catch {
    return null;
  }
};

function aliases(root, locked, rel) {
  const target = locked.length ? realPath(root, rel) : null;
  return Boolean(target) && locked.some((p) => {
    const real = realPath(root, p);
    return real !== null && samePath(real, target);
  });
}

const git = (root, args) => spawnSync('git', ['--no-optional-locks', '-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 10000 });

function committed(root, rel) {
  const tree = git(root, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', '.']);
  if (tree.status === 0) return tree.stdout.split('\0').some((p) => p && samePath(p, rel));
  if (git(root, ['rev-parse', '--is-inside-work-tree']).stdout?.trim() !== 'true') return existsSync(join(root, rel));
  return git(root, ['rev-parse', '-q', '--verify', 'HEAD']).status === 0;
}

export function closedReason(root) {
  const phase = currentPhase(root);
  if (!phase) return '.phaseproof/state.json cannot be read or has no valid phase number. Run /phaseproof:doctor.';
  if (!existsSync(approvalFile(root, phase))) {
    return `phase ${phase} is not approved, so code stays closed. Finish and review the phase docs, then the owner runs /phaseproof:approve ${phase}.`;
  }
  if (existsSync(blockFile(root, phase))) {
    return `phase ${phase} is blocked after two failed code reviews. The owner decides: fix the scope and re-review it, or run /phaseproof:approve ${phase} to give the builder another round.`;
  }
  if (scopeChanged(root, phase)) {
    const quick = readJson(approvalFile(root, phase), {}).size === 'quick';
    const locked = changedLocked(root, phase);
    const sim = changedSim(root, phase);
    const what = locked.length
      ? `locked test ${locked.join(', ')} changed after phase ${phase} was approved. If that was not meant to happen, stop and ask the owner to restore it.`
      : sim.length ? `${sim.slice(0, 5).join(', ')}${sim.length > 5 ? ` and ${sim.length - 5} more` : ''} under sim/ changed after phase ${phase} was approved with proof required.`
      : `phase ${phase} scope changed after it was approved.`;
    return `${what} ${quick ? `The owner runs /phaseproof:approve ${phase} --quick again, or reviews the docs first for a full approval.` : `Get the docs reviewed again, then the owner runs /phaseproof:approve ${phase}.`}`;
  }
  if (configChanged(root, phase)) {
    return `the ${configWhat(root)} in .phaseproof/config.json changed after phase ${phase} was approved. The owner looks at the change and runs /phaseproof:approve ${phase} again.`;
  }
  if (existsSync(gateFile(root, phase))) {
    return `phase ${phase} already passed its gate. Plan the next phase and get it approved before more code.`;
  }
  return null;
}
