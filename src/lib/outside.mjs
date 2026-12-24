import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { buildBrief, checkSize } from './brief.mjs';
import { codeFingerprint, fingerprintOf, recordReview } from '../gate/io/index.ts';
import { firstReviewer } from './first.mjs';
import { recordHistory } from './history.mjs';
import { realOf, allowFile, allowState, gitAsked, ledgerFile, reasonOf, lockFile, appendLedger, assertWritable, bumpCount, gitCount, hostOf, isLocalHost, lastAsked, loadProviders, readAllowed, readLedger, reviewsOf, roundsUsed, settingsHash, where } from './providers.mjs';
import { approvalFile, configChanged, phaseDir, ppPath, readJson, readText, reviewFile, sha256 } from './project.mjs';
import { loadRoles } from './roles.mjs';
import { parseVerdict } from './verdict.mjs';

export const MAX_ROUNDS = 3;
export const outsideFile = (root, phase, kind, provider) => ppPath(root, 'reviews', `phase-${phase}-${kind}.${provider}.md`);
const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const minutes = (ms) => (ms >= 60000 ? plural(Math.round(ms / 60000), 'minute') : plural(Math.max(1, Math.round(ms / 1000)), 'second'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function verdictOf(fileText) {
  const reply = typeof fileText === 'string' ? fileText.slice(fileText.indexOf('\n') + 1) : '';
  const v = parseVerdict(reply);
  return { ...v, verdict: v.pass ? 'PASS' : /^no (VERDICT line|review report)/.test(v.reason) ? 'NONE' : 'FAIL' };
}

export { fingerprintOf };

async function callHttp(p, model, brief, env) {
  const key = p.keyEnv ? env[p.keyEnv] : null;
  if (p.keyEnv && !key) throw new Error(`the environment variable ${p.keyEnv} is not set, so nothing was sent`);
  const url = `${p.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const redact = (s) => (key ? s.split(key).join('***') : s);
  for (let attempt = 0; ; attempt++) {
    const timer = new AbortController();
    const stop = setTimeout(() => timer.abort(), p.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...p.headers },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: brief }], stream: false }),
        signal: timer.signal,
        redirect: 'error',
      });
      const body = await res.text();
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await sleep(Math.min(60, Math.max(0, Number(res.headers.get('retry-after')) || 2)) * 1000);
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new Error(`${hostOf(p)} refused the key (HTTP ${res.status}). Check the value of ${p.keyEnv ?? 'the key variable'}`);
      if (res.status === 404) throw new Error(`${url} answered 404. Check baseUrl and that the model "${model}" exists there`);
      if (!res.ok) throw new Error(`${hostOf(p)} answered HTTP ${res.status}: ${redact(body).slice(0, 200)}`);
      let text;
      try {
        text = JSON.parse(body)?.choices?.[0]?.message?.content;
      } catch {
        throw new Error(`${hostOf(p)} answered with something that is not JSON: ${redact(body).slice(0, 100)}`);
      }
      if (typeof text !== 'string' || !text.trim()) throw new Error(`${hostOf(p)} answered without any text`);
      return text;
    } catch (e) {
      if (timer.signal.aborted) throw new Error(`${hostOf(p)} did not answer within ${minutes(p.timeoutMs)}`);
      if (e instanceof TypeError) throw new Error(`cannot reach ${hostOf(p)} (${e.cause?.code ?? e.message}). Is it running?`);
      throw e;
    } finally {
      clearTimeout(stop);
    }
  }
}

function killTree(child) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

const status = (root) => {
  const r = spawnSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

async function callCommand(root, name, p, path, model, brief, env) {
  if (!existsSync(path)) throw new Error(`${path}, where ${name} was allowed, is gone. The owner runs phaseproof allow ${name} again`);
  const dir = mkdtempSync(join(tmpdir(), 'phaseproof-out-'));
  const out = join(dir, 'reply.md');
  const args = p.command.slice(1).map((a) => a.replaceAll('{model}', model).replaceAll('{out}', out).replaceAll('{prompt}', brief));
  const before = status(root);
  try {
    const run = await new Promise((done, fail) => {
      const child = spawn(path, args, { cwd: root, env, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      let stdout = '';
      let stderr = '';
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        killTree(child);
        setTimeout(() => done({ late, code: null, stdout, stderr }), 1500);
      }, p.timeoutMs);
      child.stdout.on('data', (d) => (stdout = (stdout + d).slice(-2000000)));
      child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-20000)));
      child.stdin.on('error', () => {});
      child.stdin.end(p.input === 'arg' ? '' : brief);
      child.on('error', (e) => {
        clearTimeout(timer);
        fail(e);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        done({ late, code, stdout, stderr });
      });
    });
    if (run.late) throw new Error(`${name} did not finish within ${minutes(p.timeoutMs)} and was stopped`);
    if (run.code !== 0) throw new Error(`${name} exited with code ${run.code}: ${run.stderr.trim().split('\n').slice(-3).join(' | ').slice(0, 300)}`);
    const reply = existsSync(out) ? readFileSync(out, 'utf8') : run.stdout;
    if (!reply.trim()) throw new Error(`${name} finished without any text`);
    const after = status(root);
    return { reply, changed: before !== null && after !== null && before !== after };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function takeLock(root) {
  const file = lockFile(root);
  mkdirSync(ppPath(root, 'runs'), { recursive: true });
  const take = () => {
    const fd = openSync(file, 'wx');
    writeSync(fd, String(process.pid));
    closeSync(fd);
  };
  try {
    take();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(readText(file));
    let alive = Number.isInteger(pid) && pid > 0;
    try {
      if (alive) process.kill(pid, 0);
    } catch (k) {
      alive = k.code === 'EPERM';
    }
    if (alive) throw new Error(`another phaseproof review or allow is already running (process ${pid}). Wait for it`);
    unlinkSync(file);
    take();
  }
  return () => {
    try {
      rmSync(file, { force: true });
    } catch {
      // the lock is stale once this process ends; a read-only folder must not hide the review's own result
    }
  };
}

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
        const { reply, changed } = p.kind === 'http' ? { reply: await callHttp(p, r.model, brief.text, env), changed: false } : await callCommand(root, r.provider, p, record.path, r.model, brief.text, env);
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
