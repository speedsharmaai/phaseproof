// The sources: compose files, Kubernetes manifests and Helm values.
import type { ConfigFinding, Holding } from '../findings';
import { folderOf } from '../folders';
import { readCompose } from '../readers/compose';
import type { Read } from '../readers/read';
import { readHelm, readKube, type Workload } from '../readers/workloads';
import { unreadLines } from './manifest';

const held = <T>(file: string, { value, problems }: Read<T>, holding: (value: T) => Holding) => ({
  unread: unreadLines(file, problems),
  inputs: [file],
  holding: holding(value),
});

export const composeFinding = (file: string, text: string): ConfigFinding =>
  held(file, readCompose(text), (services) => ({
    kind: 'compose',
    compose: { file, folder: folderOf(file), services },
  }));

type Type = 'kubernetes' | 'helm';

const workloadsFinding = (file: string, type: Type, read: Read<Workload[]>): ConfigFinding =>
  held(file, read, (workloads) => ({
    kind: 'workloads',
    workloads: { file, folder: folderOf(file), type, workloads },
  }));

export const helmFinding = (file: string, text: string): ConfigFinding =>
  workloadsFinding(file, 'helm', readHelm(text));

export const kubeFinding = (file: string, text: string): ConfigFinding => {
  if (!text.includes('{{')) return workloadsFinding(file, 'kubernetes', readKube(text));
  const reason = 'a Helm template, which needs rendering first';
  return { unread: [{ file, reason }], inputs: [] };
};
