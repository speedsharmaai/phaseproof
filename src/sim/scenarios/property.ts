// A property of whatever a file held, or nothing when it did not hold an object.
import { isRecord } from '../../kernel';

export const propertyOf = (value: unknown, name: string): unknown =>
  isRecord(value) ? value[name] : undefined;
