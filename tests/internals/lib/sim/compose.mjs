// The old calls, as the tests make them.
import { composeArgs as withFiles, renderedArgs as fromFile } from '../../../../src/sim/index.ts';
import { projectName } from '../../../../src/sim/io/index.ts';

export { DOOR_DIGEST, DOOR_IMAGE, doorHealth, doorSpec, MOCK_IMAGE, probeName, PROBE_IMAGE, projectFilter, sealedNetwork } from '../../../../src/sim/index.ts';
export { projectName };

const of = (root) => ({ root, project: projectName(root) });

export const composeArgs = (root, manifest, ...rest) => withFiles(of(root), manifest, rest);
export const renderedArgs = (root, file, ...rest) => fromFile(of(root), file, rest);
