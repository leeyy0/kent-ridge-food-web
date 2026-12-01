import { randomBytes } from 'node:crypto';
import { emptyState } from './game.mjs';

export class MemoryStore {
  raw = null;
  async read() { return this.raw; }
  async compareSwap(before, after) { if (this.raw !== before) return false; this.raw = after; return true; }
}
export class RedisStore {
  constructor(url, token, fetcher = fetch) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Redis REST URL must use HTTPS.');
    this.url = parsed.href; this.token = token; this.fetch = fetcher; this.key = 'moonfall:telegram:state:v1';
  }
  async command(command) {
    const response = await this.fetch(this.url, { method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Redis request failed.');
    const data = await response.json(); if (data.error) throw new Error('Redis rejected a state operation.');
    return data.result;
  }
  read() { return this.command(['GET', this.key]); }
  async compareSwap(before, after) {
    const script = "local current = redis.call('GET', KEYS[1]); if (current or '') ~= ARGV[1] then return 0 end; redis.call('SET', KEYS[1], ARGV[2], 'EX', 259200); return 1";
    return Number(await this.command(['EVAL', script, 1, this.key, before ?? '', after])) === 1;
  }
}
export async function sqliteStore(path) {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdirSync } = await import('node:fs');
  const { dirname } = await import('node:path');
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
  return {
    async read() { return db.prepare('SELECT value FROM state WHERE id=1').get()?.value ?? null; },
    async compareSwap(before, after) {
      const result = before === null ? db.prepare('INSERT OR IGNORE INTO state(id,value) VALUES(1,?)').run(after) : db.prepare('UPDATE state SET value=? WHERE id=1 AND value=?').run(after, before);
      return result.changes === 1;
    },
    close() { db.close(); },
  };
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
    const token = randomBytes(12).toString('hex');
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
