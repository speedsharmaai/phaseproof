// The scenarios of one run, one after another against the same simulation.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../../../kernel';
import { renderedArgs } from '../../environment/compose';
import type { ScenarioEnd } from '../../scenarios/run-record';
import { keepCalls } from '../compare/keep-calls';
import { runScenario } from './play';
import type { Playable } from './run-context';
import type { Ready } from './run-load';
import type { Plan } from './run-plan';
import { warmMocks } from './run-warm';
import type { Out } from './run-env';

// Asked before each scenario, so a call of an earlier one is not counted again.
type Clearing = { readonly compose: readonly string[]; readonly name: string; readonly out: Out };

const clearJournals = (plan: Plan, { compose, name, out }: Clearing): void => {
  for (const [api, mock] of Object.entries(plan.manifest.mocks ?? {})) {
    const cleared = plan.machine.docker.sync([
      ...compose,
      'exec',
      '-T',
      mock.service,
      'curl',
      '-s',
      '-f',
      '-X',
      'DELETE',
      `http://localhost:${mock.port}/__admin/requests`,
    ]);
    if (cleared.status === 0) continue;
    out(`mock ${api}: its list of calls could not be cleared, so ${name} may count earlier ones`);
  }
};

type PlayAll = Playable & { readonly out: Out };

const playOne = async (
  plan: Plan,
  { context, out }: PlayAll,
  { name, file, scenario }: Ready,
): Promise<ScenarioEnd> => {
  const played = await plan.machine.stopper.settle(runScenario(context, { name, scenario }, out));
  const calls = keepCalls(context, name);
  // Kept beside what the steps saw, so a report shows the scenario as it ran and not as the file
  // reads later.
  const text = `${JSON.stringify(scenario)}\n`;
  mkdirSync(join(context.dir, name), { recursive: true });
  writeFileSync(join(context.dir, name, 'scenario.json'), text);
  const kept = Object.keys(calls).length ? { calls } : {};
  return { file, def: sha256(text), ...played, ...kept };
};

export const playAll = async (
  plan: Plan,
  playing: Playable,
  out: Out,
): Promise<readonly ScenarioEnd[]> => {
  const { machine, manifest, project, scenarios, options } = plan;
  const compose = renderedArgs({ root: machine.root, project }, playing.context.file, []);
  // Ahead of the loop that empties each mock's journal, so a warm-up is never listed as a call
  // the app made.
  if (!options.online) {
    await machine.stopper.settle(warmMocks({ machine, manifest, compose }, out));
  }
  const results: ScenarioEnd[] = [];
  for (const loaded of scenarios) {
    out(`scenario ${loaded.name}: ${String(loaded.scenario['title'])}`);
    clearJournals(plan, { compose, name: loaded.name, out });
    results.push(await playOne(plan, { ...playing, out }, loaded));
  }
  return results;
};
