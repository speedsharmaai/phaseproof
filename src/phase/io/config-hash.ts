import { sha256 } from '../../kernel';
import { signedRoles } from '../roles/signed';
import { loadApproval, loadConfig } from './records';
import { loadRoles } from './roles/load';

// Without a roles section the hash is the one of versions that had none.
export const configHash = (root: string): string => {
  const { checks, docPaths } = loadConfig(root);
  const roles = loadRoles(root);
  const signed = roles.present
    ? { checks, docPaths, roles: signedRoles(roles.table) }
    : { checks, docPaths };
  return sha256(JSON.stringify(signed));
};

export const configWhat = (root: string): string =>
  loadRoles(root).present ? 'checks, doc paths or roles' : 'checks or doc paths';

export const configChanged = (root: string, phase: string): boolean => {
  const signed = loadApproval(root, phase)?.configHash;
  return Boolean(signed) && signed !== configHash(root);
};
