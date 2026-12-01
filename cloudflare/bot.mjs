import { DurableBotStore } from './storage.mjs';
import { authorised, json, configured, setupPage } from './http.mjs';
import { telegramClient } from '../telegram/client.mjs';
import { BOT_COMMANDS } from '../telegram/commands.mjs';
import { reduceUpdate } from '../telegram/game.mjs';
import { mutate, flushOutbox } from '../telegram/state.mjs';

export class BotObjectCore {
  constructor(ctx, env, { client, now = Date.now } = {}) {
    this.ctx = ctx; this.env = env; this.now = now;
    this.store = new DurableBotStore(ctx.storage, now);
    this.client = client;
  }
  api() { return this.client || telegramClient(this.env.TELEGRAM_BOT_TOKEN); }
  async fetch(request) {
    if (request.method !== 'POST' || !configured(this.env) || !await authorised(request.headers.get('X-Moonfall-Internal'), this.env.TELEGRAM_WEBHOOK_SECRET)) return json({ error: 'Unauthorised' }, 401);
    let payload;
    try { payload = await request.json(); } catch { return json({ error: 'Invalid request' }, 400); }
    if (payload.kind === 'setup') return this.activate(payload.endpoint);
    if (payload.kind !== 'update' || !Number.isSafeInteger(payload.update?.update_id)) return json({ error: 'Invalid update' }, 400);
    try {
      await mutate(this.store, state => reduceUpdate(state, payload.update, { username: this.env.TELEGRAM_BOT_USERNAME, now: this.now() }));
      // The state and retry alarm have committed before Telegram receives 200.
      // Delivery can finish in the background; a restart cannot lose the queue.
      this.ctx.waitUntil(this.deliver());
      return json({ ok: true });
    } catch { return json({ error: 'Could not save update; retry' }, 503); }
  }
  async activate(endpoint) {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'https:' || url.pathname !== '/api/telegram' || url.username || url.password || url.search || url.hash) return json({ error: 'Invalid webhook endpoint' }, 400);
      const api = this.api(), me = await api.call('getMe');
      if (typeof me.username !== 'string' || me.username.toLowerCase() !== this.env.TELEGRAM_BOT_USERNAME.toLowerCase()) return setupPage(this.env, { message: 'That BotFather token belongs to another bot. Check the token and TELEGRAM_BOT_USERNAME in Cloudflare.', status: 400 });
      if (!await this.store.ready()) throw new Error('Storage unavailable');
      await api.call('setWebhook', { url: url.href, secret_token: this.env.TELEGRAM_WEBHOOK_SECRET, max_connections: 1, allowed_updates: ['message', 'callback_query'] });
      await api.call('setMyCommands', { commands: BOT_COMMANDS });
      const info = await api.call('getWebhookInfo');
      if (info.url !== url.href) throw new Error('Webhook verification failed');
      await mutate(this.store, state => { state.deployment = { username: me.username, endpoint: url.href, activatedAt: this.now() }; });
      return setupPage(this.env, { success: true, message: 'Telegram webhook and game storage verified.' });
    } catch { return setupPage(this.env, { message: 'Activation did not finish. Check the BotFather token, saved Cloudflare settings and storage binding, then try again.', status: 503 }); }
  }
  async deliver() {
    try {
      return await flushOutbox(this.store, this.api(), { now: this.now, budgetMs: 20000 });
    } catch {
      // Cover errors outside the normal outbox retry path, such as a temporary
      // storage failure. The pending state remains available on the next alarm.
      await this.ctx.storage.setAlarm(this.now() + 60000);
      return false;
    }
  }
  async alarm() { await this.deliver(); }
}
