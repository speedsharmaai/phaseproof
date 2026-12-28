import { checkOut as check } from '../../../../src/proof/io/out.ts';
import * as write from '../../../../src/proof/io/write.ts';

export const checkOut = (root, wanted, files, cwd) => check(root, { wanted, cwd }, files);
export const renameRetry = (from, to, rename) => write.renameRetry(from, to, { rename });
export const writeReport = (root, phase, record, options) => write.writeReport({ root, phase, record }, options);
export const writeSingle = (root, _phase, report, options) => write.writeSingle(root, report, options);
