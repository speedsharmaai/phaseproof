// Outside reviewers and the other tools' hooks: allow, review, install, uninstall, and what only the owner may type.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES } from '../lib/sandbox.mjs';
import { PASS, approved, bin, change, cli, gitRepo, planned, write } from '../lib/projects.mjs';
import { KEY, httpReviewer } from '../lib/reviewer-server.mjs';

const one = (name, prepare, steps) => ({ name, prepare, steps: () => steps });

const LOCAL = { kind: 'command', command: ['node', 'tools/reviewer.cjs', '{out}'] };
const roles = { 'doc-reviewer': { provider: 'local', model: 'test-model' }, 'code-reviewer': [{ model: 'opus' }, { provider: 'local', model: 'test-model', required: true }] };

function reviewable(box) {
  planned(box, { config: { roles, providers: { local: LOCAL } } });
  // Written without the executable bit: Windows has none, and a commit id would differ by it.
  box.put('tools/reviewer.cjs', readFileSync(join(FIXTURES, 'fakes', 'reviewer.cjs'), 'utf8'));
  box.commit('reviewer');
}

// The port differs on every run, so this config is left out of the commit: a commit id would differ with it.
async function reviewedOverHttp(box) {
  planned(box);
  const port = await httpReviewer(box);
  const remote = { kind: 'http', baseUrl: `http://127.0.0.1:${port}/v1`, keyEnv: 'REVIEW_KEY', headers: { 'x-title': 'phaseproof' } };
  box.put('.phaseproof/config.json', { checks: ['node tools/check.cjs'], roles: { 'doc-reviewer': { provider: 'remote', model: 'test-model' } }, providers: { remote } });
  box.env.REVIEW_KEY = KEY;
}

const approvedByReviewer = [cli('allow', 'local'), cli('review', 'docs'), cli('approve', '01')];

// Made while the test runs. None is a `.env` file: the names the reviewer code keeps back are more than that.
const SECRET_FILES = ['server.pem', 'credentials.json', 'keys/id_rsa', '.aws/config', 'deploy.key', '.npmrc'];
const secretFiles = (text) => change(`write ${SECRET_FILES.join(', ')} with "${text}"`, (box) => SECRET_FILES.forEach((rel) => box.put(rel, `${text}\n`)));

const reviews = [
  one('secret files are left out of the brief, and a secret in code is not', reviewable, [
    secretFiles('not-a-real-secret-1'),
    change('commit them', (box) => box.commit('files')),
    ...approvedByReviewer,
    secretFiles('not-a-real-secret-2'),
    write('new.pem', 'not-a-real-secret-3\n'),
    write('src/a.js', "export const password = 'planted-Passw0rd-7431';\n"),
    cli('review', 'code'),
  ]),
  one('review with --only and --outside-only', reviewable, [
    cli('allow', 'local'),
    cli('review', 'docs', '--only', 'local'),
    cli('approve', '01'),
    write('src/a.js', 'export const a = 2;\n'),
    cli('review', 'code', '--outside-only'),
  ]),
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
  one('review by a reviewer over HTTP', reviewedOverHttp, [cli('allow', 'remote'), cli('review', 'docs')]),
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
  one('a docs review saved by a session is recorded when another tool is installed', planned, [
    cli('install', 'gemini'),
    write('.phaseproof/reviews/phase-01-docs.md', PASS),
    change('save it the way a session does', async (box) => {
      const file = box.path('.phaseproof/reviews/phase-01-docs.md');
      await box.must('scripts/post.mjs', { stdin: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: box.project, tool_use_id: 'call-9', tool_input: { file_path: file } }) });
    }),
    cli('approve', '01'),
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
