// The problems found, each once, and no more than a screenful of them for one file.
import type { Unread } from '../findings';

const MAX_PER_FILE = 20;

export const tidy = (unread: readonly Unread[]): Unread[] => {
  const reasons = new Map<string, Set<string>>();
  const listed = unread.filter((each) => {
    const { file } = each;
    const reason = 'reason' in each ? each.reason : '';
    const seen = reasons.get(file) ?? new Set();
    reasons.set(file, seen);
    if (seen.has(reason)) return false;
    seen.add(reason);
    return seen.size <= MAX_PER_FILE;
  });
  const more = [...reasons].flatMap(([file, seen]) =>
    seen.size > MAX_PER_FILE ? [{ file, more: seen.size - MAX_PER_FILE }] : [],
  );
  return [...listed, ...more];
};
