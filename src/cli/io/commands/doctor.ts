import { doctor as setupChecks, hostDiagnostics } from '../../../install/io';
import { browserDiagnostics, dockerDiagnostics } from '../../../sim/io';
import { providerDiagnostics } from '../../../reviews/io';
import { printed, printedAndRefused, type Outcome } from '../../outcome';
import type { Context } from '../context';
import { machineOf } from '../engine';

export const doctor = (root: string, _args: readonly string[], { engine }: Context): Outcome => {
  const findings = [
    ...setupChecks(root),
    ...providerDiagnostics(root),
    ...hostDiagnostics(root),
    ...dockerDiagnostics({ root, docker: engine.docker(root, null) }),
    ...browserDiagnostics(machineOf(engine, root), { node: String(process.versions.node) }),
  ];
  const shown = findings.map(({ level, text }) => `${level.padEnd(4)} ${text}`).join('\n');
  const failures = findings.filter((finding) => finding.level === 'FAIL').length;
  if (!failures) return printed(shown);
  return printedAndRefused(shown, `${failures} problem${failures === 1 ? '' : 's'} to fix`);
};
