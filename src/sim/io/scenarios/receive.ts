// The receive step: a message on a topic that was not there when the scenario began.
import { attempt } from '../../../kernel';
import { subset, type Captures } from '../../scenarios/fill';
import { endsIn, jsonLines, rows, type Ends } from '../../scenarios/messages';
import { lastLine, StepFail } from '../../scenarios/step-fail';
import { exec, type Playing, type Step } from './context';

const UNKNOWN = 'UNKNOWN_TOPIC_OR_PARTITION';
const POLL_MS = 1000;

export const keyOf = (step: Step): string => `${String(step['service'])}/${String(step['topic'])}`;

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

// The offset the next message of each partition will get. A topic that does not exist yet has
// none.
export const marks = async (context: Playing, step: Step): Promise<Ends> => {
  const topic = String(step['topic']);
  const argv = ['rpk', 'topic', 'describe', step['topic'], '-p'];
  const ran = await exec(context, { service: step['service'], argv }, { seconds: 30 });
  if (ran.exit !== 0) {
    if (ran.error.includes(UNKNOWN) || ran.output.includes(UNKNOWN)) return {};
    const said = lastLine(context.hide, ran.error);
    throw new StepFail('offsets', `could not read where ${topic} ends: ${said}`);
  }
  return endsIn({ topic, output: ran.output, hide: context.hide });
};

type Reading = { readonly partition: string; readonly start: number };

const consume = async (
  context: Playing,
  step: Step,
  { partition, start }: Reading,
): Promise<readonly unknown[]> => {
  const offset = `${start}:end`;
  const format = '%p %o %v\\n';
  const argv = [
    ...['rpk', 'topic', 'consume', step['topic'], '-p', partition],
    ...['--offset', offset, '--format', format],
  ];
  const seconds = Math.max(5, Number(step['within']));
  const ran = await exec(context, { service: step['service'], argv }, { seconds });
  if (ran.exit !== 0) return [];
  return rows(ran.output)
    .filter((row) => row.p === Number(partition) && row.o >= start)
    .flatMap((row) => jsonLines(row.v ?? ''));
};

// Each partition is read from its own mark, so nothing published before the scenario began
// counts, and a partition added later reads from 0.
const newMessages = async (
  context: Playing,
  step: Step,
  now: Ends,
): Promise<readonly unknown[]> => {
  const from = context.ends?.[keyOf(step)] ?? {};
  const values: unknown[] = [];
  for (const [partition, end] of Object.entries(now)) {
    const start = from[partition] ?? 0;
    if (end <= start) continue;
    values.push(...(await consume(context, step, { partition, start })));
  }
  return values;
};

const matches = (value: unknown, step: Step, captures: Captures): boolean =>
  attempt(() => subset(value, step['match'], { captures, what: 'message field' })).ok;

// A topic that is still being made can show a partition without its numbers yet: it is looked at
// again until the limit, and then said.
const marksOrLater = async (
  context: Playing,
  step: Step,
  deadline: number,
): Promise<Ends | null> => {
  try {
    return await marks(context, step);
  } catch (error) {
    const isEarly = error instanceof StepFail && error.why === 'offsets' && Date.now() < deadline;
    if (!isEarly) throw error;
    return null;
  }
};

export const receive = async (
  context: Playing,
  step: Step,
  captures: Captures,
): Promise<unknown> => {
  const deadline = Date.now() + Number(step['within']) * 1000;
  for (;;) {
    const now = await marksOrLater(context, step, deadline);
    if (now) {
      const values = await newMessages(context, step, now);
      const found = values.filter((value) => matches(value, step, captures));
      if (found.length) return { topic: step['topic'], count: found.length, value: found[0] };
      if (Date.now() >= deadline) {
        throw new StepFail(
          'no-message',
          `no message on ${String(step['topic'])} matched within ${String(step['within'])} ` +
            `seconds (${values.length} new messages seen)`,
        );
      }
    }
    await context.machine.stopper.settle(sleep(POLL_MS));
  }
};
