// Test tooling: one run of `unnoticed` in its own process, so a test can send it real signals.
// node unnoticed-child.mjs (the built copy) <root> <test command>. It prints the outcome's state.
import { readSplit, runUnnoticed } from '../../src/unnoticed/io';
import { textValue } from '../../src/kernel';

const [first, second] = process.argv.slice(2);
const root = textValue(first);
const split = readSplit(root, 'HEAD', []);
const outcome = await runUnnoticed({
  ...split,
  top: root,
  root,
  test: textValue(second),
  then: null,
  setup: null,
  minutes: 10,
  say: (what) => process.stderr.write(`${what}\n`),
});
process.stdout.write(outcome.state);
