import { reduceUpdate } from './game.mjs';
import { mutate, flushOutbox } from './state.mjs';

export async function handleUpdate(store, client, update, options) {
  await mutate(store, state => reduceUpdate(state, update, options));
  return flushOutbox(store, client, options?.delivery);
}
