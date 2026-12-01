# Kent Ridge Food Web Challenge

An interactive drag-and-drop quiz that teaches participants about the food web at Kent Ridge Park. Players match seven local plants and animals to their correct positions by following feeding and predator relationships.

## Live app

[kent-ridge-food-web.vercel.app](https://kent-ridge-food-web.vercel.app)

## Werewolf game

[Play Moonfall](https://kent-ridge-food-web.vercel.app/werewolf/): a 5–24 player, one-phone Werewolf game with private roles, simultaneous night actions, a discussion timer, secret ballots and saved games. Everyone plays; no moderator is required. See [the game guide](public/werewolf/README.md).

[Play Ultimate One Night](https://kent-ridge-food-web.vercel.app/werewolf/one-night/): the 3–10 player variant with three centre cards, 11 supported roles, secret swaps, ordered night reports and one final vote. See [the One Night guide](public/werewolf/one-night/README.md).

Run the game checks with `node --test tests/werewolf.test.mjs tests/one-night.test.mjs tests/one-night-ui.test.mjs`.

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

