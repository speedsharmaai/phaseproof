// The parts of the YAML reader of the stack map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnchorName, newAnchors, newBudget, useAlias } from '../src/stack/yaml/anchors';
import { stripComment } from '../src/stack/yaml/comment';
import { readDocument } from '../src/stack/yaml/document';
import { parseDocs, parseYaml } from '../src/stack/yaml/documents';
import { readFlow } from '../src/stack/yaml/flow';
import { openMap, toKey, toList, type ListFrame } from '../src/stack/yaml/frames';
import {
  bad,
  entry,
  listNode,
  mapNode,
  scalar,
  sizeOf,
  Unreadable,
  type Node,
} from '../src/stack/yaml/node';
import { escaped, unquote } from '../src/stack/yaml/quoted';
import { isItem, rowsOf } from '../src/stack/yaml/rows';
import { looksLikeKey, readInline, splitKey } from '../src/stack/yaml/scalars';
import { field, textValue } from '../src/kernel';
import { first, must } from './guards';
import { entriesIn } from './stack-calls';

const anchors = (named: Readonly<Record<string, Node>> = {}) => {
  const made = newAnchors(newBudget());
  for (const [name, node] of Object.entries(named)) made.named.set(name, node);
  return made;
};

// A node as plain data, without the lines and sizes.
const plain = (node: Node | null): unknown => {
  const there = must(node, 'a node');
  if ('entries' in there) {
    return Object.fromEntries(there.entries.map((e) => [e.key, plain(e.value)]));
  }
  if ('list' in there) return there.list.map(plain);
  return 'scalar' in there ? there.scalar : undefined;
};

const flow = (text: string, named?: Readonly<Record<string, Node>>) =>
  plain(readFlow(text, 3, anchors(named)));
const refused = (run: () => unknown, why: RegExp) =>
  assert.throws(run, (error) => error instanceof Unreadable && why.test(error.message));

test('a problem names its line', () => {
  refused(() => bad(7, 'no'), /^line 7: no$/);
});

test('a size counts the node and all under it', () => {
  const leaf = { line: 1, scalar: 'a' };
  const list = listNode(1, [leaf, leaf]);
  assert.equal(sizeOf(leaf), 1);
  assert.equal(list.size, 3);
  assert.equal(mapNode(1, [{ key: 'k', line: 1, value: list }]).size, 4);
  assert.equal(entry(list, 'k'), undefined);
  assert.equal(entry(null, 'k'), undefined);
});

test('quoted text keeps what its quotes say', () => {
  assert.equal(unquote("'it''s \\n'", 1), "it's \\n");
  assert.equal(unquote('"a\\n\\t\\"\\x"', 1), 'a\n\t"x');
  assert.equal(unquote("''", 1), '');
  assert.equal(escaped('n') + escaped('t') + escaped('q'), '\n\tq');
  refused(() => unquote("'abc''", 4), /^line 4: a quote that is never closed/);
  refused(() => unquote('"abc\\', 4), /never closed/);
  refused(() => unquote('"a" b', 4), /text after a closing quote/);
});

test('a comment begins only after a space and outside quotes', () => {
  assert.equal(stripComment('a: b # c'), 'a: b ');
  assert.equal(stripComment('  # c'), '  ');
  assert.equal(stripComment('a#b'), 'a#b');
  assert.equal(stripComment('a: "x # y" # z'), 'a: "x # y" ');
  assert.equal(stripComment('a: "x \\" # y"'), 'a: "x \\" # y"');
  assert.equal(stripComment("[' #', 1] #"), "[' #', 1] ");
  assert.equal(stripComment("don't # y"), "don't ");
  assert.equal(stripComment("a: 'open # y"), "a: 'open # y");
});

test('rows are the lines that hold something', () => {
  assert.deepEqual(rowsOf('a:\n\n  # c\n\tb: 1 \r\n', 5), [
    { indent: 0, text: 'a:', line: 5, hasTab: false },
    { indent: 1, text: 'b: 1', line: 8, hasTab: true },
  ]);
  assert.deepEqual([isItem('-'), isItem('- a'), isItem('-a')], [true, true, false]);
});

test('a key ends at the first colon that separates', () => {
  assert.deepEqual(splitKey('a:b: c', 1), { key: 'a:b', isQuoted: false, rest: 'c' });
  assert.deepEqual(splitKey('"k 1":', 1), { key: 'k 1', isQuoted: true, rest: '' });
  refused(() => splitKey('abc', 1), /expected "key: value"/);
  refused(() => splitKey('? a: 1', 1), /a key this reader does not understand/);
  assert.deepEqual(
    [looksLikeKey('a: 1'), looksLikeKey('a:1'), looksLikeKey('{a}: 1')],
    [true, false, false],
  );
});

test('a value on one line is text, quoted text or a collection', () => {
  assert.equal(field(readInline('a b', 1, anchors()), 'scalar'), 'a b');
  assert.equal(field(readInline("'q: r'", 1, anchors()), 'scalar'), 'q: r');
  assert.deepEqual(plain(readInline('[a]', 1, anchors())), ['a']);
  refused(() => readInline('!t x', 1, anchors()), /a tag, or an anchor or alias/);
  refused(() => readInline('a: b', 1, anchors()), /a value with ": " in it/);
});

test('flow collections hold text, quotes, aliases and each other', () => {
  assert.deepEqual(flow("[a b, \"q, ]\\\"\", 'it''s', [1], {x: 2}, a:b, ]"), [
    'a b',
    'q, ]"',
    "it's",
    ['1'],
    { x: '2' },
    'a:b',
  ]);
  assert.deepEqual(
    flow('{ "a":1, b : , "c":*n, d:e: f, \'<<\': {}}', { n: { line: 1, scalar: 'N' } }),
    {
      a: '1',
      b: '',
      c: 'N',
      'd:e': 'f',
      '<<': {},
    },
  );
  assert.deepEqual(flow('[]'), []);
  // A backslash means nothing in single quotes.
  assert.deepEqual(flow("['a\\', b]"), ['a\\', 'b']);
  assert.deepEqual(flow('["x\\nb", "\\tcd"]'), ['x\nb', '\tcd'], 'only one character is escaped');
  assert.deepEqual(flow('[a\\", "x: y", "\\: "]'), ['a\\"', 'x: y', ': ']);
});

test('a flow collection that cannot be read says why', () => {
  const cases = [
    ['[a', /a list that does not end/],
    ['{a: 1', /a \{ \} map that does not end/],
    ['{', /a \{ \} map that does not end/],
    ['[,]', /an empty item/],
    ['{a:', /an empty item/],
    ['[&a]', /an anchor, a tag or block text/],
    ['[a[1]]', /in the middle of text/],
    ['[a: b]', /a value with ": "/],
    ['[a:', /a value with ": "/],
    ['["a" b]', /items in a \[ \] list that are not separated/],
    ['{a: [1] b}', /entries in a \{ \} map that are not separated/],
    ['{a}', /not "key: value"/],
    ['{"a" 1}', /not "key: value"/],
    ['{a":b}', /not "key: value"/],
    ['{"a"', /not "key: value"/],
    ['{: 1}', /a key this reader does not understand/],
    ['{a :"b"}', /not "key: value"/],
    ['{<<: 1}', /a merge key inside/],
    ['{a: 1, a: 2}', /a key that appears twice/],
    ['["a', /a quote that is never closed/],
    ['[*gone]', /not defined above it/],
    ['[1] x', /text after a closing bracket/],
    ['[[[[[[[[[1]]]]]]]]]', /nested too deeply/],
  ] satisfies [string, RegExp][];
  for (const [text, why] of cases) refused(() => readFlow(text, 3, anchors()), why);
  assert.deepEqual(flow('[[[[[[[[]]]]]]]]'), [[[[[[[[]]]]]]]]);
});

test('aliases share one budget, and what was spent stays spent', () => {
  const budget = newBudget();
  const made = newAnchors(budget);
  made.named.set('big', { line: 1, list: [], size: 6000 });
  const use = () => useAlias(made, { name: 'big', line: 2, isQuiet: false });
  assert.equal(field(use(), 'size'), 6000);
  refused(use, /^line 2: too many aliases/);
  made.named.set('one', { line: 1, scalar: 'x' });
  refused(() => useAlias(made, { name: 'one', line: 3, isQuiet: false }), /too many aliases/);
  made.named.set('text', { line: 1, unread: true });
  refused(() => useAlias(made, { name: 'text', line: 4, isQuiet: false }), /block text/);
  assert.throws(() => checkAnchorName('a b', 1), Unreadable);
  const two = parseDocs('a: &a [1]\nb: *a\n---\nc: *a\n');
  assert.match(textValue(two[1]?.error), /not defined above it/);
});

test('a document is read with any depth of nesting, without running out of stack', () => {
  const lines = Array.from({ length: 6000 }, (_, i) => `${' '.repeat(i)}a:`);
  const root = readDocument(lines.join('\n'), 1, newBudget());
  assert.equal(field(root, 'size'), 6001);
  assert.equal(readDocument('# only a comment', 1, newBudget()), null);
});

test('block text is passed over, and its tabs with it', () => {
  const root = parseYaml('command: |\n  one\n\ttwo\n   three\nb: 1\n');
  assert.deepEqual(
    entriesIn(root).map((e) => e.key),
    ['command', 'b'],
  );
  refused(() => parseYaml('a:\n\tb: 1\n'), /^line 2: a tab used as indentation/);
  refused(() => parseYaml('  a: 1\nb: 2\n'), /^line 2: unexpected indentation/);
});

test('an empty item of a list is followed by the next item, not by a list inside it', () => {
  assert.deepEqual(plain(parseYaml('-\n- a\n')), ['', 'a']);
  assert.deepEqual(plain(parseYaml('k:\n- a\n')), { k: ['a'] });
});

test('a merge key may name no map, and only one is allowed', () => {
  assert.deepEqual(field(plain(parseYaml('a: &e []\nm:\n  <<: *e\n  k: 1\n')), 'm'), { k: '1' });
  refused(() => parseYaml('a: &e []\nm:\n  <<: *e\n  <<: *e\n'), /two merge keys in one map/);
});

test('documents are divided by --- and ...', () => {
  assert.deepEqual(
    parseDocs('a: 1\n---\n\n...\n--- |\nskipped: 1\n--- # note\nb: 2\n').map(
      (d) => d.error ?? first(entriesIn(d.node)).key,
    ),
    ['a', 'line 5: content after "---" on the same line', 'b'],
  );
});

test('a finished value goes to the list or the key it was read for, under its anchor', () => {
  const anchors = newAnchors(newBudget());
  const list: ListFrame = {
    kind: 'list',
    handOver: null,
    indent: 0,
    line: 1,
    isQuiet: false,
    values: [],
  };
  toList(list, { anchor: 'a', anchors })({ line: 1, scalar: 'x' });
  toList(list, { anchor: null, anchors })({ line: 2, scalar: 'y' });
  assert.deepEqual(list.values.map(scalar), ['x', 'y']);
  const map = openMap({ indent: 0, line: 1, text: '', hasTab: false }, null);
  toKey(
    map,
    { key: 'k', isQuoted: false, line: 3, anchor: 'b' },
    anchors,
  )({ line: 3, scalar: 'z' });
  assert.deepEqual(map.entries, [{ key: 'k', line: 3, value: { line: 3, scalar: 'z' } }]);
  assert.deepEqual([...anchors.named.keys()], ['a', 'b']);
});
