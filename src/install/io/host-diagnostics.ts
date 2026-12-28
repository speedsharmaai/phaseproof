// What `doctor` says about the other tools phaseproof was installed for.
import { allowState, installedHosts, loadProviders } from '../../phase/io';
import { firstReviewer } from '../../reviews/io';
import { fail, ok, warn, type Finding } from '../finding';
import { hostProblems } from './host-problems';

const CODEX_TRUST =
  'Codex runs project hooks only for a trusted project and after you review them with /hooks. ' +
  'phaseproof cannot check that; if code is not closed in Codex, look there first';

const unfetched = (root: string, kind: string): Finding[] => {
  const first = firstReviewer(root, kind);
  if (!first) return [];
  const provider = loadProviders(root).providers[first.provider];
  if (provider && allowState(root, provider, first.provider) === 'allowed') return [];
  return [
    warn(
      `no provider is allowed for the first ${kind} review (${first.provider}). The owner runs phaseproof allow ${first.provider}; until then nobody can fetch it`,
    ),
  ];
};

export const hostDiagnostics = (root: string): Finding[] => {
  const hosts = installedHosts(root);
  if (!hosts.length) return [];
  return [
    ok(`hosts installed in this project: ${hosts.join(', ')}`),
    ...hostProblems(root).map(fail),
    ...(hosts.includes('codex') ? [warn(CODEX_TRUST)] : []),
    ...['docs', 'code'].flatMap((kind) => unfetched(root, kind)),
  ];
};
