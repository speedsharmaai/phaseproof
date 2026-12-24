import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { sha256 } from '../../../kernel';
import { readText } from '../../../kernel/io';
import { readChain, type Ledger, type LedgerEntry } from '../../providers/ledger';
import { readAllowed, writeAllowed } from './allowed';
import { ledgerFile } from './files';

export const readLedger = (root: string): Ledger => {
  const lines = (readText(ledgerFile(root)) ?? '').split('\n').filter(Boolean);
  return readChain(lines, readAllowed(root)['ledger'] ?? { count: 0, head: '' });
};

export const appendLedger = (root: string, entry: LedgerEntry): void => {
  const ledger = readLedger(root);
  if (!ledger.ok) throw new Error(ledger.why);
  const line = JSON.stringify({ ...entry, prev: ledger.head });
  mkdirSync(dirname(ledgerFile(root)), { recursive: true });
  appendFileSync(ledgerFile(root), `${line}\n`);
  const anchor = { count: ledger.entries.length + 1, head: sha256(line) };
  writeAllowed(root, { ...readAllowed(root), ledger: anchor });
};
