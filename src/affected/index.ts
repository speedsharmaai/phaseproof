export { codeLines } from './comments';
export {
  dependentsOf,
  hasScopeLines,
  idOf,
  outsideTouches,
  type Dependents,
  type Listed,
  type Outsider,
} from './dependents';
export {
  generatedIn,
  hunksByPath,
  linesByPath,
  summaryOf,
  type Hunk,
  type Lines,
  type Summary,
} from './diff';
export { judgeFile, type Content, type Judged, type LeftOut, type Rules } from './left-out';
export { allNames, nameChange, type Change, type Edit, type Kind } from './names';
export { commonNames, rank, type Entry, type Scan } from './rank';
export { firstLines, isName, wordsIn } from './words';
export { gitSaid, notCompared, UnreadableFile, whatFailed } from './why';
export type { NoGit, Uncompared } from './why';
