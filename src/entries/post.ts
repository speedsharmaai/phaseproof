import { respond } from '../cli/post.mjs';
import { hostArg } from '../hosts/index.mjs';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respond(raw, undefined, hostArg(process.argv.slice(2))));
