import { field } from '../../kernel';
import { readHosts } from '../../phase/io';
import type { HostName } from '../host-config';
import { hostProblems } from './host-problems';
import { planFor, refuseStaleEntry, type Planned } from './plan';
import { writeHost } from './write-host';

const DAMAGED =
  '.phaseproof/approvals/hosts.json cannot be read. Restore it from git. If it is gone for good, ' +
  "remove phaseproof's entry from the tool's hook config by hand, delete hosts.json, then run " +
  'install again';

const announcement = (files: readonly Planned[]): string =>
  `phaseproof will write ${files.length} file${files.length === 1 ? '' : 's'} in this project:\n` +
  `${files.map((file) => `  ${file.path}  ${file.what}`).join('\n')}\n` +
  'It writes nothing in your home folder.';

const confirmInstalled = (root: string, host: HostName, out: (text: string) => void): void => {
  const [problem] = hostProblems(root);
  if (problem !== undefined) throw new Error(`${host} is installed but ${problem}`);
  out(`${host} is already installed here. Nothing was written.`);
};

export const installHost = (root: string, host: HostName, out: (text: string) => void): void => {
  const known = readHosts(root);
  if (known.damaged) throw new Error(DAMAGED);
  if (field(known.hosts, host)) return confirmInstalled(root, host, out);
  const files = planFor(root, host);
  refuseStaleEntry(root, host);
  out(announcement(files));
  writeHost(root, { host, files, hosts: known.hosts });
  out(`${host} installed.`);
};
