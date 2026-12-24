// One document: its rows are taken one by one by the innermost map or list they fit.
import { newAnchors, type AliasBudget } from './anchors';
import { accepts, deliver, finish, openBlock, type Reading } from './frames';
import { bad, type Node } from './node';
import { rowsOf, type Row } from './rows';
import { takeRow, type Taken } from './values';

type Progress = Taken & {
  readonly root: Node | null;
  // The first row that no open map or list could take.
  readonly leftover: Row | null;
};

// Closes what `row` does not fit, or everything when there is no row left. Answers the document's
// own node once it is closed.
const closeFor = (reading: Reading, row: Row | undefined): Node | null => {
  const closes = (): boolean => {
    const top = reading.frames.at(-1);
    return Boolean(top) && !(top && row && accepts(top, row));
  };
  while (closes()) {
    const closed = reading.frames.pop();
    if (!closed) break;
    const node = finish(closed, row);
    const around = reading.frames.at(-1);
    if (!around) return node;
    deliver(around, node, reading.anchors);
  }
  return null;
};

export const readDocument = (text: string, firstLine: number, budget: AliasBudget): Node | null => {
  const rows = rowsOf(text, firstLine);
  const [first] = rows;
  if (!first) return null;
  const reading: Reading = { frames: [openBlock(first, false)], anchors: newAnchors(budget) };
  const skipped = new Set<number>();
  const step = (progress: Progress, row: Row, index: number): Progress => {
    if (progress.leftover) return progress;
    if (progress.skipBelow !== null && row.indent > progress.skipBelow) {
      skipped.add(row.line);
      return progress;
    }
    const root = closeFor(reading, row);
    const top = reading.frames.at(-1);
    if (!top) return { skipBelow: null, root, leftover: row };
    return { ...takeRow(reading, top, { row, next: rows[index + 1] }), root, leftover: null };
  };
  const end = rows.reduce(step, { skipBelow: null, root: null, leftover: null });
  const root = end.leftover ? end.root : closeFor(reading, undefined);
  const tabbed = rows.find((row) => row.hasTab && !skipped.has(row.line));
  if (tabbed) bad(tabbed.line, 'a tab used as indentation');
  if (end.leftover) bad(end.leftover.line, 'unexpected indentation');
  return root;
};
