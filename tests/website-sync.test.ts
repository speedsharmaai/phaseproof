import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BASE, readHeader, sectionPages, sidebar, slugify } from '../website/scripts/pages.mjs';
import {
  header,
  lastChange,
  rewrite,
  rewriteLinks,
  sources,
  syncDocs,
} from '../website/scripts/sync-docs.mjs';
import { docPages, git, put, tempProject } from './helpers';
import { anchors } from './markdown';
import { dig, must } from './guards';
import { textValue } from '../src/kernel';

const WHEN = '2020-03-04T05:06:07.000Z';
const page = (title: string, order: number, body = '', description = `About ${title}.`) =>
  `---\ntitle: ${title}\ndescription: "${description}"\norder: ${order}\n---\n\n# ${title}\n\n${body}\n`;
const count = (folder: string) => readdirSync(folder).filter((f) => f.endsWith('.md')).length;

// A small repository with one commit at a fixed past date, and an empty folder for the site.
function fixture(t: TestContext, files = {}) {
  const root = tempProject(t);
  const site = tempProject(t);
  const all = {
    'README.md': '# R\n',
    'CHANGELOG.md': '# Changelog\n\n## 1.0.0\n\n- [the guide](docs/guide/zebra.md)\n',
    'scripts/a.mjs': '\n',
    '.github/assets/flow-light.png': 'light',
    '.github/assets/flow-dark.png': 'dark',
    'docs/sample-proof/chat/index.html': '<p>report</p>',
    'docs/sample-proof/chat.zip': 'zip',
    'docs/guide/zebra.md': page(
      'Zebra',
      1,
      '[next](apple.md) and [readme](../../README.md#install)',
    ),
    'docs/guide/apple.md': page('Apple', 2),
    'docs/reference/commands.md': page('Commands', 1),
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) put(root, rel, text);
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  const r = spawnSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-q',
      '-m',
      'docs',
    ],
    { cwd: root, env: { ...process.env, GIT_AUTHOR_DATE: WHEN, GIT_COMMITTER_DATE: WHEN } },
  );
  assert.equal(r.status, 0);
  return { root, site, read: (rel: string) => readFileSync(join(site, rel), 'utf8') };
}

const context = (root: string) => ({
  root,
  pages: new Map(sources(root).map((p) => [p.from, p.to])),
  pictures: new Map(),
});

test('every guide and reference page gets a copy, and the changelog becomes one page', (t) => {
  const { root, site, read } = fixture(t);
  assert.equal(syncDocs(root, site).length, 4);
  assert.equal(count(join(site, 'guide')), 2);
  assert.equal(count(join(site, 'reference')), 1);
  const changelog = readHeader(read('changelog.md'));
  assert.equal(dig(changelog, 'fields', 'title'), 'Changelog');
  assert.ok(dig(changelog, 'fields', 'description'));
  assert.equal(
    dig(changelog, 'fields', 'search'),
    'false',
    'the search is for the guides and the reference',
  );
  assert.match(textValue(dig(changelog, 'body')), /\[the guide\]\(\/guide\/zebra\)/);
});

test('this repository syncs, with as many pages on the site as under docs/', (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const site = tempProject(t);
  syncDocs(root, site);
  assert.equal(count(join(site, 'guide')) + count(join(site, 'reference')), docPages().length);
  for (const name of ['chat', 'orders'])
    assert.ok(existsSync(join(site, `public/sample-proof/${name}/index.html`)));
});

test('pages removed from docs/ are removed from the site, and committed files stay', (t) => {
  const { root, site } = fixture(t);
  put(site, 'guide/old-name.md', 'left over');
  put(site, 'public/icon.svg', '<svg/>');
  syncDocs(root, site);
  assert.ok(!existsSync(join(site, 'guide/old-name.md')));
  assert.ok(existsSync(join(site, 'public/icon.svg')), 'what the site commits stays');
});

test('a page with no description, title or order stops the copy and names the file', (t) => {
  const { root, site } = fixture(t, {
    'docs/guide/bare.md': '---\ntitle: Bare\norder: 3\n---\n\n# Bare\n',
  });
  assert.throws(() => syncDocs(root, site), /docs\/guide\/bare\.md: the header needs/);
  assert.ok(!existsSync(join(site, 'guide')), 'nothing is written when the copy stops');
  assert.throws(() => header('docs/guide/x.md', { description: 'd', order: '1' }), /x\.md/);
  assert.throws(
    () => header('docs/guide/x.md', { title: 'T', description: 'd', order: 'first' }),
    /x\.md/,
  );
});

test('a description over 160 characters stops the copy', () => {
  assert.throws(
    () => header('docs/guide/long.md', { title: 'T', description: 'd'.repeat(161), order: '1' }),
    /long\.md: the description is 161/,
  );
  const long = header('docs/guide/long.md', {
    title: 'T',
    description: 'd'.repeat(160),
    order: '1',
  });
  assert.equal(dig(long, 'order'), 1);
});

test('the header reader takes quoted values and CRLF line endings', () => {
  const read = readHeader(
    '---\r\ntitle: "A: \\"b\\""\r\ndescription: \'it\'\'s\'\r\norder: 2\r\n---\r\ntext\r\n',
  );
  assert.deepEqual(dig(read, 'fields'), { title: 'A: "b"', description: "it's", order: '2' });
  assert.equal(dig(read, 'body'), 'text\n');
  assert.deepEqual(readHeader('# no header\n'), { fields: {}, body: '# no header\n' });
});

test('a link to another page becomes a site address, and one elsewhere in the repository goes to GitHub', (t) => {
  const { root } = fixture(t);
  const url = (link: string, from = 'docs/guide/zebra.md') =>
    dig(rewrite(link, from, context(root)), 'url');
  assert.equal(url('apple.md'), '/guide/apple');
  assert.equal(url('./apple.md#a-b'), '/guide/apple#a-b');
  assert.equal(url('../reference/commands.md'), '/reference/commands');
  assert.equal(url('../../CHANGELOG.md'), '/changelog');
  assert.equal(
    url('../../README.md'),
    'https://github.com/speedsharmaai/phaseproof/blob/main/README.md',
  );
  assert.equal(
    url('../../scripts'),
    'https://github.com/speedsharmaai/phaseproof/tree/main/scripts',
  );
  assert.equal(
    url('../../scripts/'),
    'https://github.com/speedsharmaai/phaseproof/tree/main/scripts',
  );
  assert.equal(url('../..'), 'https://github.com/speedsharmaai/phaseproof');
  for (const same of ['#here', 'https://example.com/a.md', 'mailto:a@example.com'])
    assert.equal(url(same), same);
});

test('a link to nothing stops the copy and names the page and the link', (t) => {
  const { root, site } = fixture(t, {
    'docs/guide/dead.md': page('Dead', 3, '[x](./no-such-page.md)'),
  });
  assert.throws(
    () => syncDocs(root, site),
    /docs\/guide\/dead\.md: the link \.\/no-such-page\.md points at nothing/,
  );
  assert.throws(
    () => rewrite('./%zz.md', 'docs/guide/zebra.md', context(root)),
    /zebra\.md: the link \.\/%zz\.md points at nothing/,
  );
  const inner = join(root, 'docs');
  assert.throws(
    () => rewrite('../../README.md', 'guide/zebra.md', { ...context(root), root: inner }),
    /points at nothing/,
    'a file that exists outside the repository',
  );
});

test('a link written inside code is left alone, and a raw HTML link or a [name]: line stops the copy', (t) => {
  const { root } = fixture(t);
  const md =
    'Write `[x](./nope.md)` or:\n\n```\n[y](./nope.md)\n<a href="./nope.md">\n```\n\n[`code` text](apple.md "A title")\n';
  assert.equal(
    rewriteLinks(md, 'docs/guide/zebra.md', context(root)),
    md.replace('(apple.md "A title")', '(/guide/apple "A title")'),
  );
  assert.throws(
    () => rewriteLinks('<img src="x.png">', 'docs/guide/zebra.md', context(root)),
    /as a Markdown link or picture/,
  );
  assert.throws(
    () => rewriteLinks('[x][r]\n\n[r]: apple.md\n', 'docs/guide/zebra.md', context(root)),
    /write \[r\]: \.\.\. as a Markdown link/,
  );
});

test('a run of backticks that never closes does not hide the links after it', (t) => {
  const { root } = fixture(t);
  const md =
    'only ``` fences and `a` tick.\nNext `b` [apple](apple.md)\n\nA lone ` here.\n\n[apple](apple.md) and ` there\n';
  assert.equal(
    rewriteLinks(md, 'docs/guide/zebra.md', context(root)),
    md.replaceAll('(apple.md)', '(/guide/apple)'),
  );
});

test('a light and a dark picture come out as two marked pictures, served by the site', (t) => {
  const pair =
    '![flow](../../.github/assets/flow-light.png#gh-light-mode-only)\n![flow](../../.github/assets/flow-dark.png#gh-dark-mode-only)';
  const { root, site, read } = fixture(t, { 'docs/guide/pics.md': page('Pics', 3, pair) });
  syncDocs(root, site);
  assert.match(
    read('guide/pics.md'),
    /!\[flow\]\(\/pictures\/flow-light\.png\)\{\.only-light\}\n!\[flow\]\(\/pictures\/flow-dark\.png\)\{\.only-dark\}/,
  );
  assert.equal(read('public/pictures/flow-light.png'), 'light');
  assert.equal(read('public/pictures/flow-dark.png'), 'dark');
});

test('two different pictures with one name stop the copy', (t) => {
  const { root, site } = fixture(t, {
    'docs/flow-light.png': 'other',
    'docs/guide/pics.md': page(
      'Pics',
      3,
      '![a](../../.github/assets/flow-light.png) ![b](../flow-light.png)',
    ),
  });
  assert.throws(() => syncDocs(root, site), /two pictures are called flow-light\.png/);
});

test('the sample report is copied whole and linked so the browser opens the file', (t) => {
  const { root, site, read } = fixture(t, {
    'docs/guide/proof.md': page(
      'Proof',
      3,
      '[open](../sample-proof/chat/index.html) [zip](../sample-proof/chat.zip)',
    ),
  });
  syncDocs(root, site);
  assert.ok(
    read('guide/proof.md').includes(`[open](${BASE}sample-proof/chat/index.html){target="_self"}`),
  );
  assert.ok(read('guide/proof.md').includes(`[zip](${BASE}sample-proof/chat.zip){target="_self"}`));
  assert.equal(read('public/sample-proof/chat/index.html'), '<p>report</p>');
  assert.equal(read('public/sample-proof/chat.zip'), 'zip');
});

test("each copy carries the date of its source's last commit, and a page with no history today's", (t) => {
  const { root, site, read } = fixture(t);
  put(root, 'docs/guide/new.md', page('New', 3));
  syncDocs(root, site);
  assert.match(read('guide/zebra.md'), new RegExp(`\\nlastUpdated: ${WHEN}\\n`));
  assert.match(read('changelog.md'), new RegExp(`\\nlastUpdated: ${WHEN}\\n`));
  assert.equal(
    lastChange(root, 'docs/guide/new.md', new Date('2030-01-02T00:00:00Z')),
    '2030-01-02T00:00:00.000Z',
  );
  assert.ok(
    Date.now() -
      Date.parse(textValue(dig(readHeader(read('guide/new.md')), 'fields', 'lastUpdated'))) <
      60000,
  );
});

test('the sidebar lists the pages that exist, in their order', (t) => {
  const { root, site } = fixture(t);
  syncDocs(root, site);
  assert.deepEqual(sidebar(site), [
    {
      text: 'Guide',
      items: [
        { text: 'Zebra', link: '/guide/zebra' },
        { text: 'Apple', link: '/guide/apple' },
      ],
    },
    { text: 'Reference', items: [{ text: 'Commands', link: '/reference/commands' }] },
  ]);
  assert.deepEqual(sectionPages(site, 'none'), []);
});

test('heading addresses on the site are the ones GitHub gives', () => {
  const headings = [
    '1. Map what the project talks to',
    'What `sim run --online` sends',
    'config.json',
    'A, B & C: d_e - f',
    'Ünïcode (x)',
  ];
  for (const rel of [...docPages()]) {
    const md = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')
      .replace(/\r\n?/g, '\n')
      .replace(/^ {0,3}```[^\n]*\n[\s\S]*?^ {0,3}```[ \t]*$/gm, '');
    headings.push(
      ...[...md.matchAll(/^#{1,6} +(.+?)[ \t#]*$/gm)].map((m) =>
        must(m[1]).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'),
      ),
    );
  }
  // The site is handed a heading's text without its backticks and link addresses.
  for (const heading of headings)
    assert.equal(slugify(heading.replaceAll('`', '')), anchors(`# ${heading}`)[0], heading);
});

test('run as a command, the script copies the repository it sits in, or says which page stops it', (t) => {
  const { root } = fixture(t);
  cpSync(
    fileURLToPath(new URL('../website/scripts', import.meta.url)),
    join(root, 'website/scripts'),
    { recursive: true },
  );
  const run = () =>
    spawnSync(process.execPath, [join(root, 'website/scripts/sync-docs.mjs')], {
      encoding: 'utf8',
    });
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /copied 4 pages/);
  assert.equal(count(join(root, 'website/guide')), 2);
  put(root, 'docs/guide/bare.md', '# Bare\n');
  const stopped = run();
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /docs\/guide\/bare\.md: the header needs/);
});
