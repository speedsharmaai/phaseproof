import { mkdirSync } from 'node:fs';
import { refuse } from '../../../closing';
import { addUnionMerge } from '../../../closing/io';
import { writeJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { findRoot, isActive, loadConfig } from '../../../phase/io';
import { initArgs } from '../../init-args';
import { printed, type Outcome } from '../../outcome';

const alreadyTracked = (args: readonly string[]): Outcome =>
  printed(
    args.includes('--check')
      ? 'already tracked, checks not changed. Edit "checks" in .phaseproof/config.json; the owner approves again after.'
      : 'already tracked. Run: phaseproof status',
  );

export const init = (root: string, args: readonly string[]): Outcome => {
  if (isActive(root)) return alreadyTracked(args);
  const tracked = findRoot(root);
  if (tracked !== root) {
    refuse(
      `already tracked at ${tracked}. Run phaseproof from there; one project has one .phaseproof/ folder`,
    );
  }
  const { checks, phase } = initArgs(args);
  writeJson(ppPath(root, 'config.json'), { ...loadConfig(root), checks });
  writeJson(ppPath(root, 'state.json'), { version: 1, phase });
  for (const folder of ['reviews', 'approvals', 'gates', 'runs', 'blocks']) {
    mkdirSync(ppPath(root, folder), { recursive: true });
  }
  addUnionMerge(root);
  const hint = checks.length ? '' : '. Add your test/typecheck commands to .phaseproof/config.json';
  return printed(`tracking started at phase ${phase}${hint}`);
};
