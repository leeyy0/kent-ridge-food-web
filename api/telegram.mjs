import { timingSafeEqual } from 'node:crypto';
import { RedisStore } from '../telegram/storage.mjs';
import { telegramClient } from '../telegram/client.mjs';
import { handleUpdate } from '../telegram/service.mjs';

export function createHandler({ env = process.env, store, client } = {}) {
  return async (req, res) => {
    const configured = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME', 'TELEGRAM_WEBHOOK_SECRET', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'].every(key => Boolean(env[key])) && /^[A-Za-z0-9_-]{24,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || '') && !env.TELEGRAM_WEBHOOK_SECRET.startsWith('replace_');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') return res.status(configured ? 200 : 503).json({ service: 'moonfall-telegram', configured });
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Method not allowed' }); }
    if (!configured) return res.status(503).json({ error: 'Bot is not configured' });
    const received = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] || ''));
    const expected = Buffer.from(env.TELEGRAM_WEBHOOK_SECRET);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return res.status(401).json({ error: 'Unauthorised' });
    let update;
    try {
      const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (!body || Buffer.byteLength(body) > 131072) return res.status(413).json({ error: 'Update too large' });
      update = typeof req.body === 'object' ? req.body : JSON.parse(body);
      if (!update || !Number.isSafeInteger(update.update_id) && update.healthcheck !== true) throw new Error();
    } catch { return res.status(400).json({ error: 'Invalid update' }); }
    try {
      const durableStore = store || new RedisStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN);
      if (update.healthcheck === true) { await durableStore.read(); return res.status(200).json({ ok: true, storage: 'ready' }); }
      const telegram = client || telegramClient(env.TELEGRAM_BOT_TOKEN);
      const complete = await handleUpdate(durableStore, telegram, update, { username: env.TELEGRAM_BOT_USERNAME });
      if (!complete) { res.setHeader('Retry-After', '2'); return res.status(503).json({ error: 'Delivery pending; retry update' }); }
      return res.status(200).json({ ok: true });
    } catch { res.setHeader('Retry-After', '2'); return res.status(503).json({ error: 'Temporary bot error; retry update' }); }
  };
}
export default createHandler();
