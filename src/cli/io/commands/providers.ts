import { providerRows } from '../../../phase/io';
import { printed, type Outcome } from '../../outcome';
import { requireActive } from '../context';

export const providers = (root: string): Outcome => {
  requireActive(root);
  const rows = providerRows(root);
  const width = (key: 'name' | 'ready'): number => Math.max(...rows.map((row) => row[key].length));
  const lines = rows.map(
    ({ name, kind, state, ready, where }) =>
      `${name.padEnd(width('name'))}  ${kind.padEnd(7)}  ${state.padEnd(21)}  ${ready.padEnd(width('ready'))}  ${where}`,
  );
  return printed(lines.join('\n'));
};
