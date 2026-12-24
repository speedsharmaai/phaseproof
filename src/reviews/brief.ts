// The text an outside reviewer is sent, and what is kept out of it.
import { basename } from 'node:path';

const SECRET =
  /^(\.env(\..*)?|\.npmrc|\.netrc|credentials(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|crt|cer|jks|keystore|kdbx))$/i;

export const looksSecret = (path: string): boolean =>
  SECRET.test(basename(path)) || path.split(/[\\/]/).includes('.aws');

export const AGENT_OF: Readonly<Record<string, string>> = {
  code: 'code-reviewer',
  docs: 'doc-reviewer',
};

export type Left = { readonly path: string; readonly why: string };

export type Section = { readonly path: string; readonly text: string; readonly isDiff?: boolean };

export type Brief = {
  readonly text: string;
  readonly left: readonly Left[];
  // The parts to name when the brief is too long.
  readonly largest: readonly string[];
};

export type Changed = { readonly path: string; readonly isBinary: boolean };

// The paths of `git diff --numstat -z`, where a binary file has `-` for its line counts.
export const changedIn = (numstat: string): readonly Changed[] =>
  numstat
    .split('\0')
    .filter(Boolean)
    .map((record) => {
      const [added, , ...rest] = record.split('\t');
      return { path: rest.join('\t'), isBinary: added === '-' };
    });

const preface = (kind: string): string =>
  kind === 'http'
    ? 'You are reviewing from text only. You cannot run commands or open other files; the gate runs the tests. Judge what is here, and say so when you would need more.'
    : 'You run in the project folder in read-only mode. You can read files and run the tests and the commands in the Check lines, as the instructions say.';

export const instructionsOf = (agent: string): string =>
  agent.replace(/^---[\s\S]*?\n---\n/, '').trim();

const count = (value: number): string => value.toLocaleString('en-US');

export type Parts = {
  readonly providerKind: string;
  // Such as `Phase 03, code review.`
  readonly title: string;
  readonly sections: readonly Section[];
  readonly left: readonly Left[];
};

export const assemble = ({ providerKind, title, sections, left }: Parts): Brief => {
  const headed = sections.map(
    ({ path, text, isDiff }) => `===== ${isDiff ? `diff: ${path}` : path} =====\n${text}`,
  );
  const kept = left.map(({ path, why }) => `${path} (${why})`).join('\n');
  const text = [
    preface(providerKind),
    title,
    ...headed,
    left.length ? `===== left out of this brief (${left.length}) =====\n${kept}` : '',
    'Reply in the shape the instructions give. Your first line must be exactly `VERDICT: PASS` or `VERDICT: FAIL`, with nothing before it.',
  ]
    .filter(Boolean)
    .join('\n\n');
  const largest = [...sections]
    .sort((first, second) => second.text.length - first.text.length)
    .slice(0, 3)
    .map((section) => `${section.path} (${count(section.text.length)})`);
  return { text, left, largest };
};

export const checkSize = (brief: Brief, limit: number, name: string): void => {
  if (brief.text.length <= limit) return;
  throw new Error(
    `the brief is ${count(brief.text.length)} characters and ${name} accepts at most ${count(limit)}. Largest parts: ${brief.largest.join(', ')}. Nothing was sent. Split the phase, or raise maxChars for ${name} if its model takes more`,
  );
};
