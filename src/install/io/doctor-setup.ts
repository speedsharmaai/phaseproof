// Node, the plugin's own files, the agent settings in the environment and the repository.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fail, ok, warn, type Finding, type Setup } from '../finding';
import { git, hasGit } from './git';

export const nodeCheck = ({ node }: Setup): Finding[] => {
  const major = Number(`${node}`.split('.')[0]);
  if (major >= 20) return [ok(`Node ${node}`)];
  return [fail(`Node ${node} is too old. phaseproof needs Node 20 or later on PATH`)];
};

export const pluginCheck = ({ pluginRoot }: Setup): Finding[] =>
  existsSync(join(pluginRoot, 'hooks', 'hooks.json'))
    ? [ok('plugin hooks file found')]
    : [fail(`no hooks/hooks.json under ${pluginRoot}. Reinstall the plugin`)];

const isForced = (env: Setup['env']): boolean => {
  const forced = env['CLAUDE_CODE_SUBAGENT_MODEL_FORCE'];
  return Boolean(forced) && forced !== '0' && forced?.toLowerCase() !== 'false';
};

export const agentEnvCheck = ({ env }: Setup): Finding[] => {
  const model = env['CLAUDE_CODE_SUBAGENT_MODEL'];
  const effort = env['CLAUDE_CODE_SUBAGENT_EFFORT'];
  const forced =
    `CLAUDE_CODE_SUBAGENT_MODEL_FORCE is set, so Claude Code ignores the reviewers' model: opus ` +
    `and runs them on ${model || 'the session model'}. Unset it to keep reviews on a stronger ` +
    'model than the builder';
  const overridden =
    `CLAUDE_CODE_SUBAGENT_MODEL is set to ${model}, which can override the model of every ` +
    'agent, including the roles in .phaseproof/config.json. Unset it to run the reviewers on ' +
    'the model you chose';
  const slowed =
    `CLAUDE_CODE_SUBAGENT_EFFORT is set to ${effort}, which can override the effort of every ` +
    'agent, including the roles in .phaseproof/config.json. Unset it to run the reviewers at ' +
    'the effort you chose';
  return [
    ...(isForced(env) ? [warn(forced)] : []),
    ...(model && !isForced(env) ? [warn(overridden)] : []),
    ...(effort ? [warn(slowed)] : []),
  ];
};

export const repositoryCheck = ({ root, inGit }: Setup): Finding[] => {
  if (!hasGit(root)) {
    return [
      warn('git was not found. The shell guard, test guard, review record and budget need it'),
    ];
  }
  if (!inGit) {
    return [
      warn(
        'this folder is not a git repository. The shell guard, test guard, review record and budget need one',
      ),
    ];
  }
  if (git(root, ['rev-parse', '-q', '--verify', 'HEAD']).status !== 0) {
    return [
      warn(
        'the repository has no commits yet. Commit once so approvals have a base to compare against',
      ),
    ];
  }
  return [ok('git repository with history')];
};
