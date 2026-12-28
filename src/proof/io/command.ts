// phaseproof proof: compare, write the report, and then the proof record.
import { field } from '../../kernel';
import { join } from 'node:path';
import { ensureLine, LONG_RECORD, readJson } from '../../kernel/io';
import { approvalFile, ppPath } from '../../phase';
import { currentPhase } from '../../phase/io';
import { compare, lastCompareFile, type RunEnv } from '../../sim/io';
import { parseProofArgs, type ProofArgs } from '../args';
import { LIMIT } from '../page/render';
import { approvalId } from '../record';
import { ReportRefusal } from '../refusal';
import { checkOut, writeOut } from './out';
import { dropProof, writeProof } from './record';
import { writeReport, writeSingle, writeZip, type Report } from './write';

type Out = (line: string) => void;

const build = (root: string, phase: string, fresh: boolean): Report => {
  const record = readJson(lastCompareFile(root, phase), null, LONG_RECORD);
  if (!record) {
    throw new ReportRefusal(
      `no run is recorded for phase ${phase} yet, so there is nothing to build from. Run phaseproof proof without --no-run`,
    );
  }
  try {
    return writeReport({ root, phase, record }, { fresh });
  } catch (error) {
    if (error instanceof ReportRefusal) throw error;
    const unwritten = fresh ? '. No proof record was written' : '';
    throw new ReportRefusal(
      `the report could not be written: ${field(error, 'message')}${unwritten}`,
      { cause: error },
    );
  }
};

type Asked = {
  readonly env: RunEnv;
  readonly phase: string;
  readonly approval: unknown;
  readonly out: Out;
};

const freshRuns = async ({ env, phase, approval, out }: Asked, before: readonly string[]) => {
  const { root } = env;
  // An attempt that is cut off, or cannot start, leaves no earlier pass behind.
  dropProof(root, phase);
  const compared = await compare(env, before, out);
  const now = readJson(approvalFile(root, phase), null);
  if (!now || approvalId(now) !== approvalId(approval)) {
    throw new ReportRefusal(
      'the phase was approved again while this ran, so no proof record was written. Run phaseproof proof again',
    );
  }
  return compared;
};

const sayVerdict = ({ page: { model, skipped } }: Report, out: Out): void => {
  const passed = model.cases.filter((found) => found.status === 'passed').length;
  const notRun = model.notRun ?? [];
  const total = model.cases.length + notRun.length;
  const sealed = model.sealed ? '' : ', NOT SEALED';
  out(`--- report\nverdict: ${model.verdict}${sealed}. ${passed} of ${total} cases passed.`);
  for (const found of model.cases.filter((one) => one.status !== 'passed')) {
    out(`  ${found.name}: ${found.reason}`);
  }
  if (notRun.length) out(`did not run: ${notRun.join(', ')}`);
  for (const note of model.notes) out(`note: ${note}`);
  if (skipped)
    out('warning: some values could not be hidden or were not used. The notes above say which');
};

const sayFiles = (root: string, report: Report, { args, out }: { args: ProofArgs; out: Out }) => {
  out(`report: ${join(report.dir, 'index.html')}`);
  out(LIMIT);
  if (args.zip) out(`zip: ${writeZip(root, report)}`);
  if (args.single) out(`single file: ${writeSingle(root, report)}`);
  if (args.out !== null) {
    out(`copy: ${join(writeOut(root, report, { wanted: args.out }), 'index.html')}`);
  }
};

export const proofCommand = async (
  env: RunEnv,
  argv: readonly string[],
  out: Out,
): Promise<{ readonly passed: boolean }> => {
  const { root } = env;
  const args = parseProofArgs(argv);
  const phase = `${currentPhase(root)}`;
  const approval = readJson(approvalFile(root, phase), null);
  if (!approval) {
    throw new ReportRefusal(
      `phase ${phase} is not approved. A proof compares with the approval's base commit, so the owner approves first`,
    );
  }
  // Before the long run, so a folder that will be refused is refused now.
  if (args.out !== null) checkOut(root, { wanted: args.out }, ['index.html']);
  ensureLine(ppPath(root, '.gitignore'), 'proof/');
  const asked = { env, phase, approval, out };
  const compared = args.run ? await freshRuns(asked, args.before) : null;
  const report = build(root, phase, args.run);
  // Only once the page exists: a proof with no report to read is not left behind.
  if (compared) writeProof(root, approval, compared);
  sayVerdict(report, out);
  sayFiles(root, report, { args, out });
  const { verdict, sealed } = report.page.model;
  return { passed: (verdict === 'PASSED' && sealed) || !args.run };
};
