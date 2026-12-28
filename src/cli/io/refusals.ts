import { Refusal } from '../../closing';

// What a command cannot do is said to the user in the words of the error.
export const toRefusal = (error: unknown): Refusal => {
  if (error instanceof Refusal) return error;
  return new Refusal(error instanceof Error ? error.message : '', { cause: error });
};

export const asRefusal = <T>(run: () => T): T => {
  try {
    return run();
  } catch (error) {
    throw toRefusal(error);
  }
};
