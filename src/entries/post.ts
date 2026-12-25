import { respond } from '../cli/io/post-tool';
import { hostArg } from '../hosts/index';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respond(raw, undefined, hostArg(process.argv.slice(2))));
