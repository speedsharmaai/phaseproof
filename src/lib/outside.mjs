import { existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { codeFingerprint, fingerprintOf, recordReview } from '../gate/io/index.ts';
import { askCommand, askHttp, buildBrief, firstReviewer, recordHistory, takeLock } from '../reviews/io/index.ts';
import { realOf, allowFile, allowState, gitAsked, ledgerFile, reasonOf, appendLedger, assertWritable, bumpCount, gitCount, hostOf, isLocalHost, lastAsked, loadProviders, readAllowed, readLedger, reviewsOf, roundsUsed, settingsHash, where } from './providers.mjs';
import { approvalFile, configChanged, phaseDir, ppPath, readJson, readText, reviewFile, sha256 } from './project.mjs';
import { loadRoles } from './roles.mjs';
import { checkSize, MAX_ROUNDS, parseVerdict } from '../reviews/index.ts';

export const outsideFile = (root, phase, kind, provider) => ppPath(root, 'reviews', `phase-${phase}-${kind}.${provider}.md`);
const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
export function verdictOf(fileText) {
  const reply = typeof fileText === 'string' ? fileText.slice(fileText.indexOf('\n') + 1) : '';
  const v = parseVerdict(reply);
  return { ...v, verdict: v.pass ? 'PASS' : /^no (VERDICT line|review report)/.test(v.reason) ? 'NONE' : 'FAIL' };
}

export { fingerprintOf, MAX_ROUNDS, takeLock };

const withLock = (root, fn) => {
  const release = takeLock(root);
  return fn().finally(release);
};

const refusalFor = (name, state) => (state === 'not allowed' ? `${name} is not allowed. The owner runs: /phaseproof:allow ${name}` : `${name}'s settings changed since the owner allowed it. The owner looks at the change and runs: /phaseproof:allow ${name}`);

export function reviewersFor(root, role) {
  const roles = loadRoles(root);
  if (roles.problems.length) throw new Error(`${roles.problems[0].key} ${roles.problems[0].message} (.phaseproof/config.json)`);
  return roles.outside.filter((o) => o.role === role);
}

export async function runReviews(root, { phase, kind, only = null, outsideOnly = false, env = process.env, out }) {
  const approval = readJson(approvalFile(root, phase), null);
  if (kind === 'code') {
    if (!approval) throw new Error(`phase ${phase} is not approved yet, so there is no base to take the diff from`);
    if (configChanged(root, phase)) throw new Error('the roles or providers in .phaseproof/config.json changed since the approval. The owner approves again first');
  }
  if (!phaseDir(root, phase)) throw new Error(`phase ${phase} has no folder under phases/, and .phaseproof/state.json says it is the current phase. Check the file with the Read tool`);
  const base = approval?.base ?? approval?.head ?? null;
  let reviewers = reviewersFor(root, kind === 'code' ? 'code-reviewer' : 'doc-reviewer');
  const first = outsideOnly ? null : firstReviewer(root, kind);
  if (first) reviewers = [first, ...reviewers];
  if (only) {
    reviewers = reviewers.filter((r) => r.provider === only);
    if (!reviewers.length) throw new Error(`${only} is not an outside ${kind} reviewer in the roles`);
  }
  if (!reviewers.length) return out(`no outside ${kind} reviewers are set in the roles. Nothing to do`);
  const { providers } = loadProviders(root);
  const failures = [];
  const fileFor = (r) => (r.first ? reviewFile(root, phase, kind) : outsideFile(root, phase, kind, r.provider));
  assertWritable(root, reviewers.map(fileFor));
  await withLock(root, async () => {
    for (const r of reviewers) {
      const p = providers[r.provider];
      try {
        const state = allowState(root, p, r.provider);
        if (state !== 'allowed') throw new Error(refusalFor(r.provider, state));
        const ledger = readLedger(root);
        if (!ledger.ok) throw new Error(ledger.why);
        const key = { phase, kind, provider: r.first ? `first:${r.provider}` : r.provider };
        const used = Math.max(roundsUsed(ledger.entries, key), gitCount(root, key));
        if (used >= MAX_ROUNDS) throw new Error(`${r.provider} has reviewed phase ${phase} ${kind} ${MAX_ROUNDS} times, the most there is. The owner runs: /phaseproof:allow ${r.provider}`);
        const fingerprint = fingerprintOf(root, phase, { kind, base });
        if (!fingerprint) throw new Error(`the ${kind} could not be fingerprinted (is this a git repository with a commit?)`);
        const last = lastAsked(ledger.entries, key, settingsHash(p));
        const settings = settingsHash(p);
        if ((last && last.fingerprint === fingerprint) || gitAsked(root, key, { fingerprint, settings })) throw new Error(`nothing changed since its last review${last ? ` (round ${last.round}, ${last.verdict})` : ''}. Change the ${kind} first, or the owner runs /phaseproof:allow ${r.provider} to ask again about the same ${kind}; the saved review is ${r.first ? `.phaseproof/reviews/phase-${phase}-${kind}.md` : `.phaseproof/reviews/phase-${phase}-${kind}.${r.provider}.md`}`);
        const seen = r.first && kind === 'code' ? codeFingerprint(root, base) : null;
        const brief = buildBrief(root, { kind, phase, provider: p, base });
        checkSize(brief, p.maxChars, r.provider);
        const started = Date.now();
        const record = readAllowed(root).providers[r.provider];
        const { reply, changed } = p.kind === 'http' ? { reply: await askHttp(p, { model: r.model, brief: brief.text, env }), changed: false } : await askCommand(root, { name: r.provider, provider: p, path: record.path }, { model: r.model, brief: brief.text, env });
        const file = `<!-- outside review: provider=${r.provider} model=${r.model} at=${new Date().toISOString()} -->\n${reply}`;
        const v = verdictOf(file);
        const round = used + 1;
        let recorded = true;
        try {
          appendLedger(root, { type: 'review', phase, kind, provider: key.provider, ...(r.first ? { slot: 'first' } : {}), model: r.model, round, verdict: v.verdict, review: sha256(file), fingerprint, settings, address: where(p), at: new Date().toISOString() });
        } catch (e) {
          recorded = false;
          failures.push(`${r.provider}: its reply arrived (${v.verdict}) but the record ${ledgerFile(root)} could not be written (${reasonOf(e).replace(/^is /, '')}). The request is counted in the git directory. Fix that path, then the owner runs /phaseproof:allow ${r.provider}`);
        }
        const counted = bumpCount(root, key, { fingerprint, settings });
        if (recorded) {
          try {
            writeFileSync(fileFor(r), file);
            if (r.first) {
              recordHistory(root, fileFor(r));
              if (kind === 'code' && seen) recordReview(root, fileFor(r), seen);
            }
          } catch (e) {
            failures.push(`${r.provider}: round ${round} is recorded (${v.verdict}) and this input cannot be asked again as it is, but the review could not be saved to ${fileFor(r)} (${reasonOf(e).replace(/^is /, '')}). Fix that path, then the owner runs /phaseproof:allow ${r.provider} to ask again. The reply's verdict and blockers are printed above`);
          }
        }
        out(`${r.provider.padEnd(10)} ${v.verdict.padEnd(5)} ${v.blockers.length} blocker${v.blockers.length === 1 ? '' : 's'}, ${((Date.now() - started) / 1000).toFixed(1)}s, round ${round}/${MAX_ROUNDS}${brief.left.length ? `, ${brief.left.length} file${brief.left.length === 1 ? '' : 's'} left out of the brief` : ''}`);
        for (const b of v.blockers.slice(0, 3)) out(`           ${b.trim()}`);
        if (!counted) out(`           WARNING: the round count in the git directory could not be written; only the in-tree record counted this round`);
        if (changed) out(`           WARNING: ${r.provider} changed files in the project while it ran (git status differs). Look at git status before going on`);
      } catch (e) {
        failures.push(`${r.provider}: ${e.message}`);
      }
    }
  });
  if (failures.length) throw new Error(failures.join('\n'));
}

export function judgeOutside(root, phase, kind, reviewers, fingerprint) {
  const failures = [];
  const warnings = [];
  const ledger = readLedger(root);
  const { providers } = loadProviders(root);
  for (const r of reviewers) {
    const name = `${r.required ? 'required' : 'advisory'} outside reviewer ${r.provider} (${r.model})`;
    const fail = (why) => (r.required ? failures.push(`${name}: ${why}`) : null);
    if (!ledger.ok) {
      fail(ledger.why);
      continue;
    }
    const last = reviewsOf(ledger.entries, { phase, kind, provider: r.provider }).at(-1);
    const p = providers[r.provider];
    if (!last) fail(`has not reviewed this ${kind}. Run: phaseproof review ${kind}`);
    else if (!p || allowState(root, p, r.provider) !== 'allowed') fail(`is not allowed now, or its settings changed. The owner runs: /phaseproof:allow ${r.provider}`);
    else if (last.model !== r.model) fail(`reviewed with model ${last.model}, but ${r.model} is signed. Run: phaseproof review ${kind}; if nothing changed since, the owner runs /phaseproof:allow ${r.provider} first`);
    else if (last.settings !== r.settings) fail(`${last.address === where(p) ? 'was asked under other provider settings (headers, limits or key variable)' : `was asked at ${last.address}, but the provider points at ${where(p)}`} than the signed ones. Run: phaseproof review ${kind}; if nothing changed since, the owner runs /phaseproof:allow ${r.provider} first`);
    else {
      const text = readText(outsideFile(root, phase, kind, r.provider));
      if (!text || sha256(text) !== last.review) fail(`its review file is missing or does not match what the script saved. Run: phaseproof review ${kind}; if that says nothing changed, the owner runs /phaseproof:allow ${r.provider} to ask again`);
      else if (last.fingerprint !== fingerprint) fail(`its review is older than the ${kind}. Run: phaseproof review ${kind}`);
      else {
        const v = verdictOf(text);
        if (v.verdict !== 'PASS') fail(v.verdict === 'NONE' ? 'gave no VERDICT line' : `says FAIL${v.blockers[0] ? `: ${v.blockers[0].trim()}` : ''}`);
        if (v.verdict !== 'PASS' && !r.required) warnings.push(`${name} says ${v.verdict === 'NONE' ? 'nothing usable' : 'FAIL'}${v.blockers.length ? `: ${v.blockers.slice(0, 3).map((b) => b.trim()).join(' ; ')}` : ''}`);
      }
    }
  }
  return { failures, warnings };
}

export function thirdRoundFailure(root, phase, reviewers) {
  const ledger = readLedger(root);
  if (!ledger.ok) return null;
  const hit = reviewers.filter((r) => r.required).find((r) => {
    const last = reviewsOf(ledger.entries, { phase, kind: 'code', provider: r.provider }).at(-1);
    return last && last.round >= MAX_ROUNDS && last.verdict !== 'PASS';
  });
  return hit ? `outside reviewer ${hit.provider} did not pass in its third round` : null;
}

export function outsideLines(root, phase) {
  const reviewers = loadRoles(root).outside;
  const ledger = readLedger(root);
  return reviewers.map((r) => {
    const kind = r.role === 'code-reviewer' ? 'code' : 'docs';
    const mine = ledger.ok ? reviewsOf(ledger.entries, { phase, kind, provider: r.provider }) : [];
    const last = mine.at(-1);
    return `  ${kind} review by ${r.provider} (${r.required ? 'required' : 'advisory'})  ${ledger.ok ? (last ? `${last.verdict}, round ${last.round}/${MAX_ROUNDS}` : 'not reviewed') : 'record damaged'}`;
  });
}

export function outsideReport(root) {
  const ledger = readLedger(root);
  if (!ledger.ok) return [`Outside reviews: ${ledger.why}`];
  const groups = new Map();
  for (const e of reviewsOf(ledger.entries, {})) groups.set(`${e.phase} ${e.kind} ${e.provider}`, [...(groups.get(`${e.phase} ${e.kind} ${e.provider}`) ?? []), e]);
  return [...groups].map(([k, list]) => `outside: phase ${k}: ${list.length} review${list.length === 1 ? '' : 's'}, last ${list.at(-1).verdict}`);
}

export function describeOutside(root, o) {
  const p = loadProviders(root).providers[o.provider];
  const state = p ? allowState(root, p, o.provider) : 'unknown';
  return `${o.role} + ${o.provider} (${o.model}) at ${p ? (p.kind === 'http' ? hostOf(p) : `the command ${where(p)}`) : '?'}, ${o.required ? 'required' : 'advisory'}${state === 'allowed' ? '' : `, ${state.toUpperCase()}`}`;
}

const updatedSince = (record) => (record.resolved && realOf(record.path) !== record.resolved ? `. The program behind ${record.path} changed since it was allowed (it was ${record.resolved}, it is now ${realOf(record.path)}), usually an update of the tool; it is run from the same path as before` : '');

export const outsideInUse = (root) => existsSync(allowFile(root)) || loadRoles(root).outside.length > 0;

export function providerDiagnostics(root, env = process.env) {
  const out = [];
  const { providers } = loadProviders(root);
  const roles = loadRoles(root);
  for (const name of new Set([...roles.outside.map((o) => o.provider), ...roles.table.filter((r) => r.first).map((r) => r.first.provider)])) {
    const p = providers[name];
    if (!p) continue;
    const state = allowState(root, p, name);
    if (state !== 'allowed') {
      out.push({ level: 'warn', text: `${name} is set as a reviewer but is ${state}. The owner runs /phaseproof:allow ${name}; until then it is never called` });
      continue;
    }
    if (p.kind === 'command') out.push(existsSync(readAllowed(root).providers[name].path ?? '') ? { level: 'ok', text: `${name} is allowed, program found${updatedSince(readAllowed(root).providers[name])}` } : { level: 'warn', text: `${name}: the program recorded by allow is gone. The owner runs /phaseproof:allow ${name}` });
    else if (p.keyEnv && !env[p.keyEnv]) out.push({ level: 'warn', text: `${name}: the environment variable ${p.keyEnv} is not set` });
    else if (isLocalHost(p)) {
      const { hostname, port } = new URL(p.baseUrl);
      const probe = spawnSync(process.execPath, ['-e', 'const s=require("net").connect(+process.argv[2],process.argv[1]);s.on("connect",()=>process.exit(0));s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),1500)', hostname.replace(/^\[|\]$/g, ''), port || '80'], { timeout: 4000 });
      out.push(probe.status === 0 ? { level: 'ok', text: `${name} is allowed and answering on ${hostname}:${port}` } : { level: 'warn', text: `${name} is allowed but nothing answers on ${hostname}:${port}. Start the local server` });
    } else out.push({ level: 'ok', text: `${name} is allowed, key variable set` });
  }
  return out;
}
