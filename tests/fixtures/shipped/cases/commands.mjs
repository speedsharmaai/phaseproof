// The everyday commands: each with a normal case and a refused one.
import { rmSync } from 'node:fs';
import { CHECK, FAIL, PASS, approved, bin, change, cli, empty, gitRepo, planned, write } from '../lib/projects.mjs';

const one = (name, prepare, steps) => ({ name, prepare, steps: () => steps });

const passingReview = [write('.phaseproof/reviews/phase-02-code.md', PASS), change('save it the way a session does', async (box) => {
  const file = box.path('.phaseproof/reviews/phase-02-code.md');
  await box.must('scripts/post.mjs', { stdin: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: box.project, tool_use_id: 'call-9', tool_input: { file_path: file } }) });
})];

function withTest(box) {
  planned(box);
  box.put('tests/login.test.cjs', "const { test } = require('node:test');\n\ntest('a user can log in', () => {});\n");
  box.commit('test');
}

const unfinished = (box) => planned(box, { config: { checks: [] } });

const caller = (box) => {
  gitRepo(box);
  box.put('src/store.js', 'export const saveMessage = (messageId) => messageId;\n');
  box.put('src/reader.js', "import { saveMessage } from './store.js';\nexport const read = () => saveMessage(1);\n");
  box.commit('caller');
};
const changedStore = write('src/store.js', 'export const saveMessage = (messageId) => [messageId];\n');

const priced = (box) => {
  gitRepo(box);
  box.put('src/price.cjs', 'exports.total = (price, count) => price * count;\n\nexports.label = (name) => name;\n');
  box.put('test/all.cjs', "const { total, label } = require('../src/price.cjs');\nif (total(10, 2) < 20) throw new Error('low');\nlabel('tea');\n");
  box.put('test/broken.cjs', "console.log('no database');\nprocess.exitCode = 1;\n");
  box.commit('priced');
};
const changedPrice = write('src/price.cjs', 'exports.total = (price, count) => price * count + 5;\n\nexports.label = (name) => name.trim();\n');
const testsPrice = write('test/all.cjs', "const { total, label } = require('../src/price.cjs');\nif (total(10, 2) !== 25) throw new Error('wrong');\nlabel('tea');\n");

const basics = [
  one('no command prints the help', empty, [cli()]),
  one('an unknown command', empty, [cli('explode')]),
  one('init', gitRepo, [cli('init', '--check', 'node -e "process.exit(0)"'), cli('init'), cli('init', '--check', 'true')]),
  one('init at a later phase, without git', empty, [bin('init', '--phase', '3')]),
  { name: 'init refused inside a tracked project', prepare: planned, steps: () => [write('sub/readme.md', 'x\n'), { ...cli('init'), cwd: 'sub' }] },
  one('init refused for a bad phase number', gitRepo, [cli('init', '--phase', 'x')]),
  one('status of the stored project', approved, [cli('status'), bin('status')]),
  one('status from a folder inside the project', approved, [{ ...cli('status'), cwd: 'src' }]),
  one('status before approval', planned, [cli('status')]),
  one('status refused when not tracked', gitRepo, [cli('status')]),
  one('status refused when the state is broken', planned, [write('.phaseproof/state.json', '{'), cli('status')]),
  one('check', approved, [cli('check')]),
  one('check refused by a failing check', approved, [write('src/broken.js', 'broken\n'), cli('check')]),
  one('check refused without any command', unfinished, [cli('check')]),
  one('facts', approved, [cli('facts'), cli('facts', 'src/login.js', 'src/server.js'), cli('facts', '--since'), cli('facts', '--since', 'HEAD~2')]),
  one('facts refused', approved, [cli('facts', 'src/login.js', '--since'), cli('facts', '--since', 'nowhere')]),
  one('affected', caller, [cli('affected', 'HEAD'), changedStore, cli('affected', 'HEAD')]),
  one('affected refused', gitRepo, [cli('affected', 'nowhere'), cli('affected', '--stat')]),
  one('unnoticed', priced, [changedPrice, testsPrice, cli('unnoticed', 'HEAD', '--test', 'node test/all.cjs')]),
  one('unnoticed refused', priced, [cli('unnoticed', '--stat'), changedPrice, cli('unnoticed', 'HEAD', '--test', 'node test/broken.cjs')]),
  one('roles', approved, [cli('roles'), cli('roles', 'set', 'builder', 'opus', '--effort', 'max')]),
  one('roles preset', planned, [cli('roles', 'preset', 'lean'), cli('roles')]),
  one('roles refused', planned, [cli('roles', 'set', 'builder', 'gpt'), cli('roles', 'set', 'pilot', 'opus'), cli('roles', 'preset', 'huge'), cli('roles', 'bogus')]),
  one('report', approved, [cli('report')]),
  one('report refused when not tracked', gitRepo, [cli('report')]),
  one('doctor', approved, [cli('doctor')]),
  one('doctor refused without checks', unfinished, [cli('doctor')]),
  one('stack', approved, [cli('stack')]),
  one('stack refused', approved, [cli('stack', 'now')]),
  one('hosts', approved, [cli('hosts')]),
  one('hosts refused', empty, [cli('hosts', 'now')]),
  one('providers', approved, [cli('providers')]),
  one('providers refused when not tracked', gitRepo, [cli('providers')]),
];

const gate = [
  // The promise of the phase: approved with 1.0.3, closed by this version without a new approval.
  one('gate passes the stored project without approving again', approved, [...passingReview, cli('gate'), cli('status'), cli('report'), cli('next'), cli('status')]),
  one('gate refused without a code review', approved, [cli('gate')]),
  one('gate refused when code changed after the review', approved, [...passingReview, write('src/logout.js', 'changed\n'), cli('gate', '02')]),
  one('gate refused when a locked test changed', approved, [write('tests/logout.test.cjs', 'changed\n'), cli('gate')]),
  one('doctor and gate when a locked test was removed', approved, [
    change('delete the locked test', (box) => rmSync(box.path('tests/logout.test.cjs'))),
    cli('doctor'),
    cli('gate'),
  ]),
  one('gate refused when the scope changed', approved, [write('phases/phase-02-logout/scope.md', '# Phase 02\n'), cli('status'), cli('gate')]),
  one('gate refused by a failing check', approved, [write('src/broken.js', 'broken\n'), ...passingReview, cli('gate')]),
  one('gate refused for a phase never approved', planned, [cli('gate')]),
  one('gate warns about a deleted test', withTest, [
    cli('approve', '01'),
    change('delete tests/login.test.cjs, which is committed and not locked', (box) => rmSync(box.path('tests/login.test.cjs'))),
    write('.phaseproof/reviews/phase-01-code.md', PASS),
    cli('gate'),
  ]),
  one('gate warns about skipped tests', approved, [
    write('tests/logout.test.cjs', "const { test } = require('node:test');\n\ntest('signing out ends the session', () => {});\n"),
    write('tests/login.test.cjs', "const { test } = require('node:test');\n\ntest.skip('later', () => {});\n"),
    ...passingReview,
    cli('gate'),
  ]),
  one('approve', planned, [cli('approve', '01'), cli('status')]),
  one('approve as quick, with no git history', empty, [
    write('phases/phase-01-auth/scope.md', '# Phase 01\n\n**Budget:** 10 lines\n\n**Removes tests:** tests/old.test.js\n'),
    cli('init', '--check', 'node -e "process.exit(0)"'),
    cli('approve', '01', '--quick'),
  ]),
  one('gate after a quick approval, with more code than the budget', gitRepo, [
    write('phases/phase-01-auth/scope.md', '# Phase 01\n\n**Budget:** 10 lines\n'),
    cli('init', '--check', 'node -e "process.exit(0)"'),
    change('commit the plan', (box) => box.commit('plan')),
    cli('approve', '01', '--quick'),
    write('src/a.js', Array.from({ length: 30 }, (_, i) => `export const v${i} = ${i};\n`).join('')),
    write('.phaseproof/reviews/phase-01-code.md', PASS),
    cli('status'),
    cli('gate'),
  ]),
  one('approve again after the scope changed', approved, [
    write('phases/phase-02-logout/scope.md', '# Phase 02 - logout\n\n**Goal:** more\n'),
    write('.phaseproof/reviews/phase-02-docs.md', `${PASS}- [minor] read again\n`),
    cli('approve', '02', '--new-base'),
  ]),
  one('approve refused without a docs review', planned, [write('.phaseproof/reviews/phase-01-docs.md', ''), cli('approve', '01')]),
  one('approve refused for a locked test that cannot be locked', planned, [
    'tests/missing.test.js',
    'src/a.js',
    '../outside.test.js',
    '/nowhere/x.test.js',
    'tools',
  ].flatMap((entry) => [
    write('phases/phase-01-auth/scope.md', `# Phase 01 - auth\n\n**Locked tests:** ${entry}\n`),
    cli('approve', '01'),
  ])),
  one('approve refused', planned, [cli('approve', '01', '--fast'), cli('approve', '02'), write('.phaseproof/reviews/phase-01-docs.md', FAIL), cli('approve')]),
  one('block', approved, [write('.phaseproof/reviews/phase-02-code.md', FAIL), cli('block'), cli('status'), cli('gate')]),
  one('block refused without a failed review', approved, [cli('block')]),
  one('next refused before the gate', approved, [cli('next')]),
];

const windowsSafe = 'node -e "process.exit(2)"';

const runCheck = [
  { name: 'run-check passes a command through', prepare: (box) => box.put('tools/check.cjs', CHECK), steps: () => [{ script: 'scripts/lib/run-check.mjs', args: ['node tools/check.cjs', '30000'] }] },
  one('run-check keeps the exit code', empty, [{ script: 'scripts/lib/run-check.mjs', args: [windowsSafe, '30000'] }]),
  one('run-check stops a command that takes too long', empty, [{ script: 'scripts/lib/run-check.mjs', args: ['node -e "setInterval(() => {}, 1000)"', '400'] }]),
];

export default { commands: basics, gate, 'run-check': runCheck };
