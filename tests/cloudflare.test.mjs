import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { DurableBotStore } from '../cloudflare/storage.mjs';
import { BotObjectCore } from '../cloudflare/bot.mjs';
import { createGateway, readBody } from '../cloudflare/http.mjs';
import { emptyState } from '../telegram/game.mjs';
import { mutate } from '../telegram/state.mjs';

// Run the Cloudflare adapter against real SQLite transactions, including
// rollback of a state write when its accompanying alarm write fails.
class TestSqliteStorage {
  constructor(db = new DatabaseSync(':memory:')) {
    this.db = db; this.queue = Promise.resolve(); this.failAlarm = false;
    db.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }
  async get(key) { const row = this.db.prepare('SELECT value FROM kv WHERE key=?').get(key); return row ? JSON.parse(row.value) : undefined; }
  async put(key, value) { this.db.prepare('INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value)); }
  async delete(key) { this.db.prepare('DELETE FROM kv WHERE key=?').run(key); }
  async setAlarm(time) { if (this.failAlarm) throw new Error('alarm write failed'); await this.put('__alarm', time); }
  async deleteAlarm() { await this.delete('__alarm'); }
  async getAlarm() { return (await this.get('__alarm')) ?? null; }
  transaction(fn) {
    const operation = this.queue.catch(() => {}).then(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      // Model the narrower transaction interface; alarms are parent-storage
      // methods but participate in this same SQLite transaction.
      const tx = { get: this.get.bind(this), put: this.put.bind(this), delete: this.delete.bind(this) };
      try { const result = await fn(tx); this.db.exec('COMMIT'); return result; }
      catch (error) { this.db.exec('ROLLBACK'); throw error; }
    });
    this.queue = operation; return operation;
  }
}
const TOKEN = '123456789:test_token_never_used_on_network';
const SECRET = 'test_webhook_password_of_at_least_24_chars';
function harness({ now = () => 100000, client } = {}) {
  const storage = new TestSqliteStorage(), background = [], calls = [];
  let webhook = '';
  const api = client || { async call(method, params = {}) {
    calls.push({ method, params });
    if (method === 'getMe') return { username: 'yys_werewolf_bot' };
    if (method === 'setWebhook') webhook = params.url;
    if (method === 'getWebhookInfo') return { url: webhook };
    return true;
  } };
  let core;
  const namespace = { lookups: 0, getByName(name) { assert.equal(name, 'bot:yys_werewolf_bot'); this.lookups++; return { fetch: request => core.fetch(request) }; } };
  const env = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: 'yys_werewolf_bot', TELEGRAM_WEBHOOK_SECRET: SECRET, BOT_STATE: namespace };
  const ctx = { storage, waitUntil(promise) { background.push(promise); } };
  core = new BotObjectCore(ctx, env, { client: api, now });
  const gateway = createGateway();
  const request = (path, init = {}) => gateway.fetch(new Request(`https://test.workers.dev${path}`, init), env);
  const update = body => request('/api/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET }, body: JSON.stringify(body) });
  const drain = async () => { while (background.length) await Promise.all(background.splice(0)); };
  return { storage, background, calls, api, env, ctx, core, namespace, request, update, drain };
}
test('SQLite-backed state and alarm commit atomically and stale writes are rejected', async () => {
  const storage = new TestSqliteStorage(), store = new DurableBotStore(storage, () => 1000);
  const before = JSON.stringify(emptyState()); assert.equal(await store.compareSwap(null, before), true);
  const state = emptyState(); state.outbox.push({ id: 1, method: 'sendMessage', params: {}, claim: null });
  storage.failAlarm = true;
  await assert.rejects(store.compareSwap(before, JSON.stringify(state)), /alarm write failed/);
  assert.equal(await store.read(), before); assert.equal(await storage.getAlarm(), null);
  storage.failAlarm = false;
  assert.equal(await store.compareSwap(before, JSON.stringify(state)), true); assert.equal(await storage.getAlarm(), 2000);
  assert.equal(await store.compareSwap(before, before), false);
  const reopened = new DurableBotStore(new TestSqliteStorage(storage.db), () => 1000);
  assert.equal(JSON.parse(await reopened.read()).outbox.length, 1);
});
test('concurrent Cloudflare state changes preserve all committed updates', async () => {
  const h = harness();
  await Promise.all(Array.from({ length: 8 }, (_, id) => mutate(h.core.store, s => { s.processed.push(id); })));
  assert.deepEqual(JSON.parse(await h.core.store.read()).processed.sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
});
test('gateway refuses unauthenticated webhooks before opening the game store', async () => {
  const h = harness();
  const response = await h.request('/api/telegram', { method: 'POST', body: '{}' });
  assert.equal(response.status, 401); assert.equal(h.namespace.lookups, 0);
  assert.equal(await h.core.store.read(), null);
  assert.equal((await h.request('/action', { method: 'POST' })).status, 404);
});
test('configuration page and health checks never expose token or password values', async () => {
  const h = harness();
  for (const path of ['/', '/health', '/api/telegram']) {
    const response = await h.request(path), text = await response.text();
    assert.equal(response.status, 200); assert.ok(!text.includes(TOKEN)); assert.ok(!text.includes(SECRET));
  }
  h.env.TELEGRAM_WEBHOOK_SECRET = 'replace_with_a_random_password';
  const response = await h.request('/'); assert.match(await response.text(), /disabled/);
  assert.equal((await h.request('/health')).status, 503);
});
test('setup rejects a wrong password or cross-origin form without calling Telegram', async () => {
  const h = harness();
  for (const [key, origin] of [['wrong', 'https://test.workers.dev'], [SECRET, 'https://other.example']]) {
    const r = await h.request('/setup', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin }, body: new URLSearchParams({ key }).toString() });
    assert.equal(r.status, 401);
  }
  assert.equal(h.calls.length, 0); assert.equal(h.namespace.lookups, 0);
});
test('activation verifies identity and storage, installs commands and confirms the exact webhook', async () => {
  const h = harness();
  const response = await h.request('/setup', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://test.workers.dev' }, body: new URLSearchParams({ key: SECRET }).toString() });
  assert.equal(response.status, 200); assert.match(await response.text(), /Your bot is connected/);
  assert.deepEqual(h.calls.map(c => c.method), ['getMe', 'setWebhook', 'setMyCommands', 'getWebhookInfo']);
  assert.equal(h.calls[1].params.url, 'https://test.workers.dev/api/telegram');
  assert.equal(h.calls[1].params.secret_token, SECRET);
  const state = JSON.parse(await h.core.store.read()); assert.equal(state.deployment.username, 'yys_werewolf_bot');
  assert.ok(!JSON.stringify(state).includes(TOKEN)); assert.ok(!JSON.stringify(state).includes(SECRET));
});
test('a token for a different bot cannot overwrite a webhook', async () => {
  const calls = [], h = harness({ client: { async call(method) { calls.push(method); return { username: 'AnotherBot' }; } } });
  const r = await h.request('/setup', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET } });
  assert.equal(r.status, 400); assert.deepEqual(calls, ['getMe']);
});
test('acknowledged updates survive a failed send and an alarm retries without a duplicate action', async () => {
  let now = 1000, fail = true, delivered = 0;
  const h = harness({ now: () => now, client: { async call() { if (fail) throw new Error('temporary'); delivered++; return true; } } });
  const update = { update_id: 1, message: { from: { id: 1 }, chat: { id: 1, type: 'private' }, text: '/help' } };
  assert.equal((await h.update(update)).status, 200); await h.drain();
  assert.equal(JSON.parse(await h.core.store.read()).outbox.length, 1); assert.equal(await h.storage.getAlarm(), 3000);
  now = 4000; fail = false;
  const restarted = new BotObjectCore(h.ctx, h.env, { client: h.api, now: () => now });
  await restarted.alarm();
  assert.equal(JSON.parse(await restarted.store.read()).outbox.length, 0); assert.equal(await h.storage.getAlarm(), null);
  await h.update(update); await h.drain(); assert.equal(delivered, 1);
});
test('an abandoned delivery claim is recovered on the next object alarm', async () => {
  let now = 1000;
  const h = harness({ now: () => now });
  await mutate(h.core.store, state => { state.outbox.push({ id: ++state.sequence, method: 'sendMessage', params: { chat_id: 1, text: 'Saved result' }, claim: { token: 'abandoned', until: 31000 } }); });
  assert.equal(await h.storage.getAlarm(), 31000);
  now = 32000;
  const restarted = new BotObjectCore(h.ctx, h.env, { client: h.api, now: () => now });
  await restarted.alarm();
  assert.equal(h.calls.length, 1); assert.equal(JSON.parse(await restarted.store.read()).outbox.length, 0);
});
test('complete Cloudflare group game keeps roles private until the final reveal', async () => {
  const h = harness(); let next = 1;
  const send = async (userId, text, isPrivate = false) => {
    const r = await h.update({ update_id: next++, message: { from: { id: userId, first_name: `Player ${userId}` }, chat: { id: isPrivate ? userId : -100, type: isPrivate ? 'private' : 'group' }, text } });
    assert.equal(r.status, 200); await h.drain();
  };
  const snapshot = async () => JSON.parse(await h.core.store.read());
  const room = async () => Object.values((await snapshot()).rooms)[0];
  const click = async (userId, label) => {
    const keyboard = h.calls.filter(c => c.params.chat_id === userId && c.params.reply_markup?.inline_keyboard?.length).at(-1).params.reply_markup.inline_keyboard.flat();
    const chosen = keyboard.find(b => b.text.replace(/^✓ /, '') === label); assert.ok(chosen, label);
    const r = await h.update({ update_id: next++, callback_query: { id: `cb${next}`, from: { id: userId }, data: chosen.callback_data, message: { message_id: 1, chat: { id: userId, type: 'private' } } } });
    assert.equal(r.status, 200); await h.drain();
  };
  await send(1, '/newgame');
  for (const id of [1, 2, 3]) await send(id, `/start join_${(await room()).code}`, true);
  await send(1, '/begin');
  for (const p of (await room()).game.players) if (!Object.hasOwn((await room()).game.choices, p.id)) await click(p.id + 1, 'Skip action');
  assert.equal((await room()).game.phase, 'day');
  const groupText = h.calls.filter(c => c.params.chat_id === -100).map(c => c.params.text).join('\n');
  assert.doesNotMatch(groupText, /Your starting role:|Your final card:|before swaps/);
  await send(1, '/vote');
  for (const [id, target] of [[1, 2], [2, 3], [3, 1]]) { await click(id, `Player ${target}`); await click(id, 'Confirm vote'); }
  assert.equal((await room()).game.phase, 'over');
  assert.deepEqual((await room()).game.outcome.deaths, []);
});
test('oversized streamed bodies stop reading and do not create a game object', async () => {
  const h = harness();
  const response = await h.request('/api/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET }, body: 'x'.repeat(131073) });
  assert.equal(response.status, 413); assert.equal(h.namespace.lookups, 0);
  await assert.rejects(readBody(new Request('https://test.example', { method: 'POST', body: 'abcdef' }), 3), /too-large/);
});
test('Worker dependency graph uses native Web APIs and a SQLite-backed namespace', async () => {
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.deepEqual(config.migrations[0].new_sqlite_classes, ['WerewolfBot']);
  assert.equal(config.vars.TELEGRAM_BOT_USERNAME, 'yys_werewolf_bot');
  const visited = new Set();
  async function walk(url) {
    if (visited.has(url.href)) return; visited.add(url.href);
    const source = await readFile(url, 'utf8');
    for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      if (specifier === 'cloudflare:workers') continue;
      assert.ok(specifier.startsWith('.'), `Unexpected Worker dependency: ${specifier}`);
      await walk(new URL(specifier, url));
    }
    assert.doesNotMatch(source, /import\(['"]node:/);
  }
  await walk(new URL('../cloudflare/worker.mjs', import.meta.url));
});
