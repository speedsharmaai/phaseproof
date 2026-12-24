// What sim status says, worded from what was inspected and what was saved.
import { isRecord } from '../../kernel';
import { at, listOf } from './seal-fields';
import { serviceOf } from './seal';

export const faultText = (fault: unknown): string => {
  // A damaged record stops the command, as a list of faults that cannot be read must.
  if (fault === null) throw new TypeError('the record of active faults holds an empty entry');
  const target = at(fault, 'service') ?? `the ${at(fault, 'api')} mock`;
  const since = `since ${at(fault, 'since')}, scenario ${at(fault, 'scenario') || 'none'}`;
  return `${at(fault, 'action')} ${target} (${since})`;
};

const isWhole = (service: unknown): boolean => {
  const health = at(service, 'health');
  if ((health ?? at(service, 'state')) === 'healthy') return true;
  return at(service, 'state') === 'exited' && health === null;
};

// How the system ended, as the run noted it before it tore the simulation down.
export const wholeText = (after: unknown): string => {
  const listed = at(after, 'services');
  if (!Array.isArray(listed)) throw new TypeError('the record names no services');
  const services: readonly unknown[] = listed;
  const bad = services.filter((service) => !isWhole(service));
  const named = bad.map(
    (service) => `${at(service, 'service')} (${at(service, 'health') ?? at(service, 'state')})`,
  );
  const health = bad.length ? `NOT healthy: ${named.join(', ')}` : 'all healthy';
  const faults = at(after, 'faults');
  return (
    `at the end of the last run: ${services.length} services, ${health}; ` +
    (faults ? `${faults} faults still active` : 'no active faults')
  );
};

const sealText = (saved: unknown): string => {
  const reasons = listOf(at(saved, 'reasons'));
  const why = reasons.length ? `: ${reasons.join('; ')}` : '';
  return `last run: ${at(saved, 'sealed') ? 'sealed' : 'not sealed'} at ${at(saved, 'at')}${why}`;
};

export const lastRunText = (saved: unknown): string => {
  const interrupted = isRecord(saved) ? saved['interrupted'] : undefined;
  if (interrupted) {
    return `last run: interrupted at ${interrupted}, before it finished; what it left was removed`;
  }
  return saved ? sealText(saved) : 'no run is recorded';
};

const stateText = (container: unknown): string => {
  const health = at(container, 'State', 'Health');
  if (health) return ` (${at(health, 'Status')})`;
  if (at(container, 'State', 'Status') !== 'exited') return '';
  return ` (exit ${at(container, 'State', 'ExitCode')})`;
};

export const containerLine = (container: unknown): string =>
  `  ${serviceOf(container).padEnd(16)} ${at(container, 'State', 'Status')}${stateText(container)}`;
