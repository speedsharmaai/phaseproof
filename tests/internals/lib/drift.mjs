import {
  fingerprintOf as fingerprint,
  reviewDrift as drift,
} from '../../../src/gate/io/index.ts';

export { driftSince, isFingerprint } from '../../../src/gate/index.ts';
export { codeFingerprint, recordReview, reviewRecordFile } from '../../../src/gate/io/index.ts';
export const fingerprintOf = (root, phase, kind, base) => fingerprint(root, phase, { kind, base });
export const reviewDrift = (root, phase, approval, reviewText) =>
  drift(root, phase, { approval, reviewText });
