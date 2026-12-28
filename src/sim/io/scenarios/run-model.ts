// The changes a run makes to the rendered compose model: which image each service runs, and
// where it is built from.
import { isAbsolute, join, relative, resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { refuse } from '../../environment/refusal';
import type { Fields } from '../../environment/seal-fields';
import type { Image } from '../../scenarios/run-record';
import { propertyOf } from '../../scenarios/property';
import type { Plan } from './run-plan';

export type BeforeImages = {
  // The id of the image supplied for each service named with --before-image.
  readonly supplied: Readonly<Record<string, string>>;
  // The checkout of the base commit, or null to build the code as it is.
  readonly tree: string | null;
};

export type Rewritten = {
  readonly model: Fields;
  readonly built: Readonly<Record<string, Image>>;
};

type Named = { readonly name: string; readonly service: object };

type Changed = { readonly service: unknown; readonly built: Image | null };

const within = (root: string, path: string): string | null => {
  for (const base of new Set([resolve(root), realpathSync(root)])) {
    const rel = relative(base, resolve(path));
    if (!rel.startsWith('..') && !isAbsolute(rel)) return rel;
  }
  return null;
};

const fromSupplied = (plan: Plan, { name, service }: Named, id: string): Changed => {
  if (!propertyOf(service, 'build')) {
    refuse(`${name} is not built from the repo, so there is no before image to supply for it`);
  }
  const kept = Object.fromEntries(Object.entries(service).filter(([key]) => key !== 'build'));
  const ref = plan.options.images[name];
  return {
    service: { ...kept, image: id, pull_policy: 'never' },
    built: { how: 'image supplied, not built here', ...(ref === undefined ? {} : { ref }) },
  };
};

type Build = { readonly name: string; readonly build: object; readonly tree: string };

// The other folders a build reads. An image, an address or a folder outside the project is no part
// of the code that is compared, so it stays.
const movedExtras = (root: string, tree: string, extras: unknown): object => {
  const entries = Object.entries(Object(extras)).map(([name, from]) => {
    const rel = typeof from === 'string' && isAbsolute(from) ? within(root, from) : null;
    return [name, rel === null ? from : join(tree, rel)] as const;
  });
  return Object.fromEntries(entries);
};

const movedBuild = (plan: Plan, { name, build, tree }: Build): object => {
  const context = propertyOf(build, 'context');
  // Turned into text it would name a folder, under wherever phaseproof was started.
  if (typeof context !== 'string') throw new TypeError(`the build of ${name} has no context`);
  const rel = within(plan.machine.root, context);
  if (rel === null) {
    refuse(
      `the build context of ${name} is outside the project, so it cannot be checked out at ` +
        'the base commit',
    );
  }
  const extras = propertyOf(build, 'additional_contexts');
  return {
    ...build,
    context: join(tree, String(rel)),
    ...(extras ? { additional_contexts: movedExtras(plan.machine.root, tree, extras) } : {}),
  };
};

const builtHere = (plan: Plan, { name, service }: Named, tree: string | null): Changed => {
  const build = Object(propertyOf(service, 'build'));
  const image = `${plan.project}-${plan.tag}-${name}`.toLowerCase();
  const how = tree
    ? `built here from the base commit ${String(plan.base).slice(0, 12)}`
    : 'built here from the code as it is';
  const moved = tree ? { build: movedBuild(plan, { name, build, tree }) } : {};
  return { service: { ...service, ...moved, image }, built: { how } };
};

const changed = (
  plan: Plan,
  sources: BeforeImages,
  [name, service]: [string, unknown],
): Changed => {
  if (service === null || service === undefined) {
    throw new TypeError(`the rendered compose file has no settings for ${name}`);
  }
  const fields = Object(service);
  const id = sources.supplied[name];
  if (id) return fromSupplied(plan, { name, service: fields }, id);
  if (propertyOf(fields, 'build')) return builtHere(plan, { name, service: fields }, sources.tree);
  return { service, built: null };
};

export const rewriteModel = (plan: Plan, sources: BeforeImages, model: Fields): Rewritten => {
  const services = model['services'];
  const all = Object.entries(Object(services ?? {})).map(
    (entry) => [entry[0], changed(plan, sources, entry)] as const,
  );
  for (const name of Object.keys(sources.supplied)) {
    if (!propertyOf(services, name)) {
      refuse(
        `${name} is not a service of this simulation, so there is no before image to supply ` +
          'for it',
      );
    }
  }
  const built = Object.fromEntries(
    all.flatMap(([name, { built }]) => (built ? [[name, built] as const] : [])),
  );
  const next = Object.fromEntries(all.map(([name, { service }]) => [name, service]));
  return { model: services ? { ...model, services: next } : model, built };
};
