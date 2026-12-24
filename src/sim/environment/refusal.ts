// A run that will not go on, with the words for the owner.
export class SimRefusal extends Error {}

export const WARNING = 'with the network on, these containers can reach anything this machine can';

export const refuse = (message: string): never => {
  throw new SimRefusal(message);
};
export class ProofRefusal extends Error {}
