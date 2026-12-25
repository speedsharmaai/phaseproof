import { respond } from '../cli/io/session';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respond(raw));
