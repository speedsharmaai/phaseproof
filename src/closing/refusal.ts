// What a command refuses with: the words are for the user, and nothing else is wrong.
export class Refusal extends Error {}

export const refuse: (message: string) => never = (message) => {
  throw new Refusal(message);
};
