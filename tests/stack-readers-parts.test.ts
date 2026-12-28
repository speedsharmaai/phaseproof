// The manifest, deployment and spec readers of the stack map, one part at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mirrored, wordBefore } from '../src/stack/readers/backwards';
import { readCompose } from '../src/stack/readers/compose';
import { readEnv } from '../src/stack/readers/env';
import { gemOf, groupNames, isEnd } from '../src/stack/readers/gem-lines';
import { readGemfile } from '../src/stack/readers/gemfile';
import { readGoMod } from '../src/stack/readers/go-mod';
import { gradlePieces } from '../src/stack/readers/gradle-pieces';
import { readGradle } from '../src/stack/readers/gradle';
import { readComposer, readNpm, sectionsOf } from '../src/stack/readers/package-json';
import { pipName } from '../src/stack/readers/pip-name';
import { readPom } from '../src/stack/readers/pom';
import { readPyproject } from '../src/stack/readers/pyproject';
import { problemAt, readDocuments } from '../src/stack/readers/read';
import { readRequirements } from '../src/stack/readers/requirements';
import { readSpec } from '../src/stack/readers/spec';
import { bracketDepth, quotedStrings, tableHead } from '../src/stack/readers/toml';
import { readHelm, readKube } from '../src/stack/readers/workloads';
import { xmlPieces } from '../src/stack/readers/xml';
import { field } from '../src/kernel';
import type { Manifest } from '../src/stack/readers/read';
import type { Node } from '../src/stack/yaml';
import { must } from './guards';
import { asyncApi } from './stack-calls';

const names = ({ value }: { readonly value: Manifest }) =>
  value.deps.map((dep) => `${dep.pkg}:${dep.line}`);

test('the problems of a YAML file keep the order of the file', () => {
  const read = (root: Node) => ({ value: [root.line], problems: [problemAt(root.line, 'seen')] });
  assert.deepEqual(readDocuments('a: 1\n---\nb: !x\n---\nc: 1\n', read), {
    value: [1, 5],
    problems: [
      'line 1: seen',
      'line 3: a tag, or an anchor or alias in a place this reader does not read',
      'line 5: seen',
    ],
  });
});

test('compose services, and a services key that is no map', () => {
  const { value, problems } = readCompose(
    'services:\n  a:\n    image: redis\n    build: ./a\n    depends_on: [b]\n    ports:\n      - 1:2\n  c:\n    build:\n      context: x\n    depends_on:\n      a: {}\n---\nservices: 1\n',
  );
  assert.deepEqual(value[0], {
    name: 'a',
    line: 2,
    image: 'redis',
    imageLine: 3,
    build: { context: './a', line: 4 },
    depends: ['b'],
    ports: ['1:2'],
  });
  assert.deepEqual(
    [must(value[1]?.build).context, must(value[1]).depends, must(value[1]).image],
    ['x', ['a'], undefined],
  );
  assert.deepEqual(problems, ['line 14: services is not a map of names']);
  const [bare] = readCompose('services:\n  a:\n    build:\n      args: 1\n').value;
  assert.equal(bare?.build?.context, '.');
});

test('workloads of Kubernetes and of Helm values', () => {
  const pod = (indent: string) => `${indent}containers:\n${indent}  - image: redis\n`;
  const cron = `kind: CronJob\nmetadata:\n  name: n\nspec:\n  jobTemplate:\n    spec:\n      template:\n        spec:\n${pod('          ')}`;
  const [job] = readKube(cron).value;
  assert.deepEqual(
    [job?.name, job?.image, job?.kind, job?.imageLine],
    ['n', 'redis', 'CronJob', 10],
  );
  assert.deepEqual(
    readKube(
      'kind: Service\nmetadata:\n  name: n\nspec:\n  template:\n    spec:\n      containers:\n        - image: x\n',
    ).value,
    [],
  );
  const helm = readHelm(
    'web:\n  image:\n    repository: r\noff:\n  enabled: false\n  image: x\nplain:\n  image: p\n',
  ).value;
  assert.deepEqual(
    helm.map((each) => [each.name, each.image, each.imageLine]),
    [
      ['web', 'r', 3],
      ['plain', 'p', 8],
    ],
  );
});

test('an OpenAPI and an AsyncAPI description', () => {
  const [open] = readSpec(
    'openapi: 3\ninfo:\n  title: T\npaths:\n  /a:\n    get: {}\n    parameters: []\n',
  ).value;
  assert.deepEqual(open, {
    title: 'T',
    titleLine: 3,
    type: 'openapi',
    operations: [{ op: 'GET /a', line: 6 }],
  });
  const [events] = readSpec(
    'asyncapi: 2\nservers:\n  s:\n    protocol: KAFKA\nchannels:\n  c:\n    publish:\n      operationId: send\n    subscribe: {}\n    other: 1\n',
  ).value;
  assert.deepEqual([asyncApi(events).protocol, events?.title, events?.titleLine], ['kafka', '', 1]);
  assert.deepEqual(
    must(asyncApi(events).channels[0]).operations.map((o) => o.op),
    ['publish send', 'subscribe'],
  );
  assert.equal(readSpec('swagger: 2\n').value[0]?.type, 'openapi');
  assert.deepEqual(readSpec('a: 1\n').value, []);
});

test('env keys, with values in quotes passed over', () => {
  const keys = readEnv('A=1\nexport B="x\nC=no\n\\" still\n"\nD=\'y\'\nE=`\n`\nF=2');
  assert.deepEqual(
    keys.map((k) => `${k.key}:${k.line}`),
    ['A:1', 'B:2', 'D:6', 'E:7', 'F:9'],
  );
  assert.deepEqual(
    readEnv('A="\n\nB=1\n"\nC=2').map((k) => k.key),
    ['A', 'C'],
  );
});

test('the lines of the keys of a JSON manifest', () => {
  const sections = sectionsOf('{"a":[{"b":1}],\n"d\\"": {\n"p": 1,\n"p": {"q":2}},\n"a":{"z":1}}');
  assert.deepEqual([...sections.keys()], ['a', 'd"']);
  assert.deepEqual([...must(sections.get('d"')).keys], [['p', 3]]);
  assert.equal(sections.get('a')?.line, 1);
  assert.deepEqual([...must(sections.get('a')).keys], [['z', 5]]);
  assert.deepEqual(names(readNpm('{\n"name":"n",\n"dependencies":\n{\n"x":"1"}}')), ['x:5']);
  assert.deepEqual(readNpm('{"name":1}').value, { name: null, deps: [] });
  assert.deepEqual(names(readComposer('{"require":{"php":1,"ext-x":1,"a/b":1}}')), ['a/b:1']);
  assert.throws(() => readNpm('{'), /not valid JSON/);
  assert.throws(() => readNpm('[]'), /not a JSON object/);
  assert.throws(() => readNpm('{"dependencies":null}'), /dependencies is not an object/);
});

test('a requirement names its package', () => {
  assert.deepEqual(
    ['a', 'a.b-c [x, y] >=1', 'a;m', 'a @ u', 'a (1)', '.a', 'a b', 'a[x'].map(pipName),
    ['a', 'a.b-c', 'a', 'a', 'a', null, null, null],
  );
});

test('requirements, includes and what cannot be named', () => {
  const read = readRequirements(
    '-r a.txt\n--constraint=c.txt\n-e .\ngit+https://x#egg=e\n./local\n--hash=x\nflask==1 # no\nx ; extra == "d"\n-e pkg',
  );
  assert.deepEqual(read.value.includes, [
    { path: 'a.txt', line: 1 },
    { path: 'c.txt', line: 2, constraint: true },
  ]);
  assert.deepEqual(names(read), ['e:4', 'flask:7', 'pkg:9']);
  assert.deepEqual(read.problems, [
    'line 3: a URL or path requirement',
    'line 5: a URL or path requirement',
  ]);
});

test('the shapes of TOML', () => {
  assert.deepEqual(quotedStrings('"a\\"b", \'c\', "open, \'d\''), ['a"b', 'c']);
  assert.deepEqual(['[a]', '[[b.c]]', '[]', '[', 'a]', '[a] x', '[a]]b]'].map(tableHead), [
    'a',
    'b.c',
    null,
    null,
    null,
    null,
    null,
  ]);
  assert.equal(bracketDepth('["]" , \']\', [ x ] "['), 1);
  assert.equal(bracketDepth(']]'), -2);
});

test('pyproject lists, over several lines, and Poetry tables', () => {
  const read = readPyproject(
    '[project]\nname = "n"\ndependencies = [\n  "a[x]>=1", # c\n  "b ; extra == \'t\'",\n  "?",\n]\n[tool.poetry.dependencies]\npython = "3"\nd = "1"\ne = {optional = true}\n??\n[tool.poetry.dependencies.f]\n[other]\nname = "no"\n',
  );
  assert.equal(read.value.name, 'n');
  assert.deepEqual(names(read), ['a:4', 'd:10']);
  assert.deepEqual(read.problems, [
    'line 6: a dependency this reader cannot parse',
    'line 12: a dependency line this reader cannot parse',
    'line 13: a dependency written as its own table, which this reader does not read',
  ]);
  assert.throws(
    () => readPyproject('[project]\ndependencies = "a"'),
    /line 2: dependencies that are not a list/,
  );
});

test('go.mod requirements', () => {
  const read = readGoMod(
    'module m\nrequire a/b v1\nrequire (\n c/d v1 // indirect\n e/f v2\n // note\n odd\n)\ng/h v1\nmodule last\n',
  );
  assert.equal(read.value.name, 'last');
  assert.deepEqual(names(read), ['a/b:2', 'e/f:5']);
  assert.deepEqual(read.problems, ['line 7: a require line this reader cannot parse']);
});

test('a pom is cut into its pieces, and stops at what is never closed', () => {
  assert.deepEqual(
    xmlPieces('a\n<!-- x\n --><![CDATA[y]]><b\n>').map((p) => [
      p.kind,
      field(p, 'text') ?? field(p, 'inner'),
      field(p, 'lines'),
    ]),
    [
      ['text', 'a', 0],
      ['text', '\n', 1],
      ['comment', undefined, 1],
      ['text', 'y', 0],
      ['tag', 'b\n', 1],
    ],
  );
  assert.equal(xmlPieces('<!-- '.repeat(100_000)).length, 1);
  for (const open of ['<!-->', '<!--->', '<!-- a>', '<![CDATA[ a>'])
    assert.deepEqual(xmlPieces(`${open}<b>`), [{ kind: 'unclosed' }], open);
  for (const open of ['<!-->', '<!--->'])
    assert.deepEqual(xmlPieces(open), [{ kind: 'unclosed' }], open);
  assert.deepEqual(
    xmlPieces('<a').map((piece) => piece.kind),
    ['unclosed'],
  );
  assert.deepEqual(
    xmlPieces('<!----><![CDATA[]]>').map((piece) => piece.kind),
    ['comment', 'text'],
  );
  assert.deepEqual(xmlPieces(''), []);
});

test('the runtime dependencies of a pom', () => {
  const dep = (inner: string) => `<dependency>${inner}</dependency>`;
  const ga = (a: string) => `<groupId>g</groupId><artifactId>${a}</artifactId>`;
  const read = readPom(
    `<project><artifactId>o<!-- c -->w<![CDATA[n]]></artifactId><dependencies>\n${dep(ga('a'))}\n${dep(`${ga('t')}<scope>test</scope>`)}${dep(`${ga('o')}<optional>true</optional>`)}${dep(`${ga('r')}<scope>runtime</scope>`)}\n${dep('<groupId>g</groupId>')}</dependencies></project>`,
  );
  assert.equal(read.value.name, 'own');
  assert.deepEqual(names(read), ['g:a:2', 'g:r:3']);
  assert.deepEqual(read.problems, ['line 4: a dependency without a group and an artifact']);
  assert.throws(() => readPom('<a></b>'), /closed out of order/);
  assert.throws(() => readPom('</a><!--'), /closed out of order/);
  assert.throws(() => readPom('<a><b'), /never closed/);
});

test('the name before a brace is read backwards, and only so far', () => {
  const before = (text: string) => wordBefore(mirrored(`${text}{`), text.length);
  assert.equal(before('dependencies'), 'dependencies');
  assert.equal(before(`a (x(y) z)  `), 'a');
  assert.equal(before('x'.repeat(70)), 'x'.repeat(64));
  assert.equal(before(`d${' '.repeat(200)}`), 'd');
  assert.equal(before(`d${' '.repeat(201)}`), '');
  assert.equal(before(`d(${' '.repeat(398)})`), 'd');
  assert.equal(before(`d(${' '.repeat(399)})`), '');
  assert.equal(before(`d${' '.repeat(200)}()`), 'd');
  assert.equal(before(`d${' '.repeat(598)}()`), 'd');
  assert.equal(before(`d${' '.repeat(599)}()`), '');
});

test('gradle pieces keep where they stand', () => {
  assert.deepEqual(
    gradlePieces('a /*\n*/ "b}" // c\n{').map((p) => p.text),
    ['a', '/*\n*/', '"b}"', '// c', '\n', '{'],
  );
  assert.deepEqual(
    gradlePieces("x/y 'o\np").map((p) => p.text),
    ['x', '/', 'y', "'o", '\n', 'p'],
  );
});

test('gradle declares what stands in a runtime dependencies block', () => {
  const read = readGradle(
    'dependencies {\n  /*\n  */ api "a:b:1"\n  implementation libs.x\n  foo "c:d"\n  nested { api "e:f" }\n}\nsubprojects {\n dependencies { runtime("g:h") // "i:j"\n }\n}\nbuildscript { dependencies { api "k:l" } }\n',
  );
  assert.deepEqual(names(read), ['a:b:3', 'g:h:9']);
  assert.deepEqual(read.problems, ['line 4: version catalog not read']);
});

test('what a Gemfile line says', () => {
  assert.equal(groupNames(' group :a, :b do '), ':a, :b');
  assert.equal(groupNames('group(:default) do'), ':default');
  assert.deepEqual(['groups do', 'group :a', 'group :ado'].map(groupNames), [null, null, null]);
  assert.deepEqual(gemOf(" gem ( 'rails', x"), { pkg: 'rails', rest: ', x' });
  assert.deepEqual(['gemspec', 'gem x', "gem 'a"].map(gemOf), [null, null, null]);
  assert.deepEqual(['  end', 'ending', 'end.'].map(isEnd), [true, false, true]);
});

test('gems of groups the app does not load are development ones', () => {
  const read = readGemfile(
    "group :test do\n  group :default do\n    gem 'a'\n  end\n  end\nend\ngem 'b'\ngem 'c', group: :test\ngem 'd', require: false\ngroup :default do\n gem 'e'\nend\n",
  );
  assert.deepEqual(
    read.value.deps.map((d) => [d.pkg, d.dev, d.noRequire]),
    [
      ['a', true, false],
      ['b', false, false],
      ['c', true, false],
      ['d', false, true],
      ['e', false, false],
    ],
  );
});

test('a string keeps its backslashes unless it is double quoted', () => {
  assert.deepEqual(quotedStrings(`"a\\"b" 'c\\d' "e" "`), ['a"b', 'c\\d', 'e']);
  assert.deepEqual(
    [bracketDepth('plain'), bracketDepth('x = [ "]"'), bracketDepth(']')],
    [0, 1, -1],
  );
});
