import { padPhase } from '../phase';
import { refuse } from './refusal';

export type ApproveOptions = {
  readonly phase: string;
  readonly quick: boolean;
  readonly newBase: boolean;
};

const FLAGS: readonly string[] = ['--quick', '--new-base'];

export const approveOptions = (args: readonly string[], current: string): ApproveOptions => {
  const unknown = args.filter((arg) => arg.startsWith('--') && !FLAGS.includes(arg));
  if (unknown.length) {
    refuse(`unknown option ${unknown.join(', ')}. Options: ${FLAGS.join(', ')}`);
  }
  const phase = padPhase(args.find((arg) => !arg.startsWith('--')) ?? current);
  if (phase !== current) refuse(`current phase is ${current}, not ${phase}`);
  return { phase, quick: args.includes('--quick'), newBase: args.includes('--new-base') };
};
