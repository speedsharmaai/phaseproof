// The old calls, for the files here that are not converted yet.
import { mergedModel as merged } from '../../sim/io/index.ts';
import { client } from './bound.mjs';

export { overlayFile, overlayProblems, overlaySummary } from '../../sim/index.ts';

export const mergedModel = (root, files) => merged({ root, docker: client(root) }, files);
