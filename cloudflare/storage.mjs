import { emptyState } from '../telegram/game.mjs';

const KEY = 'moonfall:telegram:v1';

// The namespace is created with new_sqlite_classes. The transactional KV API
// below is stored in that object's SQLite database, not in Workers KV.
export class DurableBotStore {
  constructor(storage, now = Date.now) { this.storage = storage; this.now = now; }
  async read() { return (await this.storage.get(KEY)) ?? null; }
  async compareSwap(before, after) {
    if (new TextEncoder().encode(after).byteLength > 1800000) throw new Error('Bot state is too large.');
    const parsed = JSON.parse(after);
    if (!Array.isArray(parsed.outbox)) throw new Error('Invalid bot state.');
    return this.storage.transaction(async tx => {
      const current = (await tx.get(KEY)) ?? null;
      if (current !== before) return false;
      await tx.put(KEY, after);
      const next = parsed.outbox[0];
      // On SQLite-backed objects, storage operations on the parent object are
      // included in this transaction. Alarm methods live on storage itself.
      if (next) await this.storage.setAlarm(Math.max(this.now() + 1000, next.retryAt || 0, next.claim?.until || 0));
      else await this.storage.deleteAlarm();
      return true;
    });
  }
  async ready() {
    // Force a write as well as a read before registering a live Telegram hook.
    const raw = await this.read();
    if (raw === null) await this.compareSwap(null, JSON.stringify(emptyState()));
    return (await this.read()) !== null;
  }
}
