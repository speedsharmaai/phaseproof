// The old calls, for the files here that are not converted yet.
import { composeArgs as withFiles, renderedArgs as fromFile } from '../../sim/index.ts';
import { projectName } from '../../sim/io/index.ts';

export { DOOR_DIGEST, DOOR_IMAGE, doorHealth, doorSpec, MOCK_IMAGE, probeName, PROBE_IMAGE, projectFilter, sealedNetwork } from '../../sim/index.ts';
export { projectName };

const of = (root) => ({ root, project: projectName(root) });

export const composeArgs = (root, manifest, ...rest) => withFiles(of(root), manifest, rest);
export const renderedArgs = (root, file, ...rest) => fromFile(of(root), file, rest);
