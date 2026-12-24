// A property of whatever a file held: nothing for an empty value, otherwise what reading it gives.
export const propertyOf = (value: unknown, name: string): unknown => {
  if (value === null || value === undefined) return undefined;
  const held: unknown = Reflect.get(new Object(value), name);
  return held;
};
