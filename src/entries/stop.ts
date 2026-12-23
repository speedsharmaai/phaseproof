import { respond } from '../cli/stop.mjs';
import { readAll } from '../kernel/io/stdin';

const raw = await readAll(process.stdin);
process.stdout.write(respond(raw));
