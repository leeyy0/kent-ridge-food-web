# Cloudflare Telegram bot

Run [@yys_werewolf_bot](https://t.me/yys_werewolf_bot) on Cloudflare Workers with a SQLite-backed Durable Object. Cloudflare stores games and queued messages, so no Redis account or always-on computer is needed. The game website can remain on Vercel.

## Deploy and activate

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/leeyy0/kent-ridge-food-web/tree/cloudflare-telegram)

1. Open the deploy link, sign into Cloudflare, and connect GitHub if prompted. Choose a name for the new repository and Worker. Cloudflare copies this code into your account and provisions the Durable Object binding from `wrangler.jsonc`.
2. Enter these **secrets** privately when prompted. If the deploy screen does not prompt for them, add them under **your Worker → Settings → Variables and Secrets**, then deploy again.

   | Secret | Value |
   | --- | --- |
   | `TELEGRAM_BOT_TOKEN` | The existing token for `@yys_werewolf_bot`, obtained privately from [BotFather](https://t.me/BotFather) |
   | `TELEGRAM_WEBHOOK_SECRET` | A random password of 24–256 letters, numbers, underscores or hyphens; keep it for activation |

   The public `TELEGRAM_BOT_USERNAME` is already set to `yys_werewolf_bot`. Keep token/password values out of GitHub, screenshots and chat. Never use the example placeholders as real values.

3. Leave the build command empty and use **`pnpm deploy`** as the deploy command. If Cloudflare pre-fills the website's `pnpm build`, clear that build command: the bot needs no frontend build. This code is in the repository root.
4. After deployment succeeds, open the provided `https://…workers.dev/setup` URL. Enter the **same webhook password** saved as `TELEGRAM_WEBHOOK_SECRET`, then select **Activate bot**. The page checks the token belongs to the configured bot, verifies storage, sets the Telegram command menu and verifies the exact webhook URL. Activation replaces this bot's previous webhook; pending Telegram updates are retained.
5. Open [@yys_werewolf_bot](https://t.me/yys_werewolf_bot), press **Start**, add it to your Telegram group, and send `/newgame`. Every player taps **Join privately**, then **Start**. The host sends `/begin` once everyone has joined.

No domain purchase is required; the generated `workers.dev` address is sufficient. Choose the Workers Free plan for a small friend-group bot. SQLite-backed Durable Objects are available on Free, subject to daily request, duration and storage allowances; exceeding free allowances can interrupt service until quotas reset. Check [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) for current limits.

## Existing Git integration instead

You can also create a Worker from the existing `leeyy0/kent-ridge-food-web` GitHub repository. Select branch **`cloudflare-telegram`**, root directory **`/`**, an empty build command, and deploy command **`pnpm deploy`**. Add the two secrets above and activate through `/setup`. The Vercel website uses its existing branch and deployment settings.

## Deploy from a local checkout

With pnpm installed:

```sh
pnpm bot:cloudflare:login
pnpm deploy
pnpm dlx wrangler secret put TELEGRAM_BOT_TOKEN
pnpm dlx wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

Enter each value only at the private Wrangler prompt, then use the Worker's `/setup` page. The initial deployment can serve the setup page before secrets are configured. For local development, copy `.env.example` to `.dev.vars`, replace its placeholders privately and run `pnpm bot:cloudflare:dev`. Activation requires a deployed HTTPS Worker, not a local HTTP preview.

## Storage and recovery

`BOT_STATE` uses `new_sqlite_classes`, making it a SQLite-backed Durable Object rather than the paid-only legacy KV-backed type. The asynchronous transactional KV API is stored inside that object's SQLite database; it is not Workers KV.

A single bot object serializes compare-and-swap writes across groups. Before acknowledging Telegram, each update saves the game, processed update ID, outgoing message queue and next retry alarm together. Outgoing messages carry delivery leases; alarms recover abandoned work and retry temporary Telegram errors and rate limits. A crash after Telegram accepts a message but before its acknowledgement is saved can still duplicate that message; the game action remains deduplicated. Finished/idle games are cleaned up by incoming updates under the same 48-hour policy as the other backends. Only one active game per group is supported.

The public `/health` and `/api/telegram` GET endpoints report configuration presence without exposing secrets or game state. Webhook POST requests authenticate before body parsing or Durable Object lookup. The activation page requires the webhook password and never asks for the bot token.

The test suite includes the Worker routing and bot core with fake Telegram responses and actual SQLite transactions. Deployment to Cloudflare and Telegram activation still need to complete in your account.
