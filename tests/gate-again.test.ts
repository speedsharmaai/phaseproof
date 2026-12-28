import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { respond as post } from '../src/cli/io/post-tool';
import {
  approvedProject,
  cli,
  cliAsync,
  fakeTool,
  gitProject,
  PASS,
  put,
  replyServer,
  parsed,
} from './helpers';
import { proof, proofRig } from './proof-rig';
import { isRecord } from '../src/kernel';

const CONFIG = '.phaseproof/config.json';
const APPROVAL = '.phaseproof/approvals/phase-01.json';
const RECORD = '.phaseproof/runs/phase-01-code-review.json';
const OUTSIDE = '.phaseproof/reviews/phase-01-code.ollama.md';
const read = (root: string, file: string) =>
  parsed(readFileSync(join(root, file), 'utf8'), isRecord);
const change = (root: string, file: string, patch: object) =>
  writeFileSync(join(root, file), JSON.stringify({ ...read(root, file), ...patch }));
const succeeds = (r: ReturnType<typeof cli>) => assert.equal(r.code, 0, r.err + r.out);
const saveReview = (root: string) => {
  const file = put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  post(JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file } }), root);
};
const refused = (root: string, words: RegExp, run: typeof cli = cli) => {
  const r = run(root, 'gate', '01');
  assert.equal(r.code, 1, r.out);
  assert.match(r.err, words);
};

// A proven phase whose one check runs `script`, which can change what the gate has already looked at.
const provenWith = async (t: TestContext, script: string, config: Record<string, unknown> = {}) => {
  const rig = await proofRig(t, {
    approve: false,
    files: {
      'check.mjs': `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';\nif (existsSync('.phaseproof/on')) {\n${script}\n}\n`,
    },
  });
  const { root, bench } = rig;
  change(root, CONFIG, { checks: ['node check.mjs'], ...config });
  if (config['providers']) succeeds(bench.cli(root, 'allow', 'ollama'));
  succeeds(bench.cli(root, 'approve', '01'));
  put(root, 'src/a.js', 'two\n');
  succeeds(await proof(rig));
  saveReview(root);
  if (config['providers']) succeeds(await bench.cliAsync(root, 'review', 'code'));
  succeeds(bench.cli(root, 'gate', '01'));
  put(root, '.phaseproof/on', '');
  return rig;
};

test('a docs review replaced after the approval is refused at the gate', async (t) => {
  const tool = fakeTool(t);
  const root = gitProject(t, {
    providers: { claude: { kind: 'command', command: tool.command, input: 'stdin' } },
  });
  put(
    root,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
  succeeds(cli(root, 'allow', 'claude'));
  succeeds(await cliAsync(root, 'review', 'docs'));
  succeeds(cli(root, 'approve', '01'));
  put(root, 'src/app.js', 'export const a = 1;\n');
  succeeds(await cliAsync(root, 'review', 'code'));
  succeeds(cli(root, 'gate', '01'));
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  refused(root, /docs review for phase 01: it was not fetched by phaseproof/);
});

test('a required reviewer in the approval whose provider is not text never counts as passed', (t) => {
  const root = approvedProject(t);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  succeeds(cli(root, 'gate', '01'));
  for (const provider of [5, null, ['ollama'], { name: 'ollama' }]) {
    change(root, APPROVAL, {
      outside: [{ role: 'code-reviewer', provider, model: 'm', required: true }],
    });
    refused(root, /required outside reviewer .*has not reviewed this code/);
  }
});

test('with proof, an outside review that a check changes is refused after the checks', async (t) => {
  const server = await replyServer(t);
  const { root, bench } = await provenWith(t, `appendFileSync('${OUTSIDE}', ' ');`, {
    providers: { ollama: { baseUrl: server.url } },
    roles: {
      'code-reviewer': [
        { model: 'sonnet' },
        { provider: 'ollama', model: 'llama3.1:8b', required: true },
      ],
    },
  });
  refused(
    root,
    /does not match what the script saved.*A check changed the code while the gate ran.*then review again/s,
    bench.cli,
  );
});

test('with proof, code that no longer matches the recorded review is refused after the checks', async (t) => {
  const { root, bench } = await provenWith(
    t,
    `const record = JSON.parse(readFileSync('${RECORD}', 'utf8'));\nrecord.fingerprint.tracked['src/a.js'] = 'other';\nwriteFileSync('${RECORD}', JSON.stringify(record));`,
  );
  refused(
    root,
    /code changed after the code review was saved: src\/a\.js\. A check changed the code while the gate ran.*then review again/s,
    bench.cli,
  );
});
