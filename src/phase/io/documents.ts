import { join } from 'node:path';
import { isOver, readText } from '../../kernel/io';
import { SCOPE_FILES } from '../names';

// A hook that runs out of memory lets the call through, so a document of this size is not read.
const MAX_DOCUMENT_BYTES = 10_000_000;

// The words that stand for one that is too long differ from anything that was signed, so code
// closes.
export const documentText = (file: string): string =>
  isOver(file, MAX_DOCUMENT_BYTES) ? 'too long to be read' : (readText(file) ?? '');

export const longDocument = (folder: string): string | null =>
  SCOPE_FILES.find((name) => isOver(join(folder, name), MAX_DOCUMENT_BYTES)) ?? null;
