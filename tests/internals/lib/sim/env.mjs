// The old calls, as the tests make them.
import { archIssues as issues, dockerDiagnostics as diagnose } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';

export { MIN_COMPOSE } from '../../../../src/sim/index.ts';

export const archIssues = (root, images) => issues(client(root), images);
export const dockerDiagnostics = (root) => diagnose({ root, docker: client(root) });
