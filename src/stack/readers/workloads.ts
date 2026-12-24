// What Kubernetes manifests and Helm values run.
import { entry, items, scalar, value, type Entry, type Node } from '../yaml';
import { readDocuments, type Read } from './read';

export type Workload = {
  readonly name: string | undefined;
  readonly line: number;
  readonly image: string | undefined;
  readonly imageLine: number;
  readonly kind?: string;
};

const WORKLOADS = /^(Deployment|StatefulSet|DaemonSet|Job|CronJob)$/;

// A CronJob keeps its pod one template further down.
const podOf = (spec: Node | undefined): Node | undefined =>
  value(value(value(value(spec, 'jobTemplate'), 'spec'), 'template'), 'spec') ??
  value(value(spec, 'template'), 'spec');

const containersOf = (node: Node): readonly Workload[] => {
  const kind = scalar(value(node, 'kind'));
  if (kind === undefined || !WORKLOADS.test(kind)) return [];
  const name = entry(value(node, 'metadata'), 'name');
  return items(value(podOf(value(node, 'spec')), 'containers')).flatMap((container) => {
    const image = entry(container, 'image');
    if (!name || !image) return [];
    const found = { name: scalar(name.value), line: name.line };
    return [{ ...found, image: scalar(image.value), imageLine: image.line, kind }];
  });
};

export const readKube = (text: string): Read<Workload[]> =>
  readDocuments(text, (node) => ({ value: [...containersOf(node)], problems: [] }));

const chartOf = ({ key, line, value: chart }: Entry): readonly Workload[] => {
  const image = entry(chart, 'image');
  if (!image || scalar(value(chart, 'enabled')) === 'false') return [];
  const repository = scalar(image.value) ?? scalar(value(image.value, 'repository'));
  if (!repository) return [];
  const imageLine = entry(image.value, 'repository')?.line ?? image.line;
  return [{ name: key, line, image: repository, imageLine }];
};

export const readHelm = (text: string): Read<Workload[]> =>
  readDocuments(text, (root) => ({
    value: 'entries' in root ? root.entries.flatMap(chartOf) : [],
    problems: [],
  }));
