import { emptyState } from './game.mjs';

export class MemoryStore {
  raw = null;
  async read() { return this.raw; }
  async compareSwap(before, after) { if (this.raw !== before) return false; this.raw = after; return true; }
}
export async function mutate(store, change) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const raw = await store.read(), state = raw === null ? emptyState() : JSON.parse(raw);
    if (state.version !== 1 || !state.rooms || !Array.isArray(state.outbox) || !Array.isArray(state.processed)) throw new Error('Invalid stored bot state.');
    const result = change(state);
    if (await store.compareSwap(raw, JSON.stringify(state))) return result;
  }
  throw new Error('Bot is busy. Retry this update.');
}
export async function flushOutbox(store, client, { now = Date.now, budgetMs = 20000 } = {}) {
  const started = now();
  while (now() - started < budgetMs) {
    const token = crypto.randomUUID();
    const claimed = await mutate(store, state => {
      const item = state.outbox[0];
      if (!item) return { empty: true };
      if ((item.retryAt || 0) > now() || item.claim?.until > now()) return { busy: true };
      item.claim = { token, until: now() + 30000 }; return { item: structuredClone(item) };
    });
    if (claimed.empty) return true;
    if (claimed.busy) return false;
    const item = claimed.item;
    try {
      await client.call(item.method, item.params);
      await mutate(store, state => { const current = state.outbox[0]; if (current?.id === item.id && current.claim?.token === token) state.outbox.shift(); });
    } catch (error) {
      const permanent = error.permanent === true;
      await mutate(store, state => {
        const current = state.outbox[0]; if (current?.id !== item.id || current.claim?.token !== token) return;
        if (permanent) {
          state.outbox.shift();
          if (item.failure) state.outbox.push({ id: ++state.sequence, method: 'sendMessage', params: { chat_id: item.failure.chatId, text: `I couldn’t deliver a private update to ${item.failure.name}. Open the bot chat and send /resume.`, }, failure: null, claim: null });
        } else { current.claim = null; current.retryAt = now() + Math.max(1000, (error.retryAfter || 2) * 1000); }
      });
      if (!permanent) return false;
    }
  }
  return false;
}
