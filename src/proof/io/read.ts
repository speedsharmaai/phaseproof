// The first step: everything a report is made from is read here, the values of secrets apart.
import { driftSince } from '../../gate';
import { codeFingerprint, fingerprintOf } from '../../gate/io';
import { attempt, field, listOf, needed } from '../../kernel';
import { gitHead, LONG_RECORD, readJson } from '../../kernel/io';
import { approvalFile, ppPath, runFile, simHash } from '../../phase';
import { phaseDir, proofRequired, scopeText, simDigests } from '../../phase/io';
import type { Manifest } from '../../sim';
import { loadManifest, loadScenarios } from '../../sim/io';
import { scanStack } from '../../stack/io';
import type { Gathered, ThreeRuns } from '../gathered';
import { storedFingerprint } from '../stored';
import { readCase } from './cases';
import { judgeProof } from './record';
import { loadRuns } from './runs';

export type Request = {
  readonly root: string;
  readonly phase: string;
  readonly record: unknown;
  // The runs were made just now and their proof record is not written yet.
  readonly fresh?: boolean;
};

type Now = { readonly manifest: Partial<Manifest>; readonly current: ReadonlyMap<string, unknown> };

// sim/ as it is now. The run records carry what ran, and the page says what it could not read.
const simNow = (root: string): Now => {
  const manifest = attempt(() => loadManifest(root));
  if (!manifest.ok) return { manifest: {}, current: new Map() };
  const scenarios = attempt(() => loadScenarios(root, manifest.value));
  const found = scenarios.ok ? scenarios.value : [];
  const current = new Map(found.map(({ name, scenario }) => [name, scenario]));
  return { manifest: manifest.value, current };
};

const casesOf = (root: string, record: unknown, runs: ThreeRuns) => {
  const { manifest, current } = simNow(root);
  const stored = new Map(
    listOf(field(record, 'results') ?? []).map((result) => [needed(result, 'name'), result]),
  );
  const sources = { runs, current, noise: manifest.noise ?? [], stored };
  const cases = runs[2].record.scenarios.map((result) => readCase(result, sources));
  return { manifest, cases };
};

const isOtherProof = (root: string, phase: string, record: unknown): boolean => {
  const proof = judgeProof(root, phase).record;
  return !proof || proof.runs.join() !== listOf(field(record, 'runs')).join();
};

const hasCodeMoved = (root: string, phase: string, ran: unknown): boolean => {
  const approval = readJson(approvalFile(root, phase), null);
  const base = field(approval, 'base') ?? field(approval, 'head') ?? gitHead(root);
  const now = fingerprintOf(root, phase, { kind: 'code', base });
  return ran !== null && now !== null && now !== ran;
};

// What has moved on since the runs were made.
const notesOf = ({ root, phase, record, fresh }: Request, runs: ThreeRuns): string[] => {
  const after = runs[2].record;
  const notes = [];
  if (hasCodeMoved(root, phase, after.fingerprint.after)) {
    notes.push('The code has changed since this run. It does not describe the code as it is now.');
  }
  if (simHash(simDigests(root)) !== after.sim.after) {
    notes.push('The files under sim/ have changed since this run.');
  }
  if (!fresh && proofRequired(root, phase) && isOtherProof(root, phase, record)) {
    notes.push('This page is not from the run the gate would accept as proof.');
  }
  return notes;
};

const checksRead = (root: string, phase: string): Gathered['checks'] => {
  const run = readJson(runFile(root, phase), null);
  if (!Array.isArray(field(run, 'results'))) return { run, note: null };
  const recorded = field(run, 'fingerprint');
  const base = field(run, 'base');
  const now = recorded && base ? codeFingerprint(root, base) : null;
  const drift = now ? driftSince(storedFingerprint(recorded), now) : null;
  const isStale = Boolean(drift && (drift.changed.length || drift.fresh.length));
  return { run, note: isStale ? 'These checks ran before the latest code changes.' : null };
};

// The stack map as written, or worked out now. A project that cannot be scanned has none.
const stackRead = (root: string): readonly unknown[] => {
  const written = field(readJson(ppPath(root, 'stack.json'), null, LONG_RECORD), 'entries');
  if (Array.isArray(written)) return written;
  const scanned = attempt(() => scanStack(root));
  return scanned.ok ? scanned.value.entries : [];
};

export const readReport = (request: Request): Gathered => {
  const { root, phase, record } = request;
  const runs = loadRuns(root, record);
  const { manifest, cases } = casesOf(root, record, runs);
  return {
    phase,
    record,
    runs,
    cases,
    manifest,
    notes: notesOf(request, runs),
    scope: scopeText(root, phase),
    folder: phaseDir(root, phase),
    checks: checksRead(root, phase),
    stack: stackRead(root),
  };
};
