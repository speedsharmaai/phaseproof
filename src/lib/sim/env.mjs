// The old calls, for the files here that are not converted yet.
import { archIssues as issues, dockerDiagnostics as diagnose } from '../../sim/io/index.ts';
import { client } from './bound.mjs';

export { MIN_COMPOSE } from '../../sim/index.ts';

export const archIssues = (root, images) => issues(client(root), images);
export const dockerDiagnostics = (root) => diagnose({ root, docker: client(root) });
