// Outside reviewers and the other tools' hooks: allow, review, install, uninstall, and what only the owner may type.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES } from '../lib/sandbox.mjs';
import { PASS, approved, bin, change, cli, gitRepo, planned, write } from '../lib/projects.mjs';

const one = (name, prepare, steps) => ({ name, prepare, steps: () => steps });

const LOCAL = { kind: 'command', command: ['node', 'tools/reviewer.cjs', '{out}'] };
const roles = { 'doc-reviewer': { provider: 'local', model: 'test-model' }, 'code-reviewer': [{ model: 'opus' }, { provider: 'local', model: 'test-model', required: true }] };

function reviewable(box) {
  planned(box, { config: { roles, providers: { local: LOCAL } } });
  // Written without the executable bit: Windows has none, and a commit id would differ by it.
  box.put('tools/reviewer.cjs', readFileSync(join(FIXTURES, 'fakes', 'reviewer.cjs'), 'utf8'));
  box.commit('reviewer');
}

const reviews = [
  one('allow and remove', approved, [cli('allow', 'ollama'), cli('providers'), cli('allow', '--remove', 'ollama'), cli('providers')]),
  one('allow refused', approved, [cli('allow', 'nobody'), cli('allow'), cli('allow', '--remove', 'groq'), cli('allow', 'codex')]),
  one('review by a program, docs then code', reviewable, [
    cli('allow', 'local'),
    cli('review', 'docs'),
    cli('approve', '01'),
    write('src/a.js', 'export const a = 2;\n'),
    cli('review', 'code'),
    cli('report'),
    cli('status'),
    cli('gate'),
    cli('review', 'code'),
  ]),
  one('review with no outside reviewer set', planned, [cli('review', 'docs')]),
  one('review refused', approved, [cli('review'), cli('review', 'code'), cli('review', 'code', '--only', 'groq')]),
  one('review refused before it is allowed', reviewable, [cli('review', 'docs')]),
];

const HOSTS = ['codex', 'copilot', 'gemini', 'antigravity'];

const hosts = [
  ...HOSTS.map((host) => one(`install and uninstall ${host}`, planned, [
    cli('install', host),
    cli('install', host),
    cli('hosts'),
    cli('doctor'),
    cli('uninstall', host),
  ])),
  one('install keeps what was there, and uninstall puts it back', planned, [
    write('AGENTS.md', '# Agents\n'),
    write('.codex/hooks.json', '{"hooks":{"PreToolUse":[{"matcher":"x","hooks":[]}]}}\n'),
    cli('install', 'codex'),
    cli('status'),
    cli('uninstall', 'codex'),
  ]),
  one('a removed hook entry closes approve', planned, [
    cli('install', 'gemini'),
    change('take the entry out by hand', (box) => box.put('.gemini/settings.json', '{}\n')),
    cli('approve', '01'),
    cli('doctor'),
  ]),
  one('install refused', planned, [cli('install', 'vim'), write('.gemini/settings.json', '{'), cli('install', 'gemini')]),
  one('uninstall refused', planned, [cli('uninstall', 'codex'), cli('uninstall')]),
];

const OWNER = [['approve', '01'], ['allow', 'ollama'], ['install', 'codex'], ['uninstall', 'codex']];

const owner = [
  one('the short command refuses owner actions without a terminal', planned, OWNER.map((args) => bin(...args))),
  one('the short command words its answers for any tool', gitRepo, [bin('status'), bin('sim')]),
  one('an online run is refused without a terminal', approved, [cli('sim', 'up', '--online'), cli('sim', 'run', '--online'), bin('sim', 'run', '--online')]),
  one('sim refused', approved, [cli('sim'), cli('sim', 'fly'), cli('sim', 'down', 'now')]),
  one('proof refused', planned, [cli('proof', '--fast'), cli('proof')]),
  one('approve after installing a tool wants a review the script fetched', planned, [
    cli('install', 'copilot'),
    write('.phaseproof/reviews/phase-01-docs.md', PASS),
    cli('approve', '01'),
  ]),
];

export default { reviews, hosts, owner };
