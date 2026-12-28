import { runInNewContext } from 'node:vm';
import { attempt, type Result } from '../results';
import { field } from '../stored';

const OVER = 'ERR_SCRIPT_EXECUTION_TIMEOUT';

// Runs it, and gives `late` once the time is over. This ends plain work too, such as a pattern that
// would go on for hours. A timer cannot: it waits for its turn.
export const withinTime = <T>(timeoutMs: number, run: () => T, late: T): T => {
  const done: Result<T>[] = [];
  const start = (): void => void done.push(attempt(run));
  const ended = attempt((): unknown =>
    runInNewContext('start()', { start }, { timeout: timeoutMs }),
  );
  const [result] = done;
  if (result?.ok) return result.value;
  if (!ended.ok && field(ended.error, 'code') === OVER) return late;
  throw result ? result.error : new Error('it did not run');
};
