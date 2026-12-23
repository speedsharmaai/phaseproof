import { respond } from '../cli/session.mjs';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respond(raw));
