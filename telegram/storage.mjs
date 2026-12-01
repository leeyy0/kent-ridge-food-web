export { MemoryStore, mutate, flushOutbox } from './state.mjs';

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
