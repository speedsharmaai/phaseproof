// The one way to change an object after it was made: for state that someone else holds while it
// changes, and for maps built under keys that come from a file. A misspelled key or a value of the
// wrong type does not compile.
export const setField = <T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K],
): void => {
  // Unlike a new object, this runs a setter such as "__proto__", as an assignment would.
  Reflect.set(target, key, value);
};
