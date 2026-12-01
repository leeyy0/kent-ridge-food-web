# Moonfall: Ultimate One Night

Play at **https://kent-ridge-food-web.vercel.app/werewolf/one-night/**, or choose **One Night** on the Classic Werewolf page.

For **3–10 players together in the same room**, using one phone. There is one night, one discussion and one final vote, with no night elimination or moderator. The selected deck always contains exactly three more cards than players.

## Roles and setup

Eleven roles are supported: Werewolf (up to 2), Minion, Mason (both cards), Seer, Robber, Troublemaker, Drunk, Insomniac, Hunter, Tanner and Villager (up to 3). The Starter Deck and More Roles presets produce valid decks for every supported player count. Custom setup validates card counts and role dependencies. Doppelgänger and expansion roles are not implemented.

## Shared-phone adaptation

1. On the same private turn, read your starting role, choose your action and see any result. The Seer, lone Werewolf and Robber reveal information immediately after pressing See. Other informational roles learn their partners immediately.
2. Hide the screen and pass once per player. All swaps still resolve in role order: Werewolves → Minion → Masons → Seer → Robber → Troublemaker → Drunk → Insomniac.
3. With no Insomniac in the selected deck, start the discussion immediately. There is no later report pass.
4. If the deck includes an Insomniac, every player takes one final private check. Only the original Insomniac learns their final card. Everyone takes this check even if the Insomniac card is in the centre, so the passing pattern does not expose the role or its absence.
5. Discuss, then privately vote for another player. Reveal all cards, ballots, winners and night actions after every vote is submitted. Existing saved games keep their older flow until finished.

The Seer sees the exact original card of one player or two centre cards. The optional lone-Werewolf peek observes one centre card before swaps. The Robber learns the stolen card before the Troublemaker acts; the Drunk must exchange their current card with a centre card without seeing the new role. A new card never grants another night action. Final cards determine teams and Hunter/Tanner effects.

All tied highest-vote players die when that count is at least two. A circle vote (one vote per player) kills nobody. An eliminated Hunter also eliminates their ballot target. Village wins if a Werewolf dies, or no player is a Werewolf and nobody dies. The pack wins with a living final Werewolf if neither a Werewolf nor Tanner dies. With no final Werewolves, a Minion wins if another player dies and no Tanner dies. Tanner wins by dying, and can share victory with Village when a Werewolf also dies. It is possible for nobody to win.

Progress saves on the current device, separately from Classic Werewolf. Refreshes, visibility changes and the lock button mask private screens. The final reveal includes starting/final roles, every ballot, centre cards and the chronological action log. As with the Classic shared-phone game, local browser storage is not designed to resist deliberate inspection.

## Validation

```sh
node --test tests/*.test.mjs
```

The rules suite covers swap ordering, information timing, card conservation, lone wolves, Mason and Minion knowledge, vote ties, Hunter chains, Tanner/shared victories, no-Werewolf outcomes, saves and 100 simulated games. A dependency-free application smoke test exercises the actual click handlers from setup through the final reveal, private-screen masking, timer controls and reload recovery; it does not validate browser layout.

Original game: *One Night Ultimate Werewolf*, designed by Ted Alspach and Akihisa Okui, published by Bezier Games. This is an independent fan adaptation with original visuals and paraphrased instructions. Rules reference: [publisher's rulebook](https://cdn.shopify.com/s/files/1/0740/4855/files/ONUW_rules-updated_for_BGG.pdf?337=).
