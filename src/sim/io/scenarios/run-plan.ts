// What is checked before a run makes anything.
import { randomBytes } from 'node:crypto';
import { readJson } from '../../../kernel/io';
import { approvalFile } from '../../../phase';
import { currentPhase, proofRequired } from '../../../phase/io';
import { refuse } from '../../environment/refusal';
import type { RunArgs } from '../../scenarios/run-args';
import { propertyOf } from '../../scenarios/property';
import type { References } from '../browser/references';
import { containerIds } from '../environment/inspect';
import type { Machine } from '../environment/machine';
import type { Online } from '../environment/online';
import { projectName } from '../environment/project';
import { activeFaults } from '../environment/records';
import type { RunEnv } from './run-env';
import { loadRun, type ToRun } from './run-load';
import { signedDocker } from './run-signature';
import type { Worktree } from './run-worktree';

export type Options = Omit<RunArgs, 'online'> & {
  readonly online?: Online | null | undefined;
  // The checkout of the base commit, when one run of several already made it.
  readonly worktree?: Worktree | null | undefined;
  readonly references?: References | null | undefined;
};

export type Approved = {
  readonly phase: string | null;
  readonly approval: unknown;
  readonly base: unknown;
  readonly isRequired: boolean;
};

export type Plan = ToRun &
  Approved & {
    readonly env: RunEnv;
    readonly options: Options;
    readonly machine: Machine;
    readonly project: string;
    readonly tag: 'online' | 'before' | 'after';
    readonly runId: string;
  };

const approvedOf = (root: string): Approved => {
  const phase = currentPhase(root);
  const approval = phase ? readJson(approvalFile(root, phase), null) : null;
  const base = propertyOf(approval, 'base') ?? propertyOf(approval, 'head') ?? null;
  return {
    phase,
    approval,
    base,
    isRequired: Boolean(phase) && proofRequired(root, String(phase)),
  };
};

const isSigned = ({ isRequired, approval }: Approved): boolean =>
  isRequired && Boolean(propertyOf(approval, 'proof'));

const stuckText = (stuck: readonly unknown[]): string =>
  stuck
    .map((fault) => {
      const target = propertyOf(fault, 'service') ?? propertyOf(fault, 'api');
      return `${String(propertyOf(fault, 'action'))} ${String(target)}`;
    })
    .join(', ');

const refuseBusy = (machine: Machine, project: string): void => {
  const stuck = activeFaults(machine.root);
  if (stuck.length) {
    refuse(
      `a fault is still active from an earlier run (${stuckText(stuck)}). Run phaseproof sim ` +
        'down to clear it, then run this again',
    );
  }
  if (containerIds(machine, project).length) {
    refuse(
      `a simulation of this project already exists (compose project ${project}). Run ` +
        'phaseproof sim down first',
    );
  }
};

const tagOf = ({ online, ref }: Options): Plan['tag'] => {
  if (online) return 'online';
  return ref === 'base' ? 'before' : 'after';
};

export const planRun = (env: RunEnv, options: Options, out: (line: string) => void): Plan => {
  const { root, stopper } = env;
  const toRun = loadRun(root, options.names);
  const approved = approvedOf(root);
  const { phase, approval, base } = approved;
  if (options.ref === 'base' && !base) {
    refuse('this phase has no approval yet, so it has no base commit: only --ref head can run');
  }
  if (!approval) {
    out(
      'this phase is not approved yet, so this runs the code as it is (--ref head) and cannot ' +
        'count as proof',
    );
  }
  const project = projectName(root);
  const docker =
    isSigned(approved) && !options.online
      ? signedDocker(env, String(phase), approval)
      : env.docker(null);
  const machine = { root, stopper, docker };
  refuseBusy(machine, project);
  const tag = tagOf(options);
  const runId = `phase-${phase ?? 'none'}-${tag}-${randomBytes(4).toString('hex')}`;
  return { ...toRun, ...approved, env, options, machine, project, tag, runId };
};
