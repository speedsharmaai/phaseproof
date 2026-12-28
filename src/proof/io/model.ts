// From the record of a compare to the redacted page model.
import { attempt, makeRedactor, readOrDefault } from '../../kernel';
import { ManifestError, type Manifest } from '../../sim';
import { collectSecrets, loadManifest, loadScenarios, MAX_ENV_FILES } from '../../sim/io';
import { chooseModel, type Chosen } from '../choose';
import { AS_IS, type Hide } from '../hide';
import { hideWith, redactionNotes } from '../redact';
import { ReportRefusal } from '../refusal';
import { readReport, type Request } from './read';

export const buildModel = (
  root: string,
  request: Omit<Request, 'root'>,
  hide: Hide = AS_IS,
): Chosen => chooseModel(readReport({ root, ...request }), hide);

const manifestOf = (root: string): Manifest => {
  const found = attempt(() => loadManifest(root));
  if (found.ok) return found.value;
  if (!(found.error instanceof ManifestError)) throw found.error;
  throw new ReportRefusal(
    `${found.error.message}. No page is written, because the "redact" list cannot be trusted`,
    { cause: found.error },
  );
};

export type Redacted = Chosen & { readonly skipped: number; readonly replaced: number };

// Chosen once as it is, to find the header values the runs saw; then again with every project
// value hidden.
export const redactedModel = (request: Request): Redacted => {
  const { root } = request;
  const manifest = manifestOf(root);
  const scenarios = readOrDefault(() => loadScenarios(root, manifest), []);
  const read = readReport(request);
  const plain = chooseModel(read, AS_IS).model;
  const found = collectSecrets(root, { manifest, scenarios: [scenarios, plain] });
  const redactor = makeRedactor(found.secrets, Object.keys(manifest.services ?? {}));
  const { assets, model } = chooseModel(read, hideWith(redactor));
  const notes = redactionNotes(found, { maxEnvFiles: MAX_ENV_FILES, hide: redactor.text });
  return {
    assets,
    model: { ...model, notes: [...model.notes, ...notes] },
    skipped: notes.length,
    replaced: redactor.count,
  };
};
