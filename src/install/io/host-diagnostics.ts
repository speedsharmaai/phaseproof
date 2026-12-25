import { allowState, loadProviders } from '../../lib/providers.mjs';
import { firstReviewer } from '../../reviews/io/index.ts';
import { hostProblems, installedHosts } from './install';

export function hostDiagnostics(root) {
  const hosts = installedHosts(root);
  if (!hosts.length) return [];
  const out = [{ level: 'ok', text: `hosts installed in this project: ${hosts.join(', ')}` }];
  for (const text of hostProblems(root)) out.push({ level: 'FAIL', text });
  if (hosts.includes('codex')) out.push({ level: 'warn', text: 'Codex runs project hooks only for a trusted project and after you review them with /hooks. phaseproof cannot check that; if code is not closed in Codex, look there first' });
  for (const kind of ['docs', 'code']) {
    const first = firstReviewer(root, kind);
    const provider = first && loadProviders(root).providers[first.provider];
    if (first && (!provider || allowState(root, provider, first.provider) !== 'allowed')) out.push({ level: 'warn', text: `no provider is allowed for the first ${kind} review (${first.provider}). The owner runs phaseproof allow ${first.provider}; until then nobody can fetch it` });
  }
  return out;
}
