// The old calls, for the files here that are not converted yet.
import { keepNewest as keep } from '../../sim/io/index.ts';

export { EvidenceError, KEEP_RUNS, LARGE_VIDEO, EVIDENCE_LIMITS as LIMITS } from '../../sim/index.ts';
export { collect, copyHashed, hashFile, readShots, walk } from '../../sim/io/index.ts';

export const keepNewest = (root, phase, run, cacheDir, protect) => keep(root, { phase, run, cacheDir, protect });
