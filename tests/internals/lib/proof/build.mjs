import { buildModel as build } from '../../../../src/proof/io/model.ts';

export { expected, failureRows, happened, phaseTitle } from '../../../../src/proof/index.ts';
export const buildModel = (root, phase, record, { hide, fresh } = {}) => build(root, { phase, record, fresh }, hide);
