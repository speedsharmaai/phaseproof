export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown };

export const attempt = <T>(run: () => T): Result<T> => {
  try {
    return { ok: true, value: run() };
  } catch (error) {
    return { ok: false, error };
  }
};

export const readOrDefault = <T, F>(read: () => T, fallback: F): T | F => {
  const result = attempt(read);
  return result.ok ? result.value : fallback;
};
