import { ppPath } from '../../files';

export const allowFile = (root: string): string => ppPath(root, 'approvals', 'providers.json');

export const ledgerFile = (root: string): string => ppPath(root, 'runs', 'outside-reviews.jsonl');

export const lockFile = (root: string): string => ppPath(root, 'runs', 'outside-reviews.lock');
