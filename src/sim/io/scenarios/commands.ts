// The steps that are one command or one call: run, send, called and fault.
import { attempt, parseJson } from '../../../kernel';
import { fill, subset, type Captures } from '../../scenarios/fill';
import { FaultError } from '../../scenarios/fault-types';
import { itemsOf } from '../../environment/seal-fields';
import { propertyOf } from '../../scenarios/property';
import { lastLine, MAX_BODY, StepFail } from '../../scenarios/step-fail';
import { exec, type Executed, type Playing, type Step } from './context';

type Expected = { readonly want: unknown; readonly captures: Captures };

const checkRun = (context: Playing, ran: Executed, { want, captures }: Expected): void => {
  const exit = propertyOf(want, 'exit') ?? 0;
  if (ran.exit !== exit) {
    const said = ran.error ? `: ${lastLine(context.hide, ran.error)}` : '';
    throw new StepFail('exit', `expected exit code ${String(exit)}, got ${ran.exit}${said}`);
  }
  const output = propertyOf(want, 'output');
  if (!output) return;
  if (ran.output.includes(String(fill(propertyOf(output, 'contains'), captures)))) return;
  throw new StepFail('output', 'the output does not hold the expected text');
};

// Spread as it is, as 1.0.4 did with a step whose kind skipped the check of its arguments.
const argumentsOf = (value: unknown): readonly unknown[] => {
  if (value === null || value === undefined) {
    throw new TypeError('the step has no list of arguments');
  }
  return itemsOf(value);
};

export const run = async (context: Playing, step: Step, captures: Captures): Promise<unknown> => {
  const argv = argumentsOf(fill(step['argv'], captures));
  const command = { service: step['service'], argv };
  const ran = await exec(context, command, { seconds: step['timeout'] });
  checkRun(context, ran, { want: step['expect'], captures });
  return { exit: ran.exit, output: ran.output.slice(0, MAX_BODY) };
};

const PRODUCE = 'printf "%s\\n" "$1" | rpk topic produce --allow-auto-topic-creation "$2"';

export const send = async (context: Playing, step: Step, captures: Captures): Promise<unknown> => {
  const message = fill(step['message'], captures);
  const text = typeof message === 'string' ? message : JSON.stringify(message);
  const argv = ['sh', '-c', PRODUCE, 'sh', text, step['topic']];
  const command = { service: step['service'], argv };
  const ran = await exec(context, command, { seconds: step['timeout'] });
  if (ran.exit !== 0) {
    const said = lastLine(context.hide, ran.error);
    throw new StepFail('exit', `could not put the message on ${String(step['topic'])}: ${said}`);
  }
  return { topic: step['topic'], sent: true };
};

const requestsIn = (output: string, api: unknown): readonly unknown[] => {
  const read = attempt(() => {
    const journal = parseJson(output);
    if (journal === null) throw new TypeError('the journal is not an object');
    return propertyOf(journal, 'requests') ?? [];
  });
  if (!read.ok) {
    throw new StepFail('journal', `the ${String(api)} mock did not return its request journal`);
  }
  if (!Array.isArray(read.value)) throw new TypeError('the journal lists no requests');
  return read.value;
};

type Wanted = { readonly step: Step; readonly path: unknown };

const isHit = (entry: unknown, { step, path }: Wanted): boolean => {
  if (entry === null || entry === undefined) {
    throw new TypeError('the journal holds an empty request');
  }
  const request = propertyOf(entry, 'request');
  const response = propertyOf(entry, 'response');
  const status = step['status'];
  const answered =
    status === undefined ||
    (propertyOf(response, 'status') === status && !propertyOf(response, 'fault'));
  return (
    propertyOf(request, 'method') === step['method'] &&
    String(propertyOf(request, 'url') ?? '').split('?')[0] === path &&
    answered
  );
};

const hasBody = (entry: unknown, want: unknown, captures: Captures): boolean =>
  attempt(() => {
    const body = propertyOf(propertyOf(entry, 'request'), 'body') ?? 'null';
    subset(parseJson(String(body)), want, { captures, what: 'body field' });
  }).ok;

export const called = async (
  context: Playing,
  step: Step,
  captures: Captures,
): Promise<unknown> => {
  const mock = context.manifest.mocks?.[String(step['api'])];
  if (!mock) throw new TypeError(`sim.json lists no mock for ${String(step['api'])}`);
  const argv = ['curl', '-s', `http://localhost:${mock.port}/__admin/requests`];
  const ran = await exec(context, { service: mock.service, argv }, { max: 4 * MAX_BODY });
  const list = requestsIn(ran.output, step['api']);
  const path = fill(step['path'], captures);
  const hits = list
    .filter((entry) => isHit(entry, { step, path }))
    .filter((entry) => hasBody(entry, step['body'], captures));
  if (hits.length !== step['count']) {
    const answered = step['status'] === undefined ? '' : ` answered ${String(step['status'])}`;
    throw new StepFail(
      'count',
      `expected ${String(step['count'])} ${String(step['method'])} ${String(path)}${answered} ` +
        `to ${String(step['api'])}, saw ${hits.length}`,
    );
  }
  return { api: step['api'], count: hits.length };
};

export const fault = async (context: Playing, step: Step, captures: Captures): Promise<unknown> => {
  const filled = fill(step, captures);
  try {
    return context.faults.apply(Object.assign({}, filled));
  } catch (error) {
    if (error instanceof FaultError) throw new StepFail(error.why, error.message);
    throw error;
  }
};
