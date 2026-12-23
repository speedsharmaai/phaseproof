import { run } from '../cli/hook.mjs';
import { hostArg } from '../hosts/index.mjs';
import { readAll } from '../kernel/io/stdin';

const raw = await readAll(process.stdin);
const { text, code, err } = run(raw, undefined, hostArg(process.argv.slice(2)));
process.stdout.write(text);
if (err) process.stderr.write(err);
process.exitCode = code;
