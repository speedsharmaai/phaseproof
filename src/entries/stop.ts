import { respondStop } from '../cli/io';
import { readAll } from '../kernel/io';

const raw = await readAll(process.stdin);
process.stdout.write(respondStop(raw));
