// The faults that are on, written to disk at every change, and the log of all of them.
import { randomUUID } from 'node:crypto';
import { writeJson } from '../../../kernel/io';
import type { Fault, FaultEntry } from '../../scenarios/fault-types';
import { faultFile } from '../environment/records';

export type NewFault = Omit<Fault, 'id' | 'since' | 'scenario'>;

export type Ledger = {
  readonly log: readonly FaultEntry[];
  readonly active: () => readonly Fault[];
  readonly begin: (fault: NewFault, scenario: string) => Fault;
  readonly end: (fault: Fault, by: string) => void;
  // The fault never took hold, so no trace of it is kept.
  readonly drop: (fault: Fault) => void;
};

const now = (): string => new Date().toISOString();

const opened = ({ id, scenario, action, service, api, since }: Fault): FaultEntry => ({
  id,
  scenario,
  action,
  target: service ?? api,
  startedAt: since,
  endedAt: null,
  endedBy: null,
});

export const createLedger = (root: string): Ledger => {
  const active: Fault[] = [];
  const log: FaultEntry[] = [];
  const save = (): void => writeJson(faultFile(root), active);
  const remove = (fault: Fault): void => {
    active.splice(active.indexOf(fault), 1);
  };
  return {
    log,
    active: () => active,
    begin: (fault, scenario) => {
      const entry = { ...fault, id: randomUUID(), since: now(), scenario };
      active.push(entry);
      log.push(opened(entry));
      save();
      return entry;
    },
    end: (fault, by) => {
      remove(fault);
      save();
      const at = log.findIndex((entry) => entry.id === fault.id);
      const logged = log[at];
      if (logged) log.splice(at, 1, { ...logged, endedAt: now(), endedBy: by });
    },
    drop: (fault) => {
      remove(fault);
      log.splice(
        log.findIndex((entry) => entry.id === fault.id),
        1,
      );
      save();
    },
  };
};
