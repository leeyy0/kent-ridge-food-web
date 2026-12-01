# Kent Ridge Food Web Challenge

An interactive drag-and-drop quiz that teaches participants about the food web at Kent Ridge Park. Players match seven local plants and animals to their correct positions by following feeding and predator relationships.

## Live app

[kent-ridge-food-web.vercel.app](https://kent-ridge-food-web.vercel.app)

## Werewolf game

[Play Moonfall](https://kent-ridge-food-web.vercel.app/werewolf/): a 5–24 player, one-phone Werewolf game with private roles, simultaneous night actions, a discussion timer, secret ballots and saved games. Everyone plays; no moderator is required. See [the game guide](public/werewolf/README.md).

[Play Ultimate One Night](https://kent-ridge-food-web.vercel.app/werewolf/one-night/): the 3–10 player variant with three centre cards, 11 supported roles, secret swaps, immediate action results and one final vote. Starting roles and night actions now share one pass. The Insomniac deck adds a final private check. See [the One Night guide](public/werewolf/one-night/README.md).

Run all checks with `pnpm test` (or `node --test tests/*.test.mjs` without installing frontend dependencies).

## Telegram bot

The [Telegram bot](telegram/README.md) runs One Night in a group with private roles, actions and ballots on each player's own phone. It shares the website's rules engine. Deploy it to Cloudflare Workers with SQLite-backed Durable Objects; no Redis is needed. The website can stay on Vercel. Local polling and the original Vercel/Redis backend are also supported.

[Deploy the bot to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/leeyy0/kent-ridge-food-web/tree/cloudflare-telegram). Enter the two private secrets when prompted, then open the deployed Worker's `/setup` page to activate [@yys_werewolf_bot](https://t.me/yys_werewolf_bot). See [the Cloudflare setup guide](cloudflare/README.md) for details. Deploying the code alone does not activate the bot.

## Local development

```bash
pnpm install
pnpm dev
```

Create a production build with:

```bash
pnpm build
```

## Deployment

The project is configured for Vercel through `vercel.json`. Import the repository in Vercel or deploy from the command line with:

```bash
pnpm dlx vercel deploy --prod
```

