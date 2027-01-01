import { existsSync } from 'node:fs';
import { field, sha256 } from '../../kernel';
import { allPassed, type CheckResult } from '../../gate';
import { gitHead, readJson, writeJson } from '../../kernel/io';
import { approvalFile, blockFile, gateFile, padPhase } from '../../phase';
import {
  changedLocked,
  changedSim,
  configChanged,
  configWhat,
  loadApproval,
  scopeChanged,
} from '../../phase/io';
import { brokenRulings, type Judged } from '../../reviews';
import { brokenDependent } from '../dependent-words';
import { brokenFact, damagedApproval, staleScope } from '../gate-words';
import { refuse } from '../refusal';
import { describe } from '../words';
import { checkResults } from './checks';
import { dependentsJudged } from './dependents';
import { hostsInPlace, oneFolder } from './require';
import * as reviewed from './reviewed';
import type { Project, Tools } from './tools';
import { factsChecked, factsJudged, warningsFor, type Gated } from './warnings';

const unchanged = (root: string, phase: string): void => {
  if (scopeChanged(root, phase)) {
    const locked = changedLocked(root, phase);
    const sim = changedSim(root, phase);
    refuse(staleScope(phase, { locked, sim }));
  }
  if (configChanged(root, phase)) {
    refuse(
      `the ${configWhat(root)} in .phaseproof/config.json changed since phase ${phase} was approved. The owner approves again`,
    );
  }
};

const openToGate = (root: string, phase: string, tools: Tools): Gated => {
  hostsInPlace(root, tools.hostProblems);
  if (!existsSync(approvalFile(root, phase))) refuse(`phase ${phase} was never approved`);
  if (!loadApproval(root, phase)) refuse(damagedApproval(phase));
  oneFolder(root, phase);
  if (existsSync(blockFile(root, phase))) {
    refuse(`phase ${phase} is blocked. The owner has to approve it again first`);
  }
  unchanged(root, phase);
  const approval: unknown = readJson(approvalFile(root, phase), {}) ?? {};
  hostsInPlace(root, tools.hostProblems, field(approval, 'hosts'));
  return { root, phase, approval };
};

const rulingsHeld = (code: string, judged: Judged | null): void => {
  const broken = brokenRulings(code);
  if (broken.length) refuse(brokenFact(broken, judged));
};

const judgeAll = (gated: Gated) => {
  const reviews = reviewed.reviewsOnFile(gated);
  // Before the code review comparison, so an edit after the proof run is named as that.
  const proven = reviewed.proofNow(gated);
  const drift = reviewed.codeAsReviewed(gated, reviews);
  const outside = reviewed.outsideAgreed(gated);
  const judged = factsJudged(gated, reviews.code);
  rulingsHeld(reviews.code, judged);
  const dependents = dependentsJudged(gated, reviews);
  if (dependents.broken.length) refuse(brokenDependent(dependents.broken));
  const changed = proven?.record?.changed ?? [];
  const found = { changed, drift, outside: outside.warnings, judged };
  const seen = { ...found, dependents: dependents.warnings };
  return { ...reviews, proven, signed: outside.signed, judged, ...warningsFor(gated, seen) };
};

const checked = (
  root: string,
  phase: string,
  { out, warnings }: { readonly out: Tools['out']; readonly warnings: readonly string[] },
): readonly CheckResult[] => {
  const results = checkResults(root, phase);
  out(describe(results));
  if (warnings.length) {
    out(
      `check before trusting this gate (warnings, the gate does not block on them):\n  ${warnings.join('\n  ')}`,
    );
  }
  if (!allPassed(results)) refuse('checks failing, gate stays open');
  return results;
};

type Passed = ReturnType<typeof judgeAll> & { readonly results: readonly CheckResult[] };

const record = ({ root, phase }: Gated, { docs, code, warnings, tests, results }: Passed): void =>
  writeJson(gateFile(root, phase), {
    phase,
    passedAt: new Date().toISOString(),
    head: gitHead(root),
    checks: results.map(({ cmd, code: exit, ms }) => ({ cmd, code: exit, ms })),
    reviews: { docs: docs ? sha256(docs) : null, code: sha256(code) },
    warnings,
    testWarnings: tests,
  });

export const gatePhase = (
  { root, current }: Project,
  args: readonly string[],
  tools: Tools,
): void => {
  const phase = padPhase(args[0] ?? current);
  const gated = openToGate(root, phase, tools);
  const judged = judgeAll(gated);
  const results = checked(root, phase, { out: tools.out, warnings: judged.warnings });
  if (judged.proven) reviewed.judgedAgain(gated, judged);
  record(gated, { ...judged, results });
  const count = factsChecked(gated, judged.judged);
  if (count) tools.out(`${count} bound fact${count === 1 ? '' : 's'} checked at this gate`);
  tools.out(`phase ${phase} gate: PASS`);
};
