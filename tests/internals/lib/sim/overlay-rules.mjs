// The old calls, as the tests make them.
import { mergedModel as merged } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';

export { overlayFile, overlayProblems, overlaySummary } from '../../../../src/sim/index.ts';

export const mergedModel = (root, files) => merged({ root, docker: client(root) }, files);
