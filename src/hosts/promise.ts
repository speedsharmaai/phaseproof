// The hook's promise: it never blocks or crashes a session because phaseproof itself broke.
import { attempt } from '../kernel';
import type { Answer } from './call';

export type Judged = { readonly allow: true } | { readonly allow: false; readonly reason: string };

export const ALLOWED: Judged = { allow: true };

export const SILENT: Answer = { text: '', code: 0, err: '' };

// A gate that throws lets the call through.
export const allowWhenBroken = (judge: () => Judged): Judged => {
  const judged = attempt(judge);
  return judged.ok ? judged.value : ALLOWED;
};

// Anything else that throws, unreadable input included, answers nothing with exit code 0.
export const silentWhenBroken = (answer: () => Answer): Answer => {
  const answered = attempt(answer);
  return answered.ok ? answered.value : SILENT;
};
