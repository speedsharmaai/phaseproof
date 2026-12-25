// The shapes the scenario rules ask for, and how a broken rule is noted.
import { isRecord } from '../../kernel';
import { LIMITS } from './limits';

export type Found = { readonly at: string; readonly key: string; readonly message: string };

// The key a rule is about, and the fixed sentence for it: nothing from the file is repeated back.
export type Broken = readonly [string, string];

export const when = (isBroken: boolean, key: string, message: string): readonly Broken[] =>
  isBroken ? [[key, message]] : [];

export const at = (place: string, broken: readonly Broken[]): readonly Found[] =>
  broken.map(([key, message]) => ({ at: place, key, message }));

export const isText = (value: unknown, max: number = LIMITS.text): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

export const isWhole = (value: unknown, min: number, max: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export const isShort = (value: unknown, max: number): boolean =>
  isRecord(value) && Object.keys(value).length <= max;
