// The record of one `sim up`, built up as each step learns something, and written when it starts,
// fails or ends.
import { writeJson } from '../../../kernel/io';
import { currentPhase } from '../../../phase/io';
import { sealedNetwork } from '../../environment/compose';
import { recordFile } from './records';

export type UpRecord = {
  readonly run: string;
  readonly phase: string | null;
  readonly project: string;
  readonly at: string;
  readonly sealed: boolean;
  readonly network: string;
  readonly containers: readonly unknown[];
  readonly reasons: readonly string[];
  readonly probe: Readonly<Record<string, string>> | null;
  readonly created?: number;
  readonly inspections?: { readonly beforeStart: number; readonly afterHealthy: number };
};

export type Journal = {
  readonly note: (facts: Partial<UpRecord>) => void;
  readonly record: () => UpRecord;
  readonly save: (changes?: Partial<UpRecord>) => void;
};

export const openJournal = (root: string, project: string, run: string): Journal => {
  const first: UpRecord = {
    run,
    phase: currentPhase(root),
    project,
    at: new Date().toISOString(),
    sealed: false,
    network: sealedNetwork(project),
    containers: [],
    reasons: [],
    probe: null,
  };
  const facts: Partial<UpRecord>[] = [];
  const record = (): UpRecord =>
    facts.reduce<UpRecord>((all, more) => ({ ...all, ...more }), first);
  return {
    note: (more) => void facts.push(more),
    record,
    save: (changes = {}) => writeJson(recordFile(root), { ...record(), ...changes }),
  };
};
