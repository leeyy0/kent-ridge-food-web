# Moonfall Telegram bot

One Night Werewolf for 3–10 people in a Telegram group. Every player receives their role, actions, immediate information and ballot in their own private bot chat. No shared phone or moderator is needed. The engine, role presets, swaps and win rules are shared with the website.

The code supports three ways to run:

- **Cloudflare Workers (recommended):** authenticated webhooks with SQLite-backed Durable Objects. No Redis is needed. Follow the [Cloudflare setup guide](../cloudflare/README.md); it includes a deploy link and browser activation page for [@yys_werewolf_bot](https://t.me/yys_werewolf_bot).
- **Vercel:** `/api/telegram` accepts authenticated webhooks and stores games in Redis through Upstash's REST API. Requires the five private environment values below.
- **Your own always-on computer/server:** `pnpm bot` uses long polling and a local SQLite database. Only the BotFather token is required. Node 22.13+ is required; Node 24 is recommended.

No bot has been created or activated merely by deploying this repository. Activation requires an actual BotFather bot and private configuration.

## Activate on the existing Vercel project

1. In Telegram, open the verified [@BotFather](https://t.me/BotFather), send `/newbot`, and choose a bot name and username. Save the token privately.
2. Connect a Redis database from Upstash to the Vercel project, or create one in your own Upstash account and get its REST URL and token.
3. In the **kent-ridge-food-web** project's **Settings → Environment Variables**, add these for Production:

   | Variable | Value |
   | --- | --- |
   | `TELEGRAM_BOT_TOKEN` | The BotFather token |
   | `TELEGRAM_BOT_USERNAME` | The bot's username, without `@` |
   | `TELEGRAM_WEBHOOK_SECRET` | A new random secret with at least 24 characters |
   | `UPSTASH_REDIS_REST_URL` | Your Redis HTTPS REST endpoint |
   | `UPSTASH_REDIS_REST_TOKEN` | Your Redis REST token |

   Keep these server-only. Do not prefix them with `VITE_`, put them in browser code, or commit real values. `telegram/vercel.env.example` contains the legacy Vercel placeholders. A suitable webhook secret can be generated with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`.

4. Redeploy after adding the environment values.
5. In a local checkout, copy `telegram/vercel.env.example` to `.env`, enter the same token, username and webhook secret privately, then run:

   ```sh
   pnpm bot:setup https://kent-ridge-food-web.vercel.app
   ```

   The setup script verifies the bot identity, checks the deployed handler and Redis connection, registers the authenticated webhook, installs the command menu, and verifies the webhook URL. It never prints tokens. It does not discard pending Telegram updates.

6. Add the bot to your group and send `/newgame`. Each player, including the host, taps **Join privately** and then **Start**. Telegram needs this private opt-in before the bot can send that player's role. Privacy mode may remain enabled; administrator access is not required for normal operation. If BotFather has disabled group joins, enable groups in its bot settings.

## Play

- `/newgame` opens a starter-deck lobby. `/newgame twists` uses more special roles.
- `/deck starter` or `/deck twists` changes an unstarted lobby's deck.
- Everyone joins using the private link, then the host sends `/begin` in the group.
- Roles and powers arrive privately. Select your targets and confirm; information appears in the same chat. Night actions can arrive in any order but swaps resolve in the correct role order.
- The Insomniac receives their final-card check after all powers finish. There is no extra pass or group announcement revealing that player's identity.
- Discuss in the group, then the host sends `/vote`. The discussion timer is not an automatic scheduler: the host decides when voting opens.
- Every player selects and confirms a private ballot. After all ballots arrive, the group sees winners, original/final roles, every vote and the three centre cards.
- `/status` reports readiness counts without exposing who has a particular role.
- `/resume` in the private bot chat restores your own current action or previously allowed information after a delivery problem. Old keyboards expire.
- The host can `/cancel`, or `/rematch` after a completed game. Any group member may host a new lobby after the previous game finishes.

## Run locally with pnpm

Create `.env` containing the real `TELEGRAM_BOT_TOKEN`, then run:

```sh
pnpm bot
```

Leave this process running for the bot to respond. Games and queued deliveries survive restarts in `.moonfall/bot.sqlite`; set `MOONFALL_DB_PATH` for another durable path. This local option needs no Redis or Vercel configuration. It refuses to start while a webhook is active and will not silently replace an existing bot deployment.

## State and delivery

Webhook requests require `X-Telegram-Bot-Api-Secret-Token`. The public GET health endpoint exposes the service name, platform (on Cloudflare) and whether configuration is present. Cloudflare activation verifies storage before registering the webhook. The legacy Vercel backend also supports an authenticated POST storage health check.

Games, Telegram update IDs and an outgoing-message queue save atomically. Cloudflare commits state and its delivery-retry alarm in one SQLite-backed Durable Object transaction. Redis uses compare-and-swap Lua; local polling uses SQLite. Updates are deduplicated, decisions are immutable after confirmation, and button payloads are bound to the game, phase, revision and intended Telegram user in their private chat. Private bot messages use `protect_content`.

Deliveries retry after temporary errors or rate limits. A permanent private-message failure sends a recovery instruction to the group. As with most message queues, a crash after Telegram accepts a message but before its delivery acknowledgement is saved can produce a duplicate message; it does not repeat the game action. Games idle for 48 hours are removed on the next update. The Redis state key expires after 72 hours without activity.

One active game per Telegram group is supported. The first release includes the 11 website roles through the starter and special-role presets; it does not implement Doppelgänger, expansions, custom Telegram decks or Classic multi-night play.

## Check

```sh
pnpm test
```

Tests cover complete group/DM games, role privacy, permissions, forged/stale callbacks, duplicate updates, concurrent joins, message retry, SQLite restart recovery, webhook authentication and token-safe error handling. They use fake Telegram/Redis clients and real SQLite transactions for restart, concurrent-write and alarm rollback checks. Live Cloudflare activation is verified separately by the deployed setup page; the legacy Vercel deployment uses the setup script.

Official references: [Telegram Bot API](https://core.telegram.org/bots/api), [bot deep links](https://core.telegram.org/bots/features#deep-linking), [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/), [Deploy to Cloudflare](https://developers.cloudflare.com/workers/platform/deploy-buttons/), [Upstash REST API](https://upstash.com/docs/redis/features/restapi), [Vercel Node functions](https://vercel.com/docs/functions/runtimes/node-js).
