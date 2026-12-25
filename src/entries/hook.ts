import { runPreTool } from '../cli/io';
import { hostArg } from '../hosts/index';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
const { text, code, err } = runPreTool(raw, undefined, hostArg(process.argv.slice(2)));
process.stdout.write(text);
if (err) process.stderr.write(err);
process.exitCode = code;
