// phaseproof proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...
import { join } from 'node:path';
import { compare, lastCompareFile } from '../sim/compare.mjs';
import { ReportRefusal } from './build.mjs';
import { checkOut, writeOut, writeReport, writeSingle, writeZip } from './output.mjs';
import { approvalId, dropProof, writeProof } from './record.mjs';
import { approvalFile, currentPhase, ensureLine, ppPath, readJson } from '../project.mjs';

export const USAGE = 'usage: phaseproof proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...';

export function parseProofArgs(args) {
  const o = { run: true, zip: false, single: false, out: null, before: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--no-run') o.run = false;
    else if (args[i] === '--zip') o.zip = true;
    else if (args[i] === '--single-file') o.single = true;
    else if (args[i] === '--out' && args[i + 1] && !args[i + 1].startsWith('--') && o.out === null) o.out = args[++i];
    else if (args[i] === '--before-image' && args[i + 1]) o.before.push(args[i], args[++i]);
    else throw new ReportRefusal(USAGE);
  }
  if (!o.run && o.before.length) throw new ReportRefusal('--no-run starts nothing, so it takes no --before-image');
  return o;
}

export async function proofCommand(root, args, out) {
  const o = parseProofArgs(args);
  const phase = currentPhase(root);
  const approval = readJson(approvalFile(root, phase), null);
  if (!approval) throw new ReportRefusal(`phase ${phase} is not approved. A proof compares with the approval's base commit, so the owner approves first`);
  // Before the long run, so a folder that will be refused is refused now.
  if (o.out !== null) checkOut(root, o.out, ['index.html']);
  ensureLine(ppPath(root, '.gitignore'), 'proof/');
  if (o.run) {
    // An attempt that is cut off, or cannot start, leaves no earlier pass behind.
    dropProof(root, phase);
    const compared = await compare(root, o.before, out);
    const now = readJson(approvalFile(root, phase), null);
    if (!now || approvalId(now) !== approvalId(approval)) throw new ReportRefusal('the phase was approved again while this ran, so no proof record was written. Run phaseproof proof again');
    writeProof(root, approval, compared);
  }
  const record = readJson(lastCompareFile(root, phase), null);
  if (!record) throw new ReportRefusal(`no run is recorded for phase ${phase} yet, so there is nothing to build from. Run phaseproof proof without --no-run`);
  const report = writeReport(root, phase, record);
  const { model, unread } = report.page;
  const passed = model.verdict === 'PASSED' && model.sealed;
  out(`--- report\nverdict: ${model.verdict}${model.sealed ? '' : ', NOT SEALED'}. ${model.cases.filter((c) => c.status === 'passed').length} of ${model.cases.length} cases passed.`);
  for (const c of model.cases) if (c.status !== 'passed') out(`  ${c.name}: ${c.reason}`);
  for (const note of model.notes) out(`note: ${note}`);
  if (unread.length) out(`warning: ${unread.length} env file(s) could not be read`);
  out(`report: ${join(report.dir, 'index.html')}`);
  if (o.zip) out(`zip: ${writeZip(root, phase, report)}`);
  if (o.single) out(`single file: ${writeSingle(root, phase, report)}`);
  if (o.out !== null) out(`copy: ${join(writeOut(root, o.out, report), 'index.html')}`);
  return { passed: passed || !o.run };
}
