// The compose project of a folder, the same for every way of naming it.
import { realpathSync } from 'node:fs';
import { sha256 } from '../../../kernel';

export const projectName = (root: string): string =>
  `pp-sim-${sha256(realpathSync(root)).slice(0, 8)}`;
