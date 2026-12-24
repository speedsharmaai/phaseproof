// The services of a compose file.
import { entry, items, scalar, value, type Entry, type Node } from '../yaml';
import { problemAt, readDocuments, type Read } from './read';

export type Build = { readonly context: string; readonly line: number };

export type Service = {
  readonly name: string;
  readonly line: number;
  readonly image: string | undefined;
  readonly imageLine: number | undefined;
  readonly build: Build | null;
  readonly depends: readonly (string | undefined)[];
  readonly ports: readonly (string | undefined)[];
};

const buildOf = (build: Entry | undefined): Build | null => {
  if (!build) return null;
  const context = scalar(build.value) || scalar(value(build.value, 'context')) || '.';
  return { context, line: build.line };
};

const dependsOf = (node: Node | undefined): Service['depends'] => {
  if (node && 'list' in node) return node.list.map(scalar);
  return node && 'entries' in node ? node.entries.map((each) => each.key) : [];
};

const serviceOf = ({ key, line, value: service }: Entry): Service => {
  const image = entry(service, 'image');
  return {
    name: key,
    line,
    image: scalar(image?.value),
    imageLine: image?.line,
    build: buildOf(entry(service, 'build')),
    depends: dependsOf(value(service, 'depends_on')),
    ports: items(value(service, 'ports')).map(scalar),
  };
};

const servicesOf = (root: Node): Read<Service[]> => {
  const found = entry(root, 'services');
  if (!found) return { value: [], problems: [] };
  if ('entries' in found.value) {
    return { value: found.value.entries.map(serviceOf), problems: [] };
  }
  return { value: [], problems: [problemAt(found.line, 'services is not a map of names')] };
};

export const readCompose = (text: string): Read<Service[]> => readDocuments(text, servicesOf);
