import { resolve } from 'node:path';
import { telegramClient } from './client.mjs';
import { sqliteStore, flushOutbox } from './storage.mjs';
import { handleUpdate } from './service.mjs';

const client = telegramClient(process.env.TELEGRAM_BOT_TOKEN);
const me = await client.call('getMe');
const webhook = await client.call('getWebhookInfo');
if (webhook.url) throw new Error('A webhook is active. Remove it explicitly before running local polling.');
const store = await sqliteStore(resolve(process.env.MOONFALL_DB_PATH || '.moonfall/bot.sqlite'));
let running = true;
process.once('SIGINT', () => { running = false; });
process.once('SIGTERM', () => { running = false; });
console.log(`@${me.username} is listening. State saves to SQLite.`);
while (running) {
  try {
    await flushOutbox(store, client);
    const raw = await store.read(), offset = raw ? JSON.parse(raw).offset : 0;
    const updates = await client.call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] });
    for (const update of updates) await handleUpdate(store, client, update, { username: me.username });
  } catch (error) {
    console.error(error.message);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}
store.close();
