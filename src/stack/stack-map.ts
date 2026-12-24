// The map as a whole, as it is written to .phaseproof/stack.json.
import type { Unread } from './findings';
import type { Joined } from './join/join';

export type StackMap = Joined & {
  readonly version: 1;
  readonly note: string;
  readonly unread: Unread[];
  readonly links: string[];
  readonly skipped: string[];
  readonly unrecognised: string[];
  readonly inputs: string[];
};

export const MAP_NOTE =
  'Phase 07 and later read entries[] only. candidates[] are guesses from env key names and are not dependencies.';
