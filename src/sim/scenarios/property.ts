// A property of whatever a file held. A list counts too: its numbered items are read by name.
export const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

export const propertyOf = (value: unknown, name: string): unknown =>
  isObject(value) ? value[name] : undefined;
