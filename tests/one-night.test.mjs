import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, presetDeck, validateDeck, createGame, currentPlayer, actionSpec, advanceDeal, beginNight, submitChoice, beginReports, advanceReport, beginVote, castVote, resolveVotes, restoreGame } from '../public/werewolf/one-night/engine.mjs';

function fixture(roles = ['seer', 'robber', 'troublemaker'], centre = ['wolf', 'wolf', 'villager']) {
  return createGame(roles.map((_, i) => `P${i}`), [...roles, ...centre], { minutes: 5 }, () => 0.999999);
}
function night(g, choices = {}) {
  while (g.phase === 'deal') advanceDeal(g);
  beginNight(g);
  while (g.phase === 'night') { const p = currentPlayer(g); submitChoice(g, choices[p.id] ?? { kind: 'skip', targets: [] }); }
}
function ballot(roles, votes) { return resolveVotes(roles.map((role, id) => ({ id, role })), votes); }

test('both presets have exactly player count + 3 valid cards for 3–10 players', () => {
  for (let n = 3; n <= 10; n++) for (const preset of ['starter', 'twists']) {
    const deck = presetDeck(n, preset); validateDeck(deck, n);
    assert.equal(deck.length, n + 3);
    assert.notEqual(deck.filter(r => r === 'mason').length, 1);
  }
});
test('validates player names, role limits, Mason pairs, and Insomniac dependencies', () => {
  assert.throws(() => createGame(['a', 'b'], presetDeck(3)));
  assert.throws(() => createGame(['a', ' A ', 'b'], presetDeck(3)), /different/);
  assert.throws(() => createGame(['a', '', 'b'], presetDeck(3)), /name/);
  assert.throws(() => validateDeck(['wolf', 'seer'], 3), /exactly/);
  assert.throws(() => validateDeck(['wolf', 'mason', 'seer', 'robber', 'troublemaker', 'villager'], 3), /Mason/);
  assert.throws(() => validateDeck(['wolf', 'insomniac', 'villager', 'villager', 'seer', 'hunter'], 3), /needs/);
  assert.throws(() => validateDeck(['wolf', 'wolf', 'wolf', 'seer', 'robber', 'villager'], 3), /at most/);
  assert.throws(() => validateDeck(['wolf', 'seer', 'seer', 'robber', 'troublemaker', 'villager'], 3), /at most/);
});
test('seer sees pre-swap cards; Robber sees their own swap before Troublemaker acts', () => {
  const g = fixture();
  night(g, { 0: { kind: 'players', targets: [1] }, 1: { kind: 'players', targets: [0] }, 2: { kind: 'players', targets: [0, 1] } });
  assert.equal(g.reports[0][0].cards[0].role, 'robber');
  assert.equal(g.reports[1][0].role, 'seer');
  assert.deepEqual(g.players.map(p => p.role), ['seer', 'robber', 'troublemaker']);
  assert.deepEqual(g.log.map(l => l.role), ['seer', 'robber', 'troublemaker']);
});
test('night order is independent of seating order', () => {
  const g = fixture(['troublemaker', 'robber', 'seer']);
  night(g, { 0: { kind: 'players', targets: [1, 2] }, 1: { kind: 'players', targets: [2] }, 2: { kind: 'players', targets: [1] } });
  assert.equal(g.reports[2][0].cards[0].role, 'robber');
  assert.equal(g.reports[1][0].role, 'seer');
  assert.equal(g.players[1].role, 'robber');
  assert.deepEqual(g.log.map(l => l.role), ['seer', 'robber', 'troublemaker']);
});
test('Drunk uses original ability even after their card moves; Insomniac checks last', () => {
  const g = fixture(['robber', 'troublemaker', 'drunk', 'insomniac', 'seer']);
  night(g, { 0: { kind: 'players', targets: [2] }, 1: { kind: 'players', targets: [2, 3] }, 2: { kind: 'centre', targets: [0] }, 4: { kind: 'centre', targets: [0, 1] } });
  assert.deepEqual(g.players.map(p => p.role), ['drunk', 'troublemaker', 'wolf', 'robber', 'seer']);
  assert.equal(g.centre[0], 'insomniac');
  assert.equal(g.reports[0][0].role, 'drunk');
  assert.deepEqual(g.reports[2], [{ type: 'drank', centre: 0 }]);
  assert.deepEqual(g.reports[3], [{ type: 'final', role: 'robber' }]);
  assert.deepEqual(g.reports[4][0].cards.map(c => c.role), ['wolf', 'wolf']);
});
test('a lone Werewolf may see one original centre card before the Drunk moves it', () => {
  const g = fixture(['wolf', 'drunk', 'seer'], ['wolf', 'robber', 'troublemaker']);
  assert.equal(actionSpec(g, g.players[0]).type, 'centre');
  night(g, { 0: { kind: 'centre', targets: [0] }, 1: { kind: 'centre', targets: [0] } });
  assert.equal(g.reports[0][1].cards[0].role, 'wolf');
  assert.equal(g.centre[0], 'drunk'); assert.equal(g.players[1].role, 'wolf');
});
test('Werewolves know starting packmates while Minion information is one-way', () => {
  const g = fixture(['wolf', 'wolf', 'minion'], ['seer', 'robber', 'troublemaker']); night(g);
  assert.deepEqual(g.reports[0], [{ type: 'wolves', ids: [1] }]);
  assert.deepEqual(g.reports[1], [{ type: 'wolves', ids: [0] }]);
  assert.deepEqual(g.reports[2], [{ type: 'wolves', ids: [0, 1] }]);
});
test('Masons learn each other, or that the other started in the centre', () => {
  const pair = fixture(['mason', 'mason', 'seer']); night(pair);
  assert.deepEqual(pair.reports[0], [{ type: 'masons', ids: [1] }]);
  const lone = fixture(['mason', 'wolf', 'seer'], ['mason', 'robber', 'troublemaker']); night(lone);
  assert.deepEqual(lone.reports[0], [{ type: 'masons', ids: [] }]);
});
test('requires valid, distinct targets and enforces mandatory Drunk action', () => {
  const g = fixture(['drunk', 'troublemaker', 'seer']);
  while (g.phase === 'deal') advanceDeal(g); beginNight(g);
  assert.throws(() => submitChoice(g, { kind: 'skip', targets: [] }), /must/);
  assert.throws(() => submitChoice(g, { kind: 'centre', targets: [3] }), /valid/);
  submitChoice(g, { kind: 'centre', targets: [0] });
  assert.throws(() => submitChoice(g, { kind: 'players', targets: [0, 0] }), /different/);
  assert.throws(() => submitChoice(g, { kind: 'players', targets: [0, 1] }), /other than/);
  submitChoice(g, { kind: 'skip', targets: [] });
  assert.throws(() => submitChoice(g, { kind: 'centre', targets: [0] }), /different/);
  assert.throws(() => submitChoice(g, { kind: 'centre', targets: [0, 0] }), /different/);
});
test('nobody dies on a circle vote, but tied leaders with 2+ votes all die', () => {
  assert.deepEqual(ballot(['wolf', 'seer', 'villager'], { 0: 1, 1: 2, 2: 0 }).deaths, []);
  assert.deepEqual(ballot(['wolf', 'seer', 'robber', 'villager'], { 0: 1, 1: 0, 2: 0, 3: 1 }).deaths, [0, 1]);
});
test('Hunter elimination adds the Hunter’s final vote target, including a Werewolf', () => {
  const out = ballot(['hunter', 'wolf', 'seer', 'robber', 'tanner'], { 0: 1, 1: 0, 2: 0, 3: 2, 4: 2 });
  assert.deepEqual(out.votedOut, [0, 2]);
  assert.deepEqual(out.deaths, [0, 2, 1]);
  assert.deepEqual(out.winningTeams, ['Village']);
});
test('Tanner alone can win, or share victory with Village when a Werewolf also dies', () => {
  const solo = ballot(['wolf', 'villager', 'villager', 'tanner', 'seer'], { 0: 3, 1: 3, 2: 3, 3: 0, 4: 3 });
  assert.deepEqual(solo.winningTeams, ['Tanner']); assert.deepEqual(solo.winners, [3]);
  const joint = ballot(['wolf', 'tanner', 'seer', 'villager'], { 0: 1, 1: 0, 2: 0, 3: 1 });
  assert.deepEqual(joint.winningTeams, ['Village', 'Tanner']); assert.deepEqual(joint.winners, [1, 2, 3]);
});
test('no player Werewolves requires no deaths for Village; Minion-only death can give no winners', () => {
  const peaceful = ballot(['seer', 'robber', 'villager'], { 0: 1, 1: 2, 2: 0 });
  assert.deepEqual(peaceful.winningTeams, ['Village']);
  const minionDies = ballot(['minion', 'seer', 'villager'], { 0: 1, 1: 0, 2: 0 });
  assert.deepEqual(minionDies.winningTeams, []);
  const otherDies = ballot(['minion', 'seer', 'villager'], { 0: 1, 1: 2, 2: 1 });
  assert.deepEqual(otherDies.winningTeams, ['Pack']); assert.deepEqual(otherDies.winners, [0]);
});
test('Minion may die and win with wolves, but Tanner death overrides the pack', () => {
  assert.deepEqual(ballot(['minion', 'wolf', 'seer'], { 0: 1, 1: 0, 2: 0 }).winningTeams, ['Pack']);
  assert.deepEqual(ballot(['minion', 'tanner', 'seer'], { 0: 1, 1: 2, 2: 1 }).winningTeams, ['Tanner']);
});
test('winning membership uses final cards, never original identities', () => {
  const players = [{ id: 0, originalRole: 'wolf', role: 'seer' }, { id: 1, originalRole: 'seer', role: 'wolf' }, { id: 2, originalRole: 'villager', role: 'villager' }];
  assert.deepEqual(resolveVotes(players, { 0: 1, 1: 0, 2: 1 }).winners, [0, 2]);
});
test('phase flow requires private reports before discussion and final ballots', () => {
  const g = fixture(); assert.throws(() => beginVote(g)); night(g);
  assert.equal(g.phase, 'reports_intro'); assert.throws(() => beginVote(g));
  beginReports(g); for (let i = 0; i < 3; i++) advanceReport(g, 1000);
  assert.equal(g.phase, 'day'); assert.equal(g.clock.end, 301000);
  beginVote(g); assert.equal(g.clock, null);
  assert.throws(() => castVote(g, 0)); assert.throws(() => castVote(g, 'skip'));
  castVote(g, 1); castVote(g, 0); castVote(g, 0);
  assert.equal(g.phase, 'over'); assert.throws(() => beginNight(g));
});
test('save recovery validates identity and preserves private reports', () => {
  const g = fixture(); night(g); beginReports(g);
  const restored = restoreGame(JSON.stringify(g)); assert.deepEqual(restored, g);
  assert.equal(restoreGame('invalid'), null);
  assert.equal(restoreGame(JSON.stringify({ ...g, kind: 'classic' })), null);
  assert.equal(restoreGame(JSON.stringify({ ...g, turn: 9 })), null);
  assert.equal(restoreGame(JSON.stringify({ ...g, centre: ['wolf'] })), null);
});
test('100 simulated games conserve all cards through swaps and survive every saved phase', () => {
  let seed = 725;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 100; i++) {
    const n = 3 + i % 8, deck = presetDeck(n, i % 2 ? 'starter' : 'twists');
    let g = createGame(Array.from({ length: n }, (_, id) => `P${id}`), deck, {}, rand);
    const recover = () => { g = restoreGame(JSON.stringify(g)); assert.ok(g); };
    while (g.phase === 'deal') { advanceDeal(g); recover(); }
    beginNight(g);
    while (g.phase === 'night') {
      const p = currentPlayer(g), spec = actionSpec(g);
      let choice = { kind: 'skip', targets: [] };
      if (spec.type !== 'none' && (!spec.optional || rand() > .2)) {
        const kind = spec.type === 'seer' ? rand() > .5 ? 'centre' : 'players' : spec.type;
        const amount = spec.type === 'seer' ? kind === 'centre' ? 2 : 1 : spec.count;
        const options = kind === 'centre' ? [0, 1, 2] : g.players.filter(t => t.id !== p.id).map(t => t.id);
        const targets = []; while (targets.length < amount) targets.push(...options.splice(Math.floor(rand() * options.length), 1));
        choice = { kind, targets };
      }
      submitChoice(g, choice); recover();
    }
    assert.deepEqual([...g.players.map(p => p.role), ...g.centre].sort(), [...deck].sort());
    beginReports(g); while (g.phase === 'reports') { advanceReport(g); recover(); }
    beginVote(g);
    while (g.phase === 'vote') { const choices = g.players.filter(p => p.id !== currentPlayer(g).id); castVote(g, choices[Math.floor(rand() * choices.length)].id); recover(); }
    assert.equal(g.phase, 'over'); assert.equal(Object.keys(g.votes).length, n);
    assert.equal(g.outcome.deaths.every(id => id >= 0 && id < n), true);
  }
});
