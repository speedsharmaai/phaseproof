// The provider the owner named to do a review before any session does.
import type { Row } from '../../roles/table';
import { loadRoles } from './load';

const REVIEW_ROLES = { docs: 'doc-reviewer', code: 'code-reviewer' } as const;
const REVIEW_FILE = /^\.phaseproof\/reviews\/phase-\d+-(docs|code)\.md$/;

export const reviewRole = (root: string, kind: string): Row | undefined => {
  const role = Object.entries(REVIEW_ROLES).find(([name]) => name === kind)?.[1];
  return role ? loadRoles(root).table.find((row) => row.role === role) : undefined;
};

export const firstEntry = (root: string, kind: string): Row['first'] | null =>
  reviewRole(root, kind)?.first ?? null;

// A review file that only the script may write, because a provider fetches that review.
export const firstClosed = (root: string, relativePath: string): boolean => {
  const kind = REVIEW_FILE.exec(relativePath)?.[1];
  return Boolean(kind && firstEntry(root, kind));
};
