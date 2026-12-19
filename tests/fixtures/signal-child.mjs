// Test tooling: the real signal guard with a slow cleanup, in its own process. node signal-child.mjs <dir> <say: ok|throws>
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { onSignals } from '../../scripts/lib/sim/run.mjs';

const [dir, say] = process.argv.slice(2);
const keys = join(dir, 'keys.json');
writeFileSync(keys, '{"KEY":"secret"}');
onSignals(async () => {
  rmSync(keys);
  await new Promise((r) => setTimeout(r, 600));
  writeFileSync(join(dir, 'done'), 'finished');
}, say === 'throws' ? () => {
  throw new Error('terminal closed');
} : null);
console.log('ready');
setInterval(() => {}, 1000);
