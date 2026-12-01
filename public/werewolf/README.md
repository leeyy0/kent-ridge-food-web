# Moonfall · Werewolf

Live at https://kent-ridge-food-web.vercel.app/werewolf/

A mobile-friendly Werewolf game for **5–24 people together in the same room**, using one shared phone. No non-playing moderator, account, backend, online room or external asset service is required.

## Play

1. Add player names in passing order and choose the house rules.
2. Pass the phone to privately discover each role. Werewolves also see their packmates.
3. Every living player takes a private turn each night. Wolves vote for a target; the Seer learns one player's allegiance; the Doctor protects someone; villagers rest.
4. At dawn, discuss the outcome, then pass the phone for secret votes.
5. Repeat until all wolves are eliminated (village victory) or wolves equal or outnumber everyone else (pack victory).

Night actions resolve together. Tied wolf hunts cause no attack. The Doctor may protect themself but cannot repeat the previous night's target. Abstention participates in the day vote; any tied highest vote causes no elimination. Optional role reveals and a 2-, 3- or 5-minute discussion timer are available.

Progress saves in localStorage on the current browser/device. Private screens are concealed on refresh, tab switch and when the lock button is used. This is a shared-device party game: roles are stored on the device and are not intended to resist someone deliberately inspecting browser storage or source tools. A second tab is notified if the saved game changes.

## Development

The `public/werewolf/` directory contains a dependency-free HTML/CSS/JavaScript application. Vite copies it into `dist/werewolf/`. Explicit Vercel rewrites serve its index page before the existing SPA fallback.

From the repository root:

```sh
pnpm install
pnpm dev
node --test tests/werewolf.test.mjs
pnpm build
```

Or preview the standalone game with `python -m http.server 4173 --directory public`, then visit `/werewolf/`.
