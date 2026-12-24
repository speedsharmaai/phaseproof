// The compose model: pulled for, rendered by docker, changed, and written for the create.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isRecord, parseJson } from '../../../kernel';
import { ensureLine } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { composeArgs, PROBE_IMAGE } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import { DOOR } from '../../environment/manifest-types';
import { at, fieldsOf, type Fields } from '../../environment/seal-fields';
import { composeFile } from './records';
import { fail, type Up } from './up-context';

export const pullProbeImage = async (up: Up): Promise<void> => {
  const { docker, stopper } = up.machine;
  if (docker.sync(['image', 'inspect', PROBE_IMAGE]).status === 0) return;
  up.out(`pulling ${PROBE_IMAGE} (the network is on until the containers are created)`);
  const pulled = await stopper.settle(docker.run(['pull', PROBE_IMAGE]));
  if (pulled.status !== 0) fail(up, `could not pull ${PROBE_IMAGE}: ${tail(pulled.stderr, 3)}`);
};

const modelOf = (text: string): Fields => {
  const model = parseJson(text);
  if (isRecord(model)) return model;
  throw new TypeError('docker compose printed no model');
};

// Only the door is reached from the host.
const withoutPorts = (model: Fields): Fields => {
  if (!isRecord(model['services'])) return model;
  const services = Object.entries(model['services']).map(([name, service]) => {
    if (name === DOOR || !isRecord(service)) return [name, service];
    const kept = Object.entries(service).filter(([key]) => key !== 'ports');
    return [name, Object.fromEntries(kept)];
  });
  return { ...model, services: Object.fromEntries(services) };
};

export const renderModel = async (up: Up): Promise<Fields> => {
  const { machine, manifest, project, abort, options } = up;
  const { root, docker, stopper } = machine;
  const args = composeArgs({ root, project }, manifest, ['config', '--format', 'json']);
  const result = await stopper.settle(docker.run(args, { signal: abort.signal }));
  if (result.status !== 0) {
    fail(up, `docker compose could not read the compose files:\n${tail(result.stderr, 10)}`);
  }
  const model = modelOf(result.stdout);
  if (at(fieldsOf(model['services']), DOOR, 'build')) {
    fail(
      up,
      'the door has a build section in the compose files, so it would be an image built here ' +
        'and not the pinned one. Remove it from the overlay or the project compose file',
    );
  }
  return withoutPorts(options.rewrite ? options.rewrite(model) : model);
};

export const writeModel = (root: string, model: Fields): string => {
  const file = composeFile(root);
  ensureLine(ppPath(root, '.gitignore'), 'cache/');
  mkdirSync(dirname(file), { recursive: true });
  rmSync(file, { force: true });
  writeFileSync(file, `${JSON.stringify(model)}\n`, { mode: 0o600 });
  return file;
};
