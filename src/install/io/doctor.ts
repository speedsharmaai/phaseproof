// What `doctor` says about the setup and the phase: a list of checks with one shape.
import { field } from '../../kernel';
import { isActive, loadState, PLUGIN_ROOT } from '../../phase/io';
import { fail, ok, warn, type Finding, type Setup, type Tracked } from '../finding';
import { approvalCheck, gateCommandsCheck, phaseFolderCheck } from './doctor-phase';
import { blockCheck, phasesFolderCheck, stackCheck, untrackedCheck } from './doctor-repo';
import { agentEnvCheck, nodeCheck, pluginCheck, repositoryCheck } from './doctor-setup';
import { configCheck, rolesCheck } from './doctor-config';
import { insideWorkTree } from './git';

type Check<At> = (at: At) => readonly Finding[];

const SETUP_CHECKS: readonly Check<Setup>[] = [
  nodeCheck,
  pluginCheck,
  agentEnvCheck,
  repositoryCheck,
];

const PHASE_CHECKS: readonly Check<Tracked>[] = [
  configCheck,
  rolesCheck,
  gateCommandsCheck,
  phaseFolderCheck,
  approvalCheck,
  stackCheck,
  blockCheck,
  untrackedCheck,
  phasesFolderCheck,
];

// The checks of a phase need a project that is tracked and says which phase it is on.
const phaseFindings = (setup: Setup): readonly Finding[] => {
  if (!isActive(setup.root)) return [warn('this project is not tracked. Run /phaseproof:kickoff')];
  const phase = field(loadState(setup.root), 'phase');
  if (typeof phase !== 'string' || !/^\d{1,3}$/.test(phase)) {
    return [
      fail(
        '.phaseproof/state.json has no valid phase number (open it with the Read tool; a shell command that names it is refused)',
      ),
    ];
  }
  const tracked = { ...setup, phase };
  return [
    ok(`tracking phase ${phase} in ${setup.root}`),
    ...PHASE_CHECKS.flatMap((c) => c(tracked)),
  ];
};

export type DoctorOptions = {
  readonly node?: string;
  readonly pluginRoot?: string;
  readonly env?: NodeJS.ProcessEnv;
};

export const doctor = (root: string, options: DoctorOptions = {}): Finding[] => {
  const { node = process.versions.node, env = process.env } = options;
  const { pluginRoot = process.env['CLAUDE_PLUGIN_ROOT'] || PLUGIN_ROOT } = options;
  const setup = { root, node, env, pluginRoot, inGit: insideWorkTree(root) };
  return [...SETUP_CHECKS.flatMap((check) => check(setup)), ...phaseFindings(setup)];
};
