// Creates the containers and judges the seal before any of them runs.
import { renderedArgs } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import { reasonText } from '../../environment/seal';
import { at } from '../../environment/seal-fields';
import { archIssues } from './diagnostics';
import { judgeNow, type Judged } from './inspect';
import { fail, type Up } from './up-context';

const CREATE_TIMEOUT_MS = 900_000;

export const createContainers = async (up: Up, file: string): Promise<void> => {
  const { machine, project, abort } = up;
  const { root, docker, stopper } = machine;
  up.out(
    'creating the containers: images are pulled and built now, with the network on, and ' +
      'nothing runs yet',
  );
  const args = renderedArgs({ root, project }, file, ['create', '--build']);
  const options = { timeoutMs: CREATE_TIMEOUT_MS, signal: abort.signal };
  const created = await stopper.settle(docker.run(args, options));
  if (created.status === 0) return;
  fail(up, `docker compose could not create the simulation:\n${tail(created.stderr, 15)}`);
};

const noteSeal = (up: Up, seal: Judged): void => {
  const reasons = seal.reasons.map(reasonText);
  up.journal.note({
    created: seal.sealed ? seal.containers.length : 0,
    containers: seal.containers,
    reasons,
  });
  if (!seal.sealed && !up.options.online) {
    const listed = reasons.map((reason) => `  ${reason}`).join('\n');
    fail(up, `not sealed, and nothing was started:\n${listed}`);
  }
};

export const sealBeforeStart = (up: Up): void => {
  const seal = judgeNow(up.machine, up.project, up.door);
  noteSeal(up, seal);
  if (up.options.online) {
    up.journal.note({
      reasons: ['the network is on (--online), so this simulation is not sealed'],
    });
  } else {
    up.out(
      `inspected ${seal.containers.length} containers before starting: every field checked ` +
        'against what phaseproof allows',
    );
  }
  const images = seal.raw.map((container) => at(container, 'Config', 'Image')).filter(Boolean);
  for (const text of archIssues(up.machine.docker, images.map(String))) up.out(`warning: ${text}`);
};
