// The old calls, as the tests make them.
import { keepNewest as keep } from '../../../../src/sim/io/index.ts';

export { EvidenceError, KEEP_RUNS, LARGE_VIDEO, EVIDENCE_LIMITS as LIMITS } from '../../../../src/sim/index.ts';
export { collect, copyHashed, hashFile, readShots, walk } from '../../../../src/sim/io/index.ts';

export const keepNewest = (root, phase, run, cacheDir, protect) => keep(root, { phase, run, cacheDir, protect });
