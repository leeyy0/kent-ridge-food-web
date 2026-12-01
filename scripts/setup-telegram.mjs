import { telegramClient } from '../telegram/client.mjs';
import { BOT_COMMANDS } from '../telegram/commands.mjs';

const deployment = process.argv[2];
if (!deployment) throw new Error('Usage: pnpm bot:setup https://your-worker.workers.dev');
const origin = new URL(deployment);
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash) throw new Error('Use your HTTPS deployment URL.');
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!/^[A-Za-z0-9_-]{24,256}$/.test(secret || '') || secret.startsWith('replace_')) throw new Error('Set TELEGRAM_WEBHOOK_SECRET to a random 24–256 character value in both your local environment and deployment settings.');
const client = telegramClient(process.env.TELEGRAM_BOT_TOKEN);
const me = await client.call('getMe');
if (process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_BOT_USERNAME !== me.username) throw new Error('Bot username does not match this token.');
const endpoint = new URL('/api/telegram', origin).href;
const health = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
let data; try { data = await health.json(); } catch { throw new Error('The deployment did not return the bot health endpoint.'); }
if (data.platform === 'cloudflare') throw new Error('Open '+origin.origin+'/setup to activate this Cloudflare bot with your webhook password.');
if (!health.ok || data.service !== 'moonfall-telegram' || !data.configured) throw new Error('Add the required private bot settings to your deployment and redeploy first.');
const storage = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify({ healthcheck: true }), signal: AbortSignal.timeout(15000) });
if (!storage.ok || (await storage.json()).storage !== 'ready') throw new Error('The webhook secret or Redis connection is not ready. Check the private Vercel environment settings.');
await client.call('setWebhook', { url: endpoint, secret_token: secret, max_connections: 1, allowed_updates: ['message', 'callback_query'] });
await client.call('setMyCommands', { commands: BOT_COMMANDS });
const info = await client.call('getWebhookInfo');
if (info.url !== endpoint) throw new Error('Webhook verification failed.');
console.log(`Bot activated: https://t.me/${me.username}`);
console.log(`Webhook verified: ${endpoint}`);
