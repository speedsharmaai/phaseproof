// The proof record on disk, and the one judgement the gate and status make of it.
import { field } from '../../kernel';
import { rmSync } from 'node:fs';
import { fingerprintOf } from '../../gate/io';
import { gitHead, readJson, readText, writeJson } from '../../kernel/io';
import { approvalFile, ppPath, simHash } from '../../phase';
import { approvalId, isProofRecord, proofOf, type Compared, type ProofRecord } from '../record';

export const proofFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-proof.json`);

export const dropProof = (root: string, phase: string): void =>
  rmSync(proofFile(root, phase), { force: true });

// compared: what compare() returned. approval: the one the runs were made under.
export const writeProof = (root: string, approval: unknown, compared: Compared): ProofRecord => {
  const record = proofOf(compared, { approval, at: new Date().toISOString() });
  writeJson(proofFile(root, compared.phase), record);
  return record;
};

export type Judgement = {
  readonly state: 'passed' | 'failed' | 'not sealed' | 'stale' | 'not run';
  readonly why: string | null;
  readonly record: ProofRecord | null;
};

const AGAIN = 'Run phaseproof proof';

const notRun = (why: string): Judgement => ({ state: 'not run', why, record: null });

const unreadable = (root: string, phase: string): Judgement =>
  notRun(
    readText(proofFile(root, phase)) === null
      ? `there is no proof run for phase ${phase}. ${AGAIN}`
      : `the proof record of phase ${phase} cannot be read. ${AGAIN}`,
  );

const unsealed = (record: ProofRecord): Judgement | null => {
  if (record.sealed.browser === false) {
    const why =
      'browser not sealed: a browser step of the proof run ran on this machine, which can reach anything. Set browser.mode to "container" and approve again, then run phaseproof proof';
    return { state: 'not sealed', why, record };
  }
  if (record.sealed.containers) return null;
  const why = `the proof run was not sealed: the simulation could reach outside its own network. ${AGAIN}`;
  return { state: 'not sealed', why, record };
};

// Why the record no longer stands for this approval, or null when it does.
const outdated = (approval: unknown, record: ProofRecord): string | null => {
  const signed: Readonly<Record<string, unknown>> = Object(
    field(field(approval, 'proof'), 'files') ?? {},
  );
  if (record.sim !== simHash(signed)) {
    return `the proof run used a different sim/ from the one the owner signed. ${AGAIN}`;
  }
  return record.approval === approvalId(approval)
    ? null
    : `the phase was approved again after the proof run, and what should change may differ now. ${AGAIN}`;
};

type Held = { readonly root: string; readonly phase: string; readonly approval: unknown };

const codeMoved = ({ root, phase, approval }: Held, then: string): string | null => {
  const base = field(approval, 'base') ?? field(approval, 'head') ?? gitHead(root);
  const now = fingerprintOf(root, phase, { kind: 'code', base });
  if (now === null)
    return 'the code could not be compared with the proof run: git could not list it';
  return now === then ? null : `code changed after the proof run. ${AGAIN} again`;
};

const staleness = (held: Held, record: ProofRecord): string | null => {
  const { phase, approval } = held;
  if (!approval) {
    return `phase ${phase} is not approved. The owner approves it, then ${AGAIN.toLowerCase()}`;
  }
  const why = outdated(approval, record);
  if (why !== null || record.fingerprint === null) return why;
  return codeMoved(held, record.fingerprint);
};

// Each refusal names its one reason.
export const judgeProof = (root: string, phase: string): Judgement => {
  const record = readJson(proofFile(root, phase), null);
  if (!record) return unreadable(root, phase);
  if (!isProofRecord(record, phase)) {
    return notRun(
      `the proof record of phase ${phase} is not one phaseproof wrote for this phase. ${AGAIN}`,
    );
  }
  const open = unsealed(record);
  if (open) return open;
  const approval = readJson(approvalFile(root, phase), null);
  const stale = staleness({ root, phase, approval }, record);
  if (stale !== null) return { state: 'stale', why: stale, record };
  if (record.result !== 'pass' || record.fingerprint === null) {
    const why = `the proof run did not pass: ${record.problems[0] ?? 'the code changed while it ran'}`;
    return { state: 'failed', why, record };
  }
  return { state: 'passed', why: null, record };
};
