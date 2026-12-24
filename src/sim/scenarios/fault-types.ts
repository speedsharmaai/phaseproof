// A fault a scenario puts on the simulation, and what undoes it.
import { sealedNetwork } from '../environment/compose';

export class FaultError extends Error {
  declare readonly why: string;

  constructor(why: string, message: string) {
    super(message);
    Object.assign(this, { why });
  }
}

// What each action that starts a fault is undone by.
export const UNDO: Readonly<Record<string, string>> = {
  stop: 'start',
  pause: 'resume',
  disconnect: 'connect',
};

export const startedBy = (action: unknown): string | undefined =>
  Object.keys(UNDO).find((start) => UNDO[start] === action);

// stop is a kill: the process dies at once with no chance to step down, which is what a crashed
// machine does.
const COMMANDS: Readonly<Record<string, string>> = {
  stop: 'kill',
  start: 'start',
  pause: 'pause',
  resume: 'unpause',
};

export const dockerArgs = (action: string, id: string): readonly string[] => {
  const command = COMMANDS[action];
  if (!command) throw new TypeError(`docker has no command for the action ${action}`);
  return [command, id];
};

// The record kept while a fault is on, in the file `sim status` and `sim down` read.
export type Fault = {
  readonly id: string;
  readonly since: string;
  readonly scenario: string;
  readonly action: string;
  readonly service?: string;
  readonly aliases?: readonly string[];
  readonly api?: string;
  // The id of the mapping added to the mock.
  readonly mapping?: string;
};

export type FaultEntry = {
  readonly id: string;
  readonly scenario: string;
  readonly action: string;
  readonly target: string | undefined;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly endedBy: string | null;
};

export type Reconnected = {
  readonly service: string;
  readonly project: string;
  // What docker says the container is attached to.
  readonly networks: Readonly<Record<string, unknown>>;
};

// What is wrong with how a reconnected container sits on the networks, or null.
export const reconnectReason = (
  { service, project, networks }: Reconnected,
  aliases: unknown,
): string | null => {
  const net = sealedNetwork(project);
  const names = Object.keys(networks);
  if (names.length !== 1 || names[0] !== net) {
    return (
      `${service} is attached to ${names.join(', ') || 'no network'} after it was ` +
      'reconnected, not to the sealed network alone'
    );
  }
  if (Array.isArray(aliases) && aliases.includes(service)) return null;
  return (
    `${service} no longer answers to its name on the sealed network after it was reconnected, ` +
    'so the other services would not find it'
  );
};
