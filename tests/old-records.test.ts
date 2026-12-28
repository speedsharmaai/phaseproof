// Records written by released versions: a project approved then has to stay approved (ADR 0008).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signedRow } from '../src/phase';
import {
  allowState,
  changedLocked,
  configHash,
  currentPhase,
  loadApproval,
  loadConfig,
  loadProviders,
  loadRoles,
  readAllowed,
  readLedger,
  scopeChanged,
  scopeMatches,
  unsignedStart,
} from '../src/phase/io';
import { must } from './guards';
import { parsed } from './helpers';
import { isRecord, textValue } from '../src/kernel';

const RECORDS = fileURLToPath(new URL('./fixtures/records/', import.meta.url));

const projectOf = (version: string) => {
  const root = mkdtempSync(join(tmpdir(), 'pp-record-'));
  cpSync(join(RECORDS, version), root, { recursive: true });
  renameSync(join(root, '_phaseproof'), join(root, '.phaseproof'));
  return root;
};

const written = (root: string) =>
  parsed(readFileSync(join(root, '.phaseproof/approvals/phase-01.json'), 'utf8'), isRecord);

for (const version of ['0.4.0', '0.9.0', '1.0.2']) {
  test(`an approval of ${version} still matches its scope, config and locked tests`, () => {
    const root = projectOf(version);
    const record = written(root);
    assert.equal(currentPhase(root), '01');
    assert.deepEqual(loadApproval(root, '01'), record);
    assert.equal(scopeMatches(root, '01', textValue(record['scopeHash'])), true);
    assert.equal(scopeChanged(root, '01'), false);
    assert.deepEqual(changedLocked(root, '01'), []);
    // 0.4 did not sign the config yet.
    assert.equal(record['configHash'] ?? configHash(root), configHash(root));
  });

  test(`a config of ${version} is read, with the keys this version does not know`, () => {
    const config = loadConfig(projectOf(version));
    assert.deepEqual(config.checks, ['node --test']);
    assert.ok(['extra', 'later'].some((key) => key in config));
  });
}

test('roles signed by 1.0.2 are read, and still match the config', () => {
  const root = projectOf('1.0.2');
  const approval = loadApproval(root, '01');
  const { present, table } = loadRoles(root);
  assert.equal(present, true);
  assert.deepEqual(signedRow(approval, 'code-reviewer')?.effort, 'max');
  const chosen = table.map(({ role, model, effort }) => ({ role, model, effort }));
  assert.deepEqual(chosen, approval?.['roles']);
  assert.equal(unsignedStart(root, '01', approval), null);
});

test('a provider allowed by 1.0.2 is still allowed, and its record of reviews still reads', () => {
  const root = projectOf('1.0.2');
  const { providers, problems } = loadProviders(root);
  assert.deepEqual(problems, []);
  assert.ok('mine' in providers);
  assert.equal(allowState(root, must(providers['ollama']), 'ollama'), 'allowed');
  assert.equal(readLedger(root).ok, true);
  assert.equal(readLedger(root).entries.length, 1);
});

for (const version of ['0.4.0', '0.9.0']) {
  test(`a project of ${version}, from before roles and providers, has neither`, () => {
    const root = projectOf(version);
    assert.equal(loadRoles(root).present, false);
    assert.deepEqual(loadProviders(root).problems, []);
    assert.deepEqual(readAllowed(root), { providers: {} });
    assert.equal(signedRow(loadApproval(root, '01'), 'builder'), null);
  });
}
