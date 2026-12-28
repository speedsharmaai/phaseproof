import { respondPostTool } from '../cli/io';
import { hostArg } from '../hosts/index';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respondPostTool(raw, undefined, hostArg(process.argv.slice(2))));
