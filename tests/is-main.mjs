// For the programs under tests/ that are both imported and started. Nothing bundled from src/ may
// ask this: inside a bundle it is true for every file.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function isMain(metaUrl) {
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}
