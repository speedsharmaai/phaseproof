import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMAND_NAMES } from '../src/cli/io/commands';
import { ADR_LINE } from '../src/reviews';
import { hostsTable } from '../src/install';
import { CONFIG_KEYS, SCOPE_LINES } from '../src/phase';
import { collectSecrets } from '../src/sim/io';
import { zip } from '../src/proof/zip';
import { PROVIDER_FIELDS } from '../src/phase';
import { DEFAULTS, ENTRY_KEYS } from '../src/phase';
import { MOCK_ACTIONS, SERVICE_ACTIONS } from '../src/sim';
import { SCENARIO_KEYS, STEP_KINDS } from '../src/sim';
import { SOURCE_ROOT } from './places';
import { docPages } from './helpers';
import { composeSecrets, leaks, reportFiles, unzip } from './leaks';
import { anchors, commandsNamed, links, localTarget, skillsNamed } from './markdown';
import { textValue } from '../src/kernel';
import { must } from './guards';

const at = (rel: string) => new URL(`../${rel}`, import.meta.url);
const read = (rel: string) => readFileSync(at(rel), 'utf8').replace(/\r\n?/g, '\n');
const SKILLS = readdirSync(at('skills'));
const STABLE = 'stable in 1.x';
const NEW = 'may still change in 1.x';

const GUIDES = [
  'start-a-project',
  'adopt-an-existing-project',
  'models-and-reviewers',
  'other-tools',
  'simulate-a-system',
  'read-a-proof-report',
  'what-the-gate-cannot-stop',
];
const REFERENCES = [
  'commands',
  'config',
  'scope-lines',
  'scenarios',
  'files',
  'hosts',
  'bound-facts',
  'what-it-runs-and-sends',
];

// The text under one heading, up to the next heading of the same or a higher level.
export function section(md: string, heading: string): string | null {
  const found = new RegExp(
    `^(#{2,3}) ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`,
    'm',
  ).exec(md);
  if (!found) return null;
  const rest = md.slice(found.index + found[0].length);
  const end = new RegExp(`^#{1,${must(found[1]).length}} `, 'm').exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}

// The first cell of each table row under a heading, without its backticks and bold marks.
export const firstCells = (md: string, heading: string): string[] =>
  (section(md, heading) ?? '')
    .split('\n')
    .filter((l) => l.startsWith('|') && !/^\|[-\s:|]+\|?$/.test(l))
    .slice(1)
    .map((l) =>
      must(l.split(/(?<!\\)\|/)[1])
        .trim()
        .replace(/^`|`$/g, ''),
    );

const documented = (page: string, heading: string, names: readonly string[]) => {
  const cells = firstCells(read(`docs/reference/${page}.md`), heading);
  assert.deepEqual(
    [...cells].sort(),
    [...new Set(names)].sort(),
    `docs/reference/${page}.md, "${heading}": one table row for each name the script uses, and no other`,
  );
};

test('the section and table readers see what is there, and only that', () => {
  const md =
    '## A\n\ntext\n\n| k | v |\n|---|---|\n| `x` | 1 |\n| **y** | a \\| b |\n\n### Sub\n\nmore\n\n## B\n\n| k |\n|---|\n| `z` |\n';
  assert.deepEqual(firstCells(md, 'A'), ['x', '**y**']);
  assert.deepEqual(firstCells(md, 'B'), ['z']);
  assert.match(textValue(section(md, 'A')), /more/);
  assert.equal(section(md, 'C'), null);
});

test('the seven guides and eight reference pages exist', () => {
  assert.deepEqual(
    docPages().sort(),
    [
      ...GUIDES.map((n) => `docs/guide/${n}.md`),
      ...REFERENCES.map((n) => `docs/reference/${n}.md`),
    ].sort(),
  );
});

test('every command and skill has its row in the commands page', () => {
  documented(
    'commands',
    'Commands',
    COMMAND_NAMES.map((n) => `phaseproof ${n}`),
  );
  documented(
    'commands',
    'Skills',
    SKILLS.map((n) => `/phaseproof:${n}`),
  );
});

test('every config key, reviewer key, provider setting and default model is documented', () => {
  documented('config', 'Keys', Object.values(CONFIG_KEYS));
  documented('config', 'Reviewer entries', Object.values(ENTRY_KEYS).flat());
  documented('config', 'Provider settings', Object.values(PROVIDER_FIELDS).flat());
  const rows = section(read('docs/reference/config.md'), 'Default models');
  documented('config', 'Default models', Object.keys(DEFAULTS));
  for (const [role, { model, effort }] of Object.entries(DEFAULTS))
    assert.match(
      textValue(rows),
      new RegExp(`\\| \`${role}\` \\| \`${model}\` \\| \`${effort}\` \\|`),
      role,
    );
});

test('every line phaseproof reads from scope.md, tasks.md and the fact files is documented', () => {
  documented(
    'scope-lines',
    'Lines in scope.md',
    Object.values(SCOPE_LINES).map((n) => `**${n}:**`),
  );
  const page = read('docs/reference/scope-lines.md');
  assert.match(textValue(section(page, 'Lines in tasks.md')), /- \[ \]/);
  const facts = section(page, 'Lines that bind a fact to files');
  assert.ok(facts?.includes(`**${ADR_LINE}:**`) && facts?.includes('(applies to: '));
});

test('every scenario key, step kind and fault action is documented', () => {
  documented('scenarios', 'Scenario keys', SCENARIO_KEYS);
  documented('scenarios', 'Steps', Object.keys(STEP_KINDS));
  documented('scenarios', 'Fault actions', [...SERVICE_ACTIONS, ...MOCK_ACTIONS]);
});

const helpText = () => {
  const r = spawnSync(process.execPath, [fileURLToPath(at('scripts/phaseproof.mjs'))], {
    encoding: 'utf8',
  });
  return `${r.stdout}${r.stderr}`.replace(/\r\n?/g, '\n').trim();
};

test("the commands page holds the script's own help, so no option is missing from it", () => {
  const usage = helpText();
  assert.match(usage, /^usage: phaseproof/);
  assert.ok(
    section(read('docs/reference/commands.md'), 'Every option')?.includes(usage),
    'paste the help it prints with no command under "Every option" in docs/reference/commands.md',
  );
});

test('every sim.json key the code reads is documented', () => {
  // Only the simulation and what is still beside it: elsewhere "manifest" is a package file.
  const files = readdirSync(at(SOURCE_ROOT), { recursive: true, encoding: 'utf8' }).filter((f) =>
    /^(lib|sim)\b.*\.(ts|mjs)$/.test(f),
  );
  const code = files.map((f) => read(`${SOURCE_ROOT}/${f.replaceAll('\\', '/')}`)).join('\n');
  const keys = [
    ...new Set([...code.matchAll(/\bmanifest\??\.([a-zA-Z]+)/g)].map((m) => must(m[1]))),
  ].filter((k) => k !== 'mjs');
  assert.ok(keys.includes('mocks') && keys.includes('redact'), 'the reader finds the keys');
  documented('scenarios', 'sim.json', [...keys, 'version', 'name']);
});

test('every host the script knows is documented, in the group its level puts it', () => {
  documented(
    'hosts',
    'Hosts tested live',
    hostsTable()
      .filter((h) => h.level === 'tested live')
      .map((h) => h.name),
  );
  documented(
    'hosts',
    'Hosts not tested live',
    hostsTable()
      .filter((h) => h.level !== 'tested live')
      .map((h) => h.name),
  );
});

test('every format decision 0008 names carries the mark it gives', () => {
  const marks: [page: string, heading: string, mark: string][] = [
    ['config', 'Keys', STABLE],
    ['config', 'Reviewer entries', STABLE],
    ['config', 'Provider settings', STABLE],
    ['config', 'Default models', STABLE],
    ['scope-lines', 'Lines in scope.md', STABLE],
    ['scope-lines', 'Lines in tasks.md', STABLE],
    ['files', 'Committed records', STABLE],
    ['commands', 'Commands', STABLE],
    ['commands', 'Skills', STABLE],
    ['scenarios', 'Scenario keys', NEW],
    ['scenarios', 'Steps', NEW],
    ['scenarios', 'Fault actions', NEW],
    ['scenarios', 'sim.json', NEW],
    ['files', 'Simulation and proof records', NEW],
    ['files', 'The proof report folder', NEW],
    ['hosts', 'Hosts not tested live', NEW],
  ];
  for (const [page, heading, mark] of marks) {
    const text = section(read(`docs/reference/${page}.md`), heading);
    assert.ok(
      text?.includes(`Stability: ${mark}.`),
      `docs/reference/${page}.md, "${heading}" needs the line "Stability: ${mark}."`,
    );
    assert.ok(
      !textValue(text).includes(`Stability: ${mark === STABLE ? NEW : STABLE}.`),
      `${page}, "${heading}" carries both marks`,
    );
  }
});

test('every link in docs/guide and docs/reference is relative and resolves, and every command and skill named exists', () => {
  const usage = helpText();
  for (const page of docPages()) {
    const md = read(page);
    for (const link of links(md)) {
      assert.ok(
        !link.includes('speedsharmaai/phaseproof/blob/'),
        `${page}: ${link} should be a relative link`,
      );
      const target = localTarget(link, page);
      if (!target) continue;
      assert.ok(existsSync(at(target.path)), `${page}: ${link}`);
      if (target.anchor)
        assert.ok(
          statSync(at(target.path)).isFile() && anchors(read(target.path)).includes(target.anchor),
          `${page}: ${link} names no heading`,
        );
    }
    // The help is prose too ("every tool phaseproof knows"), so its copy is not read for command names.
    for (const name of commandsNamed(md.replace(usage, '')))
      assert.ok(COMMAND_NAMES.includes(name), `${page}: phaseproof ${name}`);
    for (const name of skillsNamed(md))
      assert.ok(SKILLS.includes(name), `${page}: /phaseproof:${name}`);
  }
});

test('the leak check finds a home path, a machine name and a secret, also inside a zip, and passes clean text', () => {
  const look = (text: string) =>
    leaks([{ name: 'f', data: Buffer.from(text) }], {
      names: ['zaphod', 'runner'],
      secrets: ['hunter2hunter2'],
    });
  assert.equal(look('/Users/zed/app').length, 1);
  assert.equal(look('C:\\Users\\zed\\app').length, 1);
  assert.equal(look('built by Zaphod today').length, 1);
  assert.equal(look(`x ${Buffer.from('hunter2hunter2').toString('base64')}`).length, 1);
  assert.deepEqual(look('a scenario runner in /home/node/app, zaphodian'), []);
  assert.deepEqual(
    composeSecrets(
      '  DB_PASSWORD: "s3cretpw"\n  API_KEY: ${API_KEY}\n  URL: amqp://me:pa55word@mq/\n',
    ),
    ['s3cretpw', 'pa55word'],
  );
  const packed = unzip(
    zip([{ name: 'a/index.html', data: Buffer.from('/Users/zed '.repeat(50)) }]),
  );
  assert.equal(packed[0]?.name, 'a/index.html');
  assert.equal(leaks(packed, {}).length, 1);
});

const sample = fileURLToPath(at('docs/sample-proof'));
test(
  'the committed sample reports hold no home path, machine name, user or example secret',
  { skip: existsSync(sample) ? false : 'docs/sample-proof does not exist yet' },
  () => {
    const secrets = ['orders', 'chat'].flatMap((example) => {
      const root = fileURLToPath(at(`examples/${example}`));
      return [
        ...collectSecrets(root).secrets,
        ...['docker-compose.yml', 'sim/compose.sim.yml'].flatMap((f) =>
          composeSecrets(read(`examples/${example}/${f}`)),
        ),
      ];
    });
    const files = reportFiles(sample);
    assert.ok(
      files.some((f) => f.name.includes('.zip!')),
      'the zips are read too',
    );
    const host = hostname();
    assert.deepEqual(
      leaks(files, { names: [userInfo().username, host, must(host.split('.')[0])], secrets }),
      [],
    );
  },
);
