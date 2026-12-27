import { baseOf, codeFingerprint, runChecks } from '../../gate/io';
import type { CheckResult } from '../../gate';
import { gitHead, readJson, writeJson } from '../../kernel/io';
import { approvalFile, runFile } from '../../phase';
import { gateRuns, loadConfig } from '../../phase/io';
import { refuse } from '../refusal';

export const checkResults = (root: string, phase: string): CheckResult[] => {
  const commands = [...loadConfig(root).checks, ...gateRuns(root, phase)];
  if (!commands.length) {
    refuse(
      'no checks configured. Add commands to "checks" in .phaseproof/config.json, or to **Gate runs:** in the phase scope',
    );
  }
  const results = runChecks(root, commands);
  const base = baseOf(readJson(approvalFile(root, phase), null));
  const fingerprint = base ? codeFingerprint(root, base) : null;
  writeJson(runFile(root, phase), {
    phase,
    ranAt: new Date().toISOString(),
    head: gitHead(root),
    results,
    ...(fingerprint ? { base, fingerprint } : {}),
  });
  return results;
};
