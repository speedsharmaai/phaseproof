import { join } from 'node:path';
import { isRecord, parseJson } from '../../../kernel';
import { tail } from '../../environment/docker-client';
import type { Services } from '../../environment/overlay-rules';
import type { Docker } from './docker';
import { projectName } from './project';

const TIMEOUT_MS = 60_000;

const isServices = (value: unknown): value is Services =>
  isRecord(value) && Object.values(value).every(isRecord);

// A model that cannot be read stops the caller: an empty one would have nothing to refuse.
export const servicesOf = (text: string): Services => {
  const model = parseJson(text);
  const services = isRecord(model) ? (model['services'] ?? {}) : undefined;
  if (isServices(services)) return services;
  throw new Error('docker compose printed a model with no readable services');
};

export const mergedModel = (
  { root, docker }: { readonly root: string; readonly docker: Docker },
  files: readonly string[],
): Services => {
  const listed = files.flatMap((file) => ['-f', join(root, file)]);
  const asked = ['compose', '-p', projectName(root), '--project-directory', root, ...listed];
  const result = docker.sync([...asked, 'config', '--format', 'json'], TIMEOUT_MS);
  if (result.status !== 0) {
    const why = tail(result.stderr, 1);
    throw new Error(`docker compose could not read ${files.join(', ')}: ${why}`);
  }
  return servicesOf(result.stdout);
};
