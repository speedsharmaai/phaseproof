// The proof record: what the script writes after `phaseproof proof`, and the one judgement the gate and status make of it.
import { rmSync } from 'node:fs';
import { fingerprintOf } from '../gate/io/index.ts';
import { approvalFile, gitHead, ppPath, readJson, readText, sha256, simHash, writeJson } from '../lib/project.mjs';

export const proofFile = (root, phase) => ppPath(root, 'runs', `phase-${phase}-proof.json`);
export const approvalId = (approval) => sha256(JSON.stringify(approval));
export const dropProof = (root, phase) => rmSync(proofFile(root, phase), { force: true });

export const sealedFacts = (runs) => {
  const browsers = runs.map((r) => r.record.browser).filter(Boolean);
  return {
    containers: runs.every((r) => !r.record.online && r.record.seal.start.sealed === true && r.record.seal.end.sealed === true),
    browser: browsers.length ? browsers.every((b) => b.sealed === true) : null,
  };
};

// compared: what compare() returned. approval: the one the runs were made under.
export function writeProof(root, approval, compared) {
  const { phase, runs, results, problems, listed } = compared;
  const after = runs.at(-1).record;
  const images = (record) => Object.fromEntries(Object.entries(record.images).map(([service, i]) => [service, { id: i.id, how: i.how, ...(i.ref ? { ref: i.ref } : {}) }]));
  const record = {
    phase,
    at: new Date().toISOString(),
    result: problems.length || !runs.every((r) => r.record.counts === true) ? 'fail' : 'pass',
    problems,
    sealed: sealedFacts(runs),
    fingerprint: after.fingerprint.before === after.fingerprint.after ? after.fingerprint.after : null,
    sim: after.sim.after,
    approval: approvalId(approval),
    images: { before: images(runs[0].record), after: images(after) },
    runs: runs.map((r) => r.record.run),
    changed: listed.filter((name) => results.some((r) => r.name === name && r.status === 'changed')),
  };
  writeJson(proofFile(root, phase), record);
  return record;
}

const shaped = (r, phase) =>
  r !== null && typeof r === 'object' && r.phase === phase && ['pass', 'fail'].includes(r.result) &&
  typeof r.sealed?.containers === 'boolean' && [true, false, null].includes(r.sealed.browser) &&
  typeof r.sim === 'string' && typeof r.approval === 'string' && (r.fingerprint === null || typeof r.fingerprint === 'string') &&
  Array.isArray(r.runs) && Array.isArray(r.changed) && Array.isArray(r.problems);

// {state: 'passed'|'failed'|'not sealed'|'stale'|'not run', why, record}. Each refusal names its one reason.
export function judgeProof(root, phase) {
  const say = (state, why, record = null) => ({ state, why, record });
  const again = 'Run phaseproof proof';
  const file = proofFile(root, phase);
  const record = readJson(file, null);
  if (!record) return say('not run', readText(file) === null ? `there is no proof run for phase ${phase}. ${again}` : `the proof record of phase ${phase} cannot be read. ${again}`);
  if (!shaped(record, phase)) return say('not run', `the proof record of phase ${phase} is not one phaseproof wrote for this phase. ${again}`);
  if (record.sealed.browser === false) return say('not sealed', `browser not sealed: a browser step of the proof run ran on this machine, which can reach anything. Set browser.mode to "container" and approve again, then run phaseproof proof`, record);
  if (!record.sealed.containers) return say('not sealed', `the proof run was not sealed: the simulation could reach outside its own network. ${again}`, record);
  const approval = readJson(approvalFile(root, phase), null);
  if (!approval) return say('stale', `phase ${phase} is not approved. The owner approves it, then ${again.toLowerCase()}`, record);
  if (record.sim !== simHash(approval.proof?.files ?? {})) return say('stale', `the proof run used a different sim/ from the one the owner signed. ${again}`, record);
  if (record.approval !== approvalId(approval)) return say('stale', `the phase was approved again after the proof run, and what should change may differ now. ${again}`, record);
  if (record.fingerprint !== null) {
    const now = fingerprintOf(root, phase, { kind: 'code', base: approval.base ?? approval.head ?? gitHead(root) });
    if (now === null) return say('stale', 'the code could not be compared with the proof run: git could not list it', record);
    if (now !== record.fingerprint) return say('stale', `code changed after the proof run. ${again} again`, record);
  }
  if (record.result !== 'pass' || record.fingerprint === null) return say('failed', `the proof run did not pass: ${record.problems[0] ?? 'the code changed while it ran'}`, record);
  return say('passed', null, record);
}
