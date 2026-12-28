// The scanner and the manifest readers, in the shape a list of cases reads best.
import assert from 'node:assert/strict';
import { Unreadable, type Node, type Spec, type StackMap } from '../src/stack';
import type { Read } from '../src/stack/readers/read';
import { surveyStack } from '../src/stack/io';
import { isNumber, isText, listOfKind, optional, shape } from './guards';

type Found = ReturnType<typeof surveyStack>;

export const scanStats = (root: string): Found & { readonly peakHeld: number } => {
  const survey = surveyStack(root);
  // One source file at a time is held.
  return { ...survey, peakHeld: survey.filesRead ? 1 : 0 };
};

export const scanStack = (root: string): Found['stack'] => surveyStack(root).stack;

// What was found comes back; problems go into the list given, or the first of them is thrown
// when there is none.
export const reading =
  <T>(read: (text: string) => Read<T>) =>
  (text: string, problems?: string[]): T => {
    const { value, problems: found } = read(text);
    const [first] = found;
    if (!problems && first !== undefined) throw new Unreadable(first);
    problems?.push(...found);
    return value;
  };

type MapNode = Extract<Node, { readonly entries: unknown }>;

// The entries of a node that has to be a map.
export const entriesIn = (node: Node | null | undefined): MapNode['entries'] => {
  assert.ok(node && 'entries' in node, 'not a map');
  return node.entries;
};

type SpecOf<K extends Spec['type']> = Extract<Spec, { readonly type: K }>;

export const openApi = (spec: Spec | undefined): SpecOf<'openapi'> => {
  assert.ok(spec?.type === 'openapi', `not an OpenAPI description: ${spec?.type}`);
  return spec;
};

export const asyncApi = (spec: Spec | undefined): SpecOf<'asyncapi'> => {
  assert.ok(spec?.type === 'asyncapi', `not an AsyncAPI description: ${spec?.type}`);
  return spec;
};

// Why a file was not read. A count of further problems has no reason.
export const reasonIn = (unread: StackMap['unread'][number]): string | undefined =>
  'reason' in unread ? unread.reason : undefined;

const place = { file: isText, line: isNumber };
const texts = listOfKind(isText);

const isEntry = shape({
  kind: isText,
  name: isText,
  strength: isText,
  evidence: listOfKind(shape({ ...place, type: isText, note: optional(isText) })),
  operations: optional(listOfKind(shape({ ...place, op: isText }))),
});

// .phaseproof/stack.json, as far as the tests read it.
export const isStackFile = shape({
  entries: listOfKind(isEntry),
  candidates: listOfKind(shape({ ...place, name: isText, use: optional(shape(place)) })),
  unused: listOfKind(shape({ ...place, package: isText })),
  unread: listOfKind(shape({ file: isText })),
});

// A fixture's expected.json.
export const isExpected = shape({
  envFile: isText,
  entries: listOfKind(shape({ kind: isText, name: isText, evidence: texts })),
  candidates: listOfKind(shape({ name: isText, evidence: texts })),
  unused: texts,
  secrets: texts,
});
