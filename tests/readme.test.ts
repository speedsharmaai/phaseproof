import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COMMAND_NAMES } from '../src/cli/io/commands';
import { anchors, codeText, commandsNamed, links, localTarget, skillsNamed } from './markdown';

const at = (rel: string) => new URL(`../${rel}`, import.meta.url);
const read = (rel: string) => readFileSync(at(rel), 'utf8').replace(/\r\n?/g, '\n');
const readme = read('README.md');

test('the readers find commands, skills, links and anchors, so nothing below passes by looking at nothing', () => {
  const page =
    '# A `b`: c, d\n\n## Two words\n\n## Two words\n\nphaseproof is prose, `phaseproof sim up`, /phaseproof:approve.\n\n```\nnode /p/phaseproof.mjs roles\nphaseproof: phase 01 is not approved\ngit clone x/phaseproof ~/phaseproof\n```\n\n[x](docs/a.md#h) ![y](.github/b.png#gh-dark-mode-only) <img src="c.png"> `[no](nope.md)`\n';
  assert.deepEqual(commandsNamed(page).sort(), ['roles', 'sim']);
  assert.deepEqual(skillsNamed(page), ['approve']);
  assert.deepEqual(links(page), ['docs/a.md#h', '.github/b.png#gh-dark-mode-only', 'c.png']);
  assert.deepEqual(anchors(page), ['a-b-c-d', 'two-words', 'two-words-1']);
  assert.ok(!codeText(page).includes('is prose'));
  assert.deepEqual(commandsNamed('```\n$ phaseproof install codex\nphaseproof markers\n```\n'), [
    'install',
  ]);
});

test('a link is mapped to the file it names, from the page it is on', () => {
  assert.deepEqual(localTarget('../reference/files.md#x', 'docs/guide/a.md'), {
    path: 'docs/reference/files.md',
    anchor: 'x',
  });
  assert.deepEqual(localTarget('#x', 'README.md'), { path: 'README.md', anchor: 'x' });
  assert.deepEqual(localTarget('a.png#gh-light-mode-only', 'README.md'), {
    path: 'a.png',
    anchor: '',
  });
  assert.deepEqual(
    localTarget('https://github.com/speedsharmaai/phaseproof/blob/main/docs/a.md#h', 'README.md'),
    { path: 'docs/a.md', anchor: 'h' },
  );
  assert.deepEqual(
    localTarget(
      'https://github.com/speedsharmaai/phaseproof/raw/main/docs/a.zip?raw=1',
      'README.md',
    ),
    { path: 'docs/a.zip', anchor: '' },
  );
  assert.equal(
    localTarget(
      'https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml',
      'README.md',
    ),
    null,
  );
  assert.equal(localTarget('https://code.claude.com/docs/en/model-config', 'README.md'), null);
});

// Links to these exist outside this repository, in issues and in the plugin directory, so a heading can move its text but not go.
const OLD_HEADINGS = [
  'why',
  'how-a-phase-flows',
  'commands',
  'the-simulation',
  'scenarios-and-the-image-from-before-against-the-image-after',
  'the-proof-report',
  'model-routing',
  'changing-a-model-the-roles-section',
  'outside-reviewers',
  'other-tools',
  'what-the-gate-does-and-does-not-stop',
  'facts-bound-to-files',
  'what-it-writes-in-your-project',
  'what-it-runs-and-sends',
  'examples',
  'requirements',
  'privacy',
  'status',
  'related-projects',
  'license',
];

test('the headings the README had before 1.0 are still there', () => {
  assert.deepEqual(
    OLD_HEADINGS.filter((h) => !anchors(readme).includes(h)),
    [],
  );
});

test('every phaseproof command the README names exists in the script', () => {
  const named = commandsNamed(readme);
  assert.ok(named.length, 'the README names at least one command');
  for (const name of named) assert.ok(COMMAND_NAMES.includes(name), `phaseproof ${name}`);
});

test('every /phaseproof: skill the README names exists in skills/', () => {
  const named = skillsNamed(readme);
  assert.ok(named.length, 'the README names at least one skill');
  for (const name of named)
    assert.ok(existsSync(at(`skills/${name}/SKILL.md`)), `/phaseproof:${name}`);
});

test('every link and image in the README that points into this repository resolves, with its heading', () => {
  const local = links(readme)
    .map((link) => ({ link, target: localTarget(link, 'README.md') }))
    .flatMap(({ link, target }) => (target ? [{ link, target }] : []));
  assert.ok(local.length, 'the README links into the repository');
  for (const { link, target } of local) {
    assert.ok(existsSync(at(target?.path)), `${link}: ${target.path} does not exist`);
    if (!target.anchor) continue;
    assert.ok(
      statSync(at(target?.path)).isFile() && target?.path.endsWith('.md'),
      `${link}: only a Markdown page has headings`,
    );
    assert.ok(
      anchors(read(target?.path)).includes(target?.anchor),
      `${link}: no heading "${target.anchor}" in ${target.path}`,
    );
  }
});
