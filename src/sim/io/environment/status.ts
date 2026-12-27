// `sim status [--calls <api>]`.
import { existsSync } from 'node:fs';
import { readJson } from '../../../kernel/io';
import { doorSpec } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import { refuse } from '../../environment/refusal';
import { reasonText, serviceOf } from '../../environment/seal';
import { at, fieldsOf } from '../../environment/seal-fields';
import { containerLine, faultText, lastRunText, wholeText } from '../../environment/status';
import { parseJournal, type JournalCall } from '../../scenarios/journal';
import { containerIds, inspect, judgeNow } from './inspect';
import { loadOrRefuse } from './load';
import type { Machine } from './machine';
import { projectName } from './project';
import { activeFaults, composeFile, recordFile } from './records';

const USAGE = 'usage: phaseproof sim status [--calls <api>]';

type Status = {
  readonly machine: Machine;
  readonly out: (line: string) => void;
  readonly manifest: Manifest;
  readonly project: string;
  readonly saved: unknown;
  readonly live: readonly unknown[];
  readonly faults: readonly unknown[];
};

const callsAsked = (args: readonly string[]): string | null => {
  const calls = args[0] === '--calls' ? args[1] : null;
  if (args.length && (args[0] !== '--calls' || !calls || args.length > 2)) refuse(USAGE);
  return calls ?? null;
};

const stoppedStatus = (status: Status, calls: string | null): void => {
  const { machine, out, project, saved } = status;
  if (existsSync(composeFile(machine.root))) {
    out(
      'a compose model from an earlier run is still on disk (for an online run it holds the ' +
        'keys your environment gave the app); phaseproof sim down removes it',
    );
  }
  out(`no simulation is running (compose project ${project})`);
  out(lastRunText(saved));
  const after = at(saved, 'after');
  if (after) out(wholeText(after));
  if (calls) refuse(`the mock for ${calls} is not running`);
};

const networkText = (status: Status): string => {
  const { machine, project, manifest, saved } = status;
  const seal = judgeNow(machine, project, doorSpec(manifest.door));
  if (seal.sealed && at(saved, 'sealed')) {
    const probed = Object.values(fieldsOf(at(saved, 'probe'))).length;
    return `network: sealed (checked ${at(saved, 'at')}, probe ${probed ? 'passed' : 'not recorded'})`;
  }
  const why = seal.sealed
    ? ': no passing seal check is recorded for this run'
    : `: ${seal.reasons.map(reasonText).join('; ')}`;
  return `network: not sealed${why}`;
};

const mockBox = ({ manifest, live }: Status, api: string): unknown => {
  const mocks = manifest.mocks ?? {};
  const mock = mocks[api];
  const box = mock && live.find((container) => serviceOf(container) === mock.service);
  if (box) return box;
  return refuse(
    `${api} is not a mocked API of this simulation (mocks: ` +
      `${Object.keys(mocks).join(', ') || 'none'}), or its container is not running`,
  );
};

const journalOf = (status: Status, api: string): readonly JournalCall[] => {
  const box = mockBox(status, api);
  const url = `http://localhost:${status.manifest.mocks?.[api]?.port}/__admin/requests`;
  const result = status.machine.docker.sync(['exec', String(at(box, 'Id')), 'curl', '-s', url]);
  try {
    return parseJournal(result.stdout);
  } catch (error) {
    const said = error ? tail(result.stderr || result.stdout, 2) : '';
    return refuse(`the ${api} mock did not return its request journal (${said})`);
  }
};

const runningStatus = (status: Status, calls: string | null): void => {
  const { out, project, live, faults } = status;
  out(`compose project ${project}`);
  for (const container of live) out(containerLine(container));
  out(networkText(status));
  if (!faults.length) out('faults: none active');
  if (!calls) return;
  const seen = journalOf(status, calls);
  out(`${calls}: ${seen.length} request${seen.length === 1 ? '' : 's'}`);
  for (const { method, url, status: code } of seen) out(`  ${method} ${url} -> ${code}`);
};

export const simStatus = (
  machine: Machine,
  args: readonly string[],
  out: (line: string) => void,
): void => {
  const manifest = loadOrRefuse(machine.root);
  const project = projectName(machine.root);
  const calls = callsAsked(args);
  const live = inspect(machine, containerIds(machine, project));
  const saved = readJson(recordFile(machine.root), null);
  const faults = activeFaults(machine.root);
  if (faults.length) {
    const listed = faults.map((fault) => `  ${faultText(fault)}`).join('\n');
    out(
      'ACTIVE FAULTS (a run was cut off before it could undo them; phaseproof sim down clears ' +
        `them):\n${listed}`,
    );
  }
  const status = { machine, out, manifest, project, saved, live, faults };
  if (live.length) runningStatus(status, calls);
  else stoppedStatus(status, calls);
};
