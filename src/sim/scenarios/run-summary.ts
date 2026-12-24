// What `sim run` says once it is over.
import type { RunRecord } from './run-record';

type Out = (line: string) => void;

const counted = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const sealLine = ({ online, seal }: RunRecord): string => {
  if (online) return 'network: ON, not sealed. This run is never proof.';
  const start = seal.start.sealed ? 'sealed at the start' : 'not sealed at the start';
  const end = seal.end.sealed ? 'sealed at the end' : 'NOT sealed at the end';
  return `seal: ${start}, ${end}`;
};

const sayBrowser = ({ browser }: RunRecord, out: Out): void => {
  if (!browser) return;
  if (!browser.sealed) {
    out('browser: NOT sealed (it ran on this machine). This run is never proof.');
    return;
  }
  const image = String(browser.imageId).slice(0, 19);
  out(
    `browser: in a container on the sealed network (Playwright ${browser.playwright}, image ` +
      `${image})`,
  );
};

const sayEvidence = ({ evidence, run }: RunRecord, out: Out): void => {
  if (!evidence) return;
  const n = (kind: string): number => evidence.filter((entry) => entry.kind === kind).length;
  const traces = n('trace') ? `, ${counted(n('trace'), 'trace')}` : '';
  const large = evidence.some((entry) => entry.large)
    ? ' (a video over 50 MB is kept but is not for embedding)'
    : '';
  out(
    `evidence: ${counted(n('video'), 'video')}, ${counted(n('screenshot'), 'screenshot')}` +
      `${traces} in .phaseproof/cache/sim/${run}/evidence/${large}`,
  );
};

const recordLine = ({ online, counts, run, why }: RunRecord): string => {
  const file = `record: .phaseproof/runs/sim/${run}.json`;
  if (online) {
    const called = Object.values(online.addresses).join(', ');
    return `${file}, not sealed, not proof (addresses called: ${called})`;
  }
  if (counts) return `${file}, code and seal unchanged during the run`;
  return `${file}, CANNOT COUNT AS PROOF: ${why.join('; ')}`;
};

// Answers whether the run holds.
export const summary = (record: RunRecord, out: Out): boolean => {
  const steps = record.scenarios.flatMap((scenario) => scenario.steps);
  const failed = record.scenarios.filter((scenario) => !scenario.ok).map(({ name }) => name);
  const count = record.scenarios.length;
  out(
    `sim run (${record.role}): ${counted(count, 'scenario')}, ${steps.length} steps, ` +
      `${failed.length ? `FAILED: ${failed.join(', ')}` : 'all ok'}`,
  );
  out(sealLine(record));
  sayBrowser(record, out);
  sayEvidence(record, out);
  for (const [service, image] of Object.entries(record.images)) {
    const ref = image.ref ? ` (${image.ref})` : '';
    out(`image ${service}: ${image.how}${ref} ${String(image.id).slice(0, 19)}`);
  }
  out(recordLine(record));
  return failed.length === 0 && (record.counts || Boolean(record.online));
};
