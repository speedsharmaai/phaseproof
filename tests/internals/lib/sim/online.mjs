// The old calls, as the tests make them.
import { onlineModel as modelFor } from '../../../../src/sim/index.ts';
import { onlineSetup as setup } from '../../../../src/sim/io/index.ts';

export { addressesFrom } from '../../../../src/sim/index.ts';
export { askYes } from '../../../../src/sim/io/index.ts';

// The old calls change the model in place.
export const onlineModel = (model, addresses, manifest) => void Object.assign(model, modelFor(model, addresses, manifest));

export async function onlineSetup(root, out, io) {
  const { addresses, rewrite } = await setup(root, out, io);
  return { addresses, rewrite: (model) => void Object.assign(model, rewrite(model)) };
}
