import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyState, reduceUpdate } from '../telegram/game.mjs';
import { MemoryStore, RedisStore, sqliteStore, flushOutbox } from '../telegram/storage.mjs';
import { handleUpdate } from '../telegram/service.mjs';
import { telegramClient } from '../telegram/client.mjs';
import { createHandler } from '../api/telegram.mjs';

function harness() {
  const state = emptyState(); let updateId = 0, nonce = 0;
  const options = { username: 'MoonfallTestBot', now: 100000, token: () => (++nonce).toString(16).padStart(8, '0'), random: () => .999999 };
  const apply = update => reduceUpdate(state, { update_id: ++updateId, ...update }, options);
  const message = (id, text, privateChat = false, name = `Player ${id}`) => apply({ message: { text, from: { id, first_name: name }, chat: { id: privateChat ? id : -100, type: privateChat ? 'private' : 'supergroup' } } });
  const callback = (id, data, chatId = id) => apply({ callback_query: { id: `cb${updateId}`, from: { id }, data, message: { message_id: 1, chat: { id: chatId, type: 'private' } } } });
  const room = () => Object.values(state.rooms).at(-1);
  const activeButtons = id => state.outbox.filter(e => e.params.chat_id === id && e.params.reply_markup?.inline_keyboard?.length).at(-1).params.reply_markup.inline_keyboard.flat();
  const choose = (id, text) => { const b = activeButtons(id).find(b => b.text.replace(/^✓ /, '') === text); assert.ok(b, `Button ${text} for ${id}`); callback(id, b.callback_data); };
  const lobby = n => { message(1, '/newgame'); for (let id = 1; id <= n; id++) message(id, `/start join_${room().code}`, true); };
  return { state, options, apply, message, callback, room, activeButtons, choose, lobby };
}

test('group lobby requires private opt-in; only the host can start or cancel', () => {
  const h = harness(); h.lobby(3);
  assert.equal(h.room().players.length, 3);
  h.message(2, '/begin'); assert.equal(h.room().phase, 'lobby');
  h.message(2, '/cancel'); assert.equal(h.room().phase, 'lobby');
  h.message(1, '/begin'); assert.equal(h.room().game.phase, 'night');
  const group = h.state.outbox.filter(e => e.params.chat_id === -100).map(e => e.params.text).join('\n');
  assert.doesNotMatch(group, /Your starting role|Your final card|before swaps/);
  for (const id of [1, 2, 3]) assert.ok(h.state.outbox.some(e => e.params.chat_id === id && e.params.protect_content));
});
test('complete Telegram game: immediate Seer result, group discussion, private ballots, public reveal', () => {
  const h = harness(); h.lobby(3); h.message(1, '/begin');
  assert.equal(h.room().game.players[2].originalRole, 'seer');
  h.choose(3, 'Player 1'); h.choose(3, 'See result');
  assert.equal(h.room().game.phase, 'day');
  const result = h.state.outbox.filter(e => e.method === 'editMessageText' && e.params.chat_id === 3).at(-1);
  assert.match(result.params.text, /Werewolf.*before swaps/);
  h.message(2, '/vote'); assert.equal(h.room().game.phase, 'day');
  h.message(1, '/vote'); assert.equal(h.room().game.phase, 'vote');
  for (const [id, name] of [[1, 'Player 2'], [2, 'Player 3'], [3, 'Player 1']]) { h.choose(id, name); h.choose(id, 'Confirm vote'); }
  assert.equal(h.room().phase, 'over'); assert.deepEqual(h.room().game.outcome.deaths, []);
  assert.match(h.state.outbox.filter(e => e.params.chat_id === -100).at(-1).params.text, /Pack wins/);
  h.message(1, '/rematch'); assert.equal(h.room().game.phase, 'night');
});
test('forged, stale, cross-chat and replayed buttons cannot use another player’s power', () => {
  const h = harness(); h.lobby(3); h.message(1, '/begin');
  const data = h.activeButtons(3).find(b => b.text === 'Player 1').callback_data;
  h.callback(1, data); assert.deepEqual(h.room().views[2].selected, []);
  h.callback(3, data, 999); assert.deepEqual(h.room().views[2].selected, []);
  h.callback(3, data); assert.deepEqual(h.room().views[2].selected, [0]);
  h.callback(3, data); assert.deepEqual(h.room().views[2].selected, [0]);
  h.choose(3, 'See result');
  const actions = JSON.stringify(h.room().game.choices);
  h.callback(3, data); assert.equal(JSON.stringify(h.room().game.choices), actions);
});
test('only the original Insomniac receives a final-card DM after later swaps', () => {
  const h = harness(); h.lobby(6);
  let first = true; h.options.random = () => { if (first) { first = false; return 0; } return .999999; };
  h.message(1, '/begin');
  assert.equal(h.room().game.players[0].originalRole, 'insomniac');
  assert.equal(h.room().game.players[3].originalRole, 'robber');
  h.choose(4, 'Player 1'); h.choose(4, 'See result');
  h.choose(2, 'Skip action'); h.choose(5, 'Skip action'); h.choose(3, 'Skip action');
  assert.equal(h.room().game.phase, 'day');
  const finals = h.state.outbox.filter(e => e.params.text?.startsWith('Your final card:'));
  assert.equal(finals.length, 1); assert.equal(finals[0].params.chat_id, 1); assert.match(finals[0].params.text, /Robber/);
});
test('new lobby after a finished or cancelled game uses the newest room', () => {
  const h = harness(); h.lobby(3); h.message(1, '/cancel'); h.message(1, '/newgame');
  const code = h.room().code;
  for (let id = 1; id <= 3; id++) h.message(id, `/start join_${code}`, true);
  h.message(1, '/begin'); assert.equal(h.room().phase, 'playing');
});
test('duplicate names are disambiguated and HTML names cannot alter Telegram markup', () => {
  const h = harness(); h.message(1, '/newgame');
  h.message(1, `/start join_${h.room().code}`, true, '<b>Alex</b>');
  h.message(2, `/start join_${h.room().code}`, true, '<b>Alex</b>');
  assert.equal(h.room().players[1].name, '<b>Alex</b> (2)');
  const publicText = h.state.outbox.filter(e => e.params.chat_id === -100).at(-1).params.text;
  assert.match(publicText, /&lt;b&gt;Alex&lt;\/b&gt;/); assert.doesNotMatch(publicText, /<b>Alex<\/b>/);
});
test('duplicate updates are idempotent and concurrent store updates do not lose lobby members', async () => {
  const store = new MemoryStore(), client = { call: async () => true };
  const update = { update_id: 1, message: { text: '/newgame', from: { id: 1, first_name: 'Host' }, chat: { id: -100, type: 'group' } } };
  await Promise.all([handleUpdate(store, client, update, { username: 'MoonfallTestBot' }), handleUpdate(store, client, update, { username: 'MoonfallTestBot' })]);
  let state = JSON.parse(await store.read()); assert.equal(Object.keys(state.rooms).length, 1); assert.equal(state.processed.length, 1);
  const code = Object.keys(state.rooms)[0];
  await Promise.all([2, 3, 4].map(id => handleUpdate(store, client, { update_id: id, message: { text: `/start join_${code}`, from: { id, first_name: `P${id}` }, chat: { id, type: 'private' } } }, { username: 'MoonfallTestBot' })));
  state = JSON.parse(await store.read()); assert.equal(state.rooms[code].players.length, 3);
});
test('persistent outbox retries transient delivery without replaying the game mutation', async () => {
  const store = new MemoryStore(); let fail = true, now = 1000, deliveries = 0;
  const client = { async call() { if (fail) throw new Error('temporary'); deliveries++; return true; } };
  const update = { update_id: 1, message: { text: '/help', from: { id: 1 }, chat: { id: 1, type: 'private' } } };
  assert.equal(await handleUpdate(store, client, update, { username: 'MoonfallTestBot', delivery: { now: () => now } }), false);
  assert.equal(JSON.parse(await store.read()).outbox.length, 1);
  fail = false; now += 3000; assert.equal(await flushOutbox(store, client, { now: () => now }), true);
  await handleUpdate(store, client, update, { username: 'MoonfallTestBot' });
  assert.equal(deliveries, 1); assert.equal(JSON.parse(await store.read()).processed.length, 1);
});
test('SQLite saves survive a process restart and reject stale writes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moonfall-test-')), path = join(dir, 'bot.sqlite');
  let store = await sqliteStore(path);
  try {
    assert.equal(await store.compareSwap(null, JSON.stringify(emptyState())), true);
    assert.equal(await store.compareSwap(null, '{}'), false); store.close();
    store = await sqliteStore(path); assert.equal(JSON.parse(await store.read()).version, 1);
  } finally { store.close(); await rm(dir, { recursive: true, force: true }); }
});
test('Redis uses an atomic comparison and expiry, without placing tokens in URLs', async () => {
  const calls = [], store = new RedisStore('https://example.upstash.io', 'private-token', async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ result: 1 }) }; });
  assert.equal(await store.compareSwap(null, '{"version":1}'), true);
  assert.equal(calls[0].url.includes('private-token'), false);
  const command = JSON.parse(calls[0].options.body); assert.equal(command[0], 'EVAL'); assert.match(command[1], /259200/);
});
test('webhook refuses unauthenticated requests and health never exposes configuration values', async () => {
  const env = { TELEGRAM_BOT_TOKEN: '123:private', TELEGRAM_BOT_USERNAME: 'MoonfallTestBot', TELEGRAM_WEBHOOK_SECRET: 'test_secret_of_at_least_24_characters', UPSTASH_REDIS_REST_URL: 'https://example.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'redis-secret' };
  const handler = createHandler({ env, store: new MemoryStore(), client: { call: async () => true } });
  const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(body) { this.body = body; return this; } });
  const rejected = response(); await handler({ method: 'POST', headers: {}, body: { update_id: 1 } }, rejected); assert.equal(rejected.code, 401);
  const health = response(); await handler({ method: 'GET', headers: {} }, health); assert.deepEqual(health.body, { service: 'moonfall-telegram', configured: true });
  assert.doesNotMatch(JSON.stringify(health.body), /secret|private/);
  const accepted = response(); await handler({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': env.TELEGRAM_WEBHOOK_SECRET }, body: { update_id: 1 } }, accepted); assert.equal(accepted.code, 200);
  const check = response(); await handler({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': env.TELEGRAM_WEBHOOK_SECRET }, body: { healthcheck: true } }, check); assert.deepEqual(check.body, { ok: true, storage: 'ready' });
});
test('Telegram transport sanitises token-bearing network errors', async () => {
  const client = telegramClient('123:private_token', async () => { throw new Error('https://api.telegram.org/bot123:private_token/sendMessage failed'); });
  await assert.rejects(client.call('sendMessage', {}), error => !String(error.stack).includes('private_token'));
});
