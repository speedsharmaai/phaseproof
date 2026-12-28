// Whole records for the tests that care about a few fields of one. What is not given is empty.
import type { Case, Step } from '../src/proof/model';
import type { RunRecord } from '../src/sim/scenarios/run-record';

export const runRecord = (parts: Partial<RunRecord> = {}): RunRecord => ({
  at: '',
  phase: '01',
  run: 'r',
  ref: 'head',
  role: 'after',
  commit: null,
  base: null,
  project: 'p',
  note: undefined,
  fingerprint: { before: null, after: null },
  seal: { start: { sealed: true, probe: null }, end: { sealed: true, reasons: [] } },
  sim: { before: '', after: '', signed: true },
  images: {},
  used: {},
  scenarios: [],
  counts: true,
  why: [],
  ...parts,
});

export const reportStep = (parts: Partial<Step> = {}): Step => ({
  says: '',
  cleanup: false,
  expected: '',
  asked: null,
  state: 'ok',
  happened: '',
  ...parts,
});

export const reportCase = <Picture = number>(
  parts: Partial<Case<Picture>> = {},
): Case<Picture> => ({
  title: '',
  why: '',
  manual: [],
  status: 'passed',
  reason: null,
  beforeFailure: null,
  ms: 0,
  steps: [],
  compare: { rows: [] },
  shots: [],
  videos: [],
  traces: [],
  notes: [],
  ...parts,
});
