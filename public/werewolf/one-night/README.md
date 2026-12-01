# Moonfall: Ultimate One Night

Play at **https://kent-ridge-food-web.vercel.app/werewolf/one-night/**, or choose **One Night** on the Classic Werewolf page.

For **3–10 players together in the same room**, using one phone. There is one night, one discussion and one final vote, with no night elimination or moderator. The selected deck always contains exactly three more cards than players.

## Roles and setup

Eleven roles are supported: Werewolf (up to 2), Minion, Mason (both cards), Seer, Robber, Troublemaker, Drunk, Insomniac, Hunter, Tanner and Villager (up to 3). The First Night and Twists & Turns presets produce valid decks for every supported player count. Custom setup validates card counts and role dependencies. Doppelgänger and expansion roles are not implemented.

## Shared-phone adaptation

1. Pass the phone to privately read starting cards.
2. Pass once to select each player's night choice. Roles with no choice receive a private turn as well.
3. Resolve all choices in the original night order: Werewolves → Minion → Masons → Seer → Robber → Troublemaker → Drunk → Insomniac.
4. Pass again for private reports. These preserve what each original role learned at its own point in the night. They do not expose later swaps, except the Insomniac's final-card check.
5. Discuss, then privately vote for another player. Reveal all cards, ballots, winners and night actions after every vote is submitted.

The Seer sees the exact original card of one player or two centre cards. The optional lone-Werewolf peek observes one centre card before swaps. The Robber learns the stolen card before the Troublemaker acts; the Drunk must exchange their current card with a centre card without seeing the new role. A new card never grants another night action. Final cards determine teams and Hunter/Tanner effects.

All tied highest-vote players die when that count is at least two. A circle vote (one vote per player) kills nobody. An eliminated Hunter also eliminates their ballot target. Village wins if a Werewolf dies, or no player is a Werewolf and nobody dies. The pack wins with a living final Werewolf if neither a Werewolf nor Tanner dies. With no final Werewolves, a Minion wins if another player dies and no Tanner dies. Tanner wins by dying, and can share victory with Village when a Werewolf also dies. It is possible for nobody to win.

Progress saves on the current device, separately from Classic Werewolf. Refreshes, visibility changes and the lock button mask private screens. The final reveal includes starting/final roles, every ballot, centre cards and the chronological action log. As with the Classic shared-phone game, local browser storage is not designed to resist deliberate inspection.

## Validation

```sh
node --test tests/werewolf.test.mjs tests/one-night.test.mjs tests/one-night-ui.test.mjs
```

The rules suite covers swap ordering, information timing, card conservation, lone wolves, Mason and Minion knowledge, vote ties, Hunter chains, Tanner/shared victories, no-Werewolf outcomes, saves and 100 simulated games. A dependency-free application smoke test exercises the actual click handlers from setup through the final reveal, private-screen masking, timer controls and reload recovery; it does not validate browser layout.

Original game: *One Night Ultimate Werewolf*, designed by Ted Alspach and Akihisa Okui, published by Bezier Games. This is an independent fan adaptation with original visuals and paraphrased instructions. Rules reference: [publisher's rulebook](https://cdn.shopify.com/s/files/1/0740/4855/files/ONUW_rules-updated_for_BGG.pdf?337=).
