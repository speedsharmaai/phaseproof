import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HIDDEN, makeRedactor, ordinary, variants } from '../src/kernel';

test('values that overlap are hidden as one, and each stretch is counted once', () => {
  const redactor = makeRedactor(['abcdefgh', 'efghijkl']);
  assert.equal(redactor.text('[abcdefghijkl] [abcdefgh]'), `[${HIDDEN}] [${HIDDEN}]`);
  assert.equal(redactor.count, 2);
});

test('the longest value that matches at a place wins', () => {
  assert.equal(makeRedactor(['abcdefgh', 'abcdefghij']).text('abcdefghij!'), `${HIDDEN}!`);
});

test('the beginning of a value left at the end of a text is hidden, but not for whole', () => {
  const redactor = makeRedactor(['the-long-secret-value']);
  assert.equal(redactor.text('cut: the-long-secr'), `cut: ${HIDDEN}`);
  assert.equal(redactor.whole('cut: the-long-secr'), 'cut: the-long-secr');
  assert.equal(redactor.text('short: the-lon'), 'short: the-lon');
});

test('a cut beginning that reaches over a hidden value becomes one stretch with it', () => {
  const redactor = makeRedactor(['aaaaaa', 'aaaaaa-bbbbbbbb-cccc']);
  assert.equal(redactor.text('x aaaaaa-bbbbbbbb'), `x ${HIDDEN}`);
  assert.equal(redactor.count, 1);
});

test('a header in a log line is hidden though no list names its value', () => {
  const redactor = makeRedactor([]);
  assert.equal(redactor.text('authorization: Bearer abc123def'), `authorization: Bearer ${HIDDEN}`);
  assert.equal(redactor.text('cookie=sid99887766'), `cookie=${HIDDEN}`);
  assert.equal(redactor.count, 2);
});

test('keys, numbers and nesting are cleaned, and what is too deep is dropped', () => {
  const redactor = makeRedactor(['123456789']);
  assert.deepEqual(redactor.deep({ 123456789: [123456789, 1234, true, null] }), {
    [HIDDEN]: [HIDDEN, 1234, true, null],
  });
  const deep = Array.from({ length: 200 }).reduce((value) => [value], 'x');
  assert.match(JSON.stringify(redactor.deep(deep)), /<too deep>/);
});

test('a value is found in JSON, in a URL, in HTML and in base64', () => {
  const secret = 'p@ss "word" <1>';
  const forms = variants(secret);
  for (const form of [
    secret,
    JSON.stringify(secret).slice(1, -1),
    encodeURIComponent(secret),
    'p@ss &quot;word&quot; &lt;1&gt;',
    Buffer.from(`user:${secret}`).toString('base64'),
  ]) {
    assert.ok(
      forms.some((known) => form.includes(known)),
      form,
    );
  }
  assert.ok(forms.every((form) => form.length >= 6));
});

test('a value that cannot be written in a URL still has its other forms', () => {
  assert.ok(variants('lone\ud800surrogate').includes('lone\ud800surrogate'));
});

test('an ordinary setting under an ordinary name is not a secret', () => {
  assert.equal(ordinary('NODE_ENV', 'production'), true);
  assert.equal(ordinary('DB_PASSWORD', 'production'), false);
  assert.equal(ordinary('HOST', 'db', ['db']), true);
  assert.equal(ordinary('URL', 'redis://db:6379', ['db']), true);
  assert.equal(ordinary('URL', 'redis://user:pw@localhost'), false);
  assert.equal(ordinary('URL', 'http://localhost/path'), false);
  assert.equal(ordinary('URL', 'ftp://localhost'), false);
  assert.equal(ordinary('URL', 'http://example.com'), false);
});

test('of two cut beginnings at the end of a text, the earlier one decides where hiding starts', () => {
  const redactor = makeRedactor(['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'IJKLMNOPQRSTUVWX-other']);
  assert.equal(redactor.text('cut: ABCDEFGHIJKLMNOPQR'), `cut: ${HIDDEN}`);
});

test('a cut beginning is found where an earlier look alike does not fit', () => {
  const redactor = makeRedactor(['abababab-the-rest-of-a-long-value']);
  assert.equal(redactor.text('x abababab! abababab-the-re'), `x abababab! ${HIDDEN}`);
  // Two places that overlap: the first does not fit, the one two characters on does.
  const repeated = makeRedactor(['abababababab-end']);
  assert.equal(repeated.text('x !ababababab!ababababab'), `x !ababababab!${HIDDEN}`);
  assert.equal(repeated.text('x ab!abababababab-e'), `x ab!${HIDDEN}`);
  // The third place is the first that fits.
  const twice = makeRedactor(['abababababab-end-of-the-value']);
  assert.equal(twice.text(`x ${'ab'.repeat(9)}-end`), `x ababab${HIDDEN}`);
  assert.equal(redactor.text('(a.b)*c+ and (a.b)*c+d'), '(a.b)*c+ and (a.b)*c+d');
  assert.equal(makeRedactor(['(a.b)*c+d[e]']).text('got (a.b)*c+d'), `got ${HIDDEN}`);
});

test('a URL form is found with its escapes in lower case', () => {
  const redactor = makeRedactor(['key/with/slashes']);
  assert.equal(redactor.text('at key%2fwith%2fslashes.'), `at ${HIDDEN}.`);
});
