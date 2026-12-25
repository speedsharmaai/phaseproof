import { ManifestError, type Manifest } from '../../environment/manifest-types';
import { refuse } from '../../environment/refusal';
import { loadManifest } from './manifest';

// A manifest with problems refuses the command with them.
export const loadOrRefuse = (root: string): Manifest => {
  try {
    return loadManifest(root);
  } catch (error) {
    if (error instanceof ManifestError) refuse(error.message);
    throw error;
  }
};
