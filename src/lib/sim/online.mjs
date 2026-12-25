// The old calls, for the files here that are not converted yet.
import { onlineModel as modelFor } from '../../sim/index.ts';
import { onlineSetup as setup } from '../../sim/io/index.ts';

export { addressesFrom } from '../../sim/index.ts';
export { askYes } from '../../sim/io/index.ts';

// The old calls change the model in place.
export const onlineModel = (model, addresses, manifest) => void Object.assign(model, modelFor(model, addresses, manifest));

export async function onlineSetup(root, out, io) {
  const { addresses, rewrite } = await setup(root, out, io);
  return { addresses, rewrite: (model) => void Object.assign(model, rewrite(model)) };
}
