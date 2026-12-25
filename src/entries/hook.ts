import { run } from '../cli/io/pre-tool';
import { hostArg } from '../hosts/index';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
const { text, code, err } = run(raw, undefined, hostArg(process.argv.slice(2)));
process.stdout.write(text);
if (err) process.stderr.write(err);
process.exitCode = code;
