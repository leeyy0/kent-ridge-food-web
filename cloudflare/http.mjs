const encoder = new TextEncoder();
export const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export function configured(env) {
  return Boolean(env.BOT_STATE) && /^[A-Za-z0-9_]{5,32}$/.test(env.TELEGRAM_BOT_USERNAME || '') && /^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN || '') && !env.TELEGRAM_BOT_TOKEN.includes('replace_') && /^[A-Za-z0-9_-]{24,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || '') && !env.TELEGRAM_WEBHOOK_SECRET.startsWith('replace_');
}
export async function authorised(value, expected) {
  if (typeof value !== 'string' || value.length > 256 || typeof expected !== 'string') return false;
  const [a, b] = await Promise.all([value, expected].map(v => crypto.subtle.digest('SHA-256', encoder.encode(v))));
  const left = new Uint8Array(a), right = new Uint8Array(b); let different = 0;
  for (let i = 0; i < left.length; i++) different |= left[i] ^ right[i];
  return different === 0;
}
export async function readBody(request, limit = 131072) {
  if (Number(request.headers.get('content-length')) > limit) throw new Error('too-large');
  const reader = request.body?.getReader(); if (!reader) return '';
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new Error('too-large'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
export function setupPage(env, { message = '', success = false, status = 200 } = {}) {
  const ready = configured(env), username = /^[A-Za-z0-9_]{5,32}$/.test(env.TELEGRAM_BOT_USERNAME || '') ? env.TELEGRAM_BOT_USERNAME : 'yys_werewolf_bot';
  const missing = [];
  if (!env.BOT_STATE) missing.push('Durable Object binding BOT_STATE');
  if (!/^[A-Za-z0-9_]{5,32}$/.test(env.TELEGRAM_BOT_USERNAME || '')) missing.push('TELEGRAM_BOT_USERNAME');
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN || '') || env.TELEGRAM_BOT_TOKEN?.includes('replace_')) missing.push('TELEGRAM_BOT_TOKEN');
  if (!/^[A-Za-z0-9_-]{24,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || '') || env.TELEGRAM_WEBHOOK_SECRET?.startsWith('replace_')) missing.push('TELEGRAM_WEBHOOK_SECRET (24–256 letters, numbers, underscores or hyphens)');
  const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Activate Werewolf bot</title><style>body{font:17px/1.6 system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 24px;color:#201d27;background:#faf8f5}h1{font-size:32px;line-height:1.2}label{display:block;font-weight:600;margin:24px 0 8px}input,button{font:inherit;box-sizing:border-box;width:100%;padding:12px;border-radius:7px;border:1px solid #b7afb9}button{background:#35263e;color:white;border:0;margin-top:16px;cursor:pointer}button:disabled{opacity:.45;cursor:default}code{font-size:14px;overflow-wrap:anywhere}.notice{padding:16px;border:1px solid #b7afb9;border-radius:7px;background:white}a{color:#592575}input:focus-visible,button:focus-visible{outline:3px solid #9160ab;outline-offset:3px}</style><main><h1>${success ? 'Your bot is connected' : 'Activate your Werewolf bot'}</h1><p>@${esc(username)}</p>${message ? `<p class="notice" role="status">${esc(message)}</p>` : ''}${success ? `<p>Open the bot and press Start. Add it to your group, send <code>/newgame</code>, and let each player join privately.</p><p><a href="https://t.me/${username}">Open @${esc(username)}</a></p>` : `${ready ? '<p>Enter the same webhook password you saved in Cloudflare as <code>TELEGRAM_WEBHOOK_SECRET</code>. Activation verifies your bot and game storage, then registers the Telegram webhook.</p>' : `<p>Add these in Cloudflare → your Worker → Settings → Variables and Secrets, then deploy:</p><ul>${missing.map(s => `<li><code>${esc(s)}</code></li>`).join('')}</ul><p>Use a random password of 24–256 letters, numbers, underscores or hyphens for the webhook secret. The bot token comes from BotFather.</p>`}<form action="/setup" method="post"><label for="key">Webhook password</label><input id="key" name="key" type="password" minlength="24" maxlength="256" autocomplete="off" required ${ready ? '' : 'disabled'}><button type="submit" ${ready ? '' : 'disabled'}>Activate bot</button></form><p>The BotFather token stays in Cloudflare’s private settings.</p>`}</main></html>`;
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });
}

export function createGateway() {
  return { async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (request.method === 'GET' && ['/', '/setup'].includes(path)) return setupPage(env);
    if (request.method === 'GET' && ['/health', '/api/telegram'].includes(path)) return json({ service: 'moonfall-telegram', platform: 'cloudflare', configured: configured(env) }, configured(env) ? 200 : 503);
    if (!['/api/telegram', '/setup'].includes(path)) return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, POST' } });
    if (!configured(env)) return path === '/setup' ? setupPage(env, { message: 'Finish the private Cloudflare settings first.', status: 503 }) : json({ error: 'Bot is not configured' }, 503);
    let text, payload, secret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
    // Webhook authentication comes before body parsing or object allocation.
    if (path === '/api/telegram' && !await authorised(secret, env.TELEGRAM_WEBHOOK_SECRET)) return json({ error: 'Unauthorised' }, 401);
    try {
      text = await readBody(request);
      if (path === '/setup' && request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) secret = new URLSearchParams(text).get('key') || '';
      if (path === '/setup') {
        const origin = request.headers.get('origin');
        if (origin && origin !== url.origin || !await authorised(secret, env.TELEGRAM_WEBHOOK_SECRET)) return setupPage(env, { message: 'The webhook password did not match. Use the value saved in Cloudflare.', status: 401 });
        if (url.protocol !== 'https:') return json({ error: 'Activation requires HTTPS' }, 400);
        payload = { kind: 'setup', endpoint: new URL('/api/telegram', url).href };
      } else {
        const update = JSON.parse(text);
        if (!update || !Number.isSafeInteger(update.update_id)) return json({ error: 'Invalid update' }, 400);
        payload = { kind: 'update', update };
      }
    } catch (error) { return json({ error: error.message === 'too-large' ? 'Update too large' : 'Invalid request' }, error.message === 'too-large' ? 413 : 400); }
    try {
      const object = env.BOT_STATE.getByName(`bot:${env.TELEGRAM_BOT_USERNAME}`);
      return await object.fetch(new Request('https://moonfall.internal/action', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Moonfall-Internal': env.TELEGRAM_WEBHOOK_SECRET }, body: JSON.stringify(payload) }));
    } catch { return path === '/setup' ? setupPage(env, { message: 'Activation did not finish. Check the bot token and Durable Object binding, then try again.', status: 503 }) : json({ error: 'Temporary error; Telegram can retry' }, 503); }
  } };
}
