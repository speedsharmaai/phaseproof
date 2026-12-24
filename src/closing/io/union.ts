import { ensureLine } from '../../kernel/io';
import { ppPath } from '../../phase';
import { outsideInUse } from '../../reviews/io';

const UNION = 'runs/reviews.jsonl merge=union';
const ROLES_AS_WRITTEN = 'runs/roles-applied.jsonl -text';
const OUTSIDE_AS_WRITTEN = ['runs/outside-reviews.jsonl -text', 'reviews/phase-*-*.*.md -text'];

export const addUnionMerge = (root: string): void => {
  const attributes = ppPath(root, '.gitattributes');
  ensureLine(attributes, UNION);
  ensureLine(attributes, ROLES_AS_WRITTEN);
  if (outsideInUse(root)) {
    for (const line of OUTSIDE_AS_WRITTEN) ensureLine(attributes, line);
  }
  ensureLine(ppPath(root, '.gitignore'), 'cache/');
  ensureLine(ppPath(root, '.gitignore'), 'proof/');
};
