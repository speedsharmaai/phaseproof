import { outsideReport, report as phasesReport } from '../../../reviews/io';
import { printed, type Outcome } from '../../outcome';
import { requireActive } from '../context';

export const report = (root: string): Outcome => {
  requireActive(root);
  return printed([phasesReport(root), ...outsideReport(root)].join('\n'));
};
