import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { colourNotice, ownerNotice } from '../src/hosts';
import { ROLES } from '../src/phase';

const TERMINAL = { CLAUDE_CODE_ENTRYPOINT: 'cli', TERM: 'xterm-256color' };

const NOTICE = ownerNotice({ changed: ['src/a.js'], discarded: [], committed: [] });

test('in the terminal the name is green and what happened is yellow, in the same words', () => {
  const coloured = colourNotice(NOTICE, 'claude', TERMINAL);
  assert.equal(
    coloured,
    '\u001b[1;32mphaseproof:\u001b[22;39m\u001b[33m while the phase is closed, a shell command changed src/a.js\u001b[39m. phaseproof did not touch any file. Claude was asked to stop and wait for you.',
  );
  assert.equal(stripVTControlCharacters(coloured), NOTICE);
  // An empty NO_COLOR asks for nothing.
  assert.equal(colourNotice(NOTICE, 'claude', { ...TERMINAL, NO_COLOR: '' }), coloured);
});

test('everywhere else the line stays plain', () => {
  for (const env of [
    {},
    { ...TERMINAL, CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' },
    { ...TERMINAL, CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' },
    { ...TERMINAL, NO_COLOR: '1' },
    { ...TERMINAL, TERM: 'dumb' },
  ]) {
    assert.equal(colourNotice(NOTICE, 'claude', env), NOTICE, JSON.stringify(env));
  }
  for (const host of ['codex', 'copilot', 'gemini', 'antigravity']) {
    assert.equal(colourNotice(NOTICE, host, TERMINAL), NOTICE, host);
  }
});

test('a line that is not such a notice stays as it is', () => {
  for (const text of ['', 'phaseproof: something else.', 'x. phaseproof did not touch any file.']) {
    assert.equal(colourNotice(text, 'claude', TERMINAL), text);
  }
});

test('every agent has a colour of its own that Claude Code knows, and none is red', () => {
  const known = ['blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
  const used = ROLES.map((name) => {
    const text = readFileSync(new URL(`../agents/${name}.md`, import.meta.url), 'utf8');
    return /^---\r?\n[\s\S]*?^color: (\w+)\r?$[\s\S]*?^---\r?$/m.exec(text)?.[1] ?? name;
  });
  assert.deepEqual([...used].sort(), [...known].sort());
});
