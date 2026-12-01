import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuickGame, presetDeck, previewNightAction, actionSpec, recordQuickAction, advanceQuickTurn, advanceFinalCheck, restoreGame, createGame, advanceDeal, beginNight, submitConcurrentChoice, finishPrivateNight, beginVote, castConcurrentVote } from '../public/werewolf/one-night/engine.mjs';

const identity = () => .999999;
function game(roles = ['seer', 'robber', 'troublemaker'], centre = ['wolf', 'wolf', 'villager']) { return createQuickGame(roles.map((_, i) => `P${i}`), [...roles, ...centre], {}, identity); }
test('Seer and Robber see immediate observations; swaps still resolve in role order', () => {
  const g = game();
  assert.equal(g.phase, 'quick');
  recordQuickAction(g, { kind: 'players', targets: [1] });
  assert.equal(g.reports[0][0].cards[0].role, 'robber');
  assert.equal(g.players[0].role, 'seer'); advanceQuickTurn(g);
  recordQuickAction(g, { kind: 'players', targets: [0] });
  assert.equal(g.reports[1][0].role, 'seer'); advanceQuickTurn(g);
  recordQuickAction(g, { kind: 'players', targets: [0, 1] }); advanceQuickTurn(g);
  assert.equal(g.phase, 'day'); assert.deepEqual(g.players.map(p => p.role), ['seer', 'robber', 'troublemaker']);
});
test('quick flow has one night pass and no report pass without an Insomniac', () => {
  const g = game(['wolf', 'wolf', 'villager'], ['seer', 'robber', 'troublemaker']);
  for (let i = 0; i < 3; i++) advanceQuickTurn(g, 1000);
  assert.equal(g.phase, 'day'); assert.equal(g.clock.end, 301000);
});
test('an Insomniac deck always gets a full private check pass, even with that card in the centre', () => {
  for (const roles of [['seer', 'robber', 'troublemaker'], ['insomniac', 'robber', 'troublemaker']]) {
    const centre = roles.includes('insomniac') ? ['wolf', 'wolf', 'seer'] : ['wolf', 'wolf', 'insomniac'];
    const g = game(roles, centre);
    for (let i = 0; i < 3; i++) { if (actionSpec(g).type !== 'none') recordQuickAction(g, { kind: 'skip', targets: [] }); advanceQuickTurn(g); }
    assert.equal(g.phase, 'checks');
    for (let i = 0; i < 3; i++) advanceFinalCheck(g);
    assert.equal(g.phase, 'day');
  }
});
test('immediate information is independent of seating order and never exposes Drunk or Insomniac final cards early', () => {
  const g = game(['drunk', 'troublemaker', 'robber', 'insomniac', 'seer']);
  const preview = previewNightAction(g, 0, { kind: 'centre', targets: [0] });
  assert.deepEqual(preview, [{ type: 'drank', centre: 0 }]);
  assert.deepEqual(previewNightAction(g, 3, { kind: 'skip', targets: [] }), [{ type: 'pending' }]);
  recordQuickAction(g, { kind: 'centre', targets: [0] }); advanceQuickTurn(g);
  recordQuickAction(g, { kind: 'players', targets: [0, 2] }); advanceQuickTurn(g);
  recordQuickAction(g, { kind: 'players', targets: [0] });
  assert.equal(g.reports[2][0].role, 'drunk');
  const restored = restoreGame(JSON.stringify(g)); assert.deepEqual(restored.choices, g.choices);
  assert.throws(() => recordQuickAction(g, { kind: 'skip', targets: [] }), /already/);
});
test('mandatory actions cannot be skipped by passing early', () => {
  const g = game(['drunk', 'seer', 'robber'], ['wolf', 'wolf', 'villager']);
  assert.throws(() => advanceQuickTurn(g), /Confirm/);
  assert.throws(() => recordQuickAction(g, { kind: 'skip', targets: [] }), /must/);
});
test('concurrent bot choices and votes resolve after every player, independent of arrival order', () => {
  const g = createGame(['A', 'B', 'C'], ['seer', 'robber', 'troublemaker', 'wolf', 'wolf', 'villager'], {}, identity);
  while (g.phase === 'deal') advanceDeal(g); beginNight(g);
  submitConcurrentChoice(g, 2, { kind: 'players', targets: [0, 1] });
  assert.equal(g.phase, 'night');
  const r = submitConcurrentChoice(g, 0, { kind: 'players', targets: [1] }); assert.equal(r[0].cards[0].role, 'robber');
  assert.throws(() => submitConcurrentChoice(g, 0, { kind: 'skip', targets: [] }), /already/);
  submitConcurrentChoice(g, 1, { kind: 'players', targets: [0] });
  assert.equal(g.phase, 'reports_intro'); finishPrivateNight(g); beginVote(g);
  castConcurrentVote(g, 2, 0); castConcurrentVote(g, 0, 1); assert.equal(g.phase, 'vote');
  assert.throws(() => castConcurrentVote(g, 0, 2), /already/);
  castConcurrentVote(g, 1, 2); assert.equal(g.phase, 'over'); assert.deepEqual(g.outcome.deaths, []);
});
test('100 quick games reveal exactly the information produced by full role-order resolution', () => {
  let seed = 1976;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let run = 0; run < 100; run++) {
    const n = 3 + run % 8, deck = presetDeck(n, run % 2 ? 'starter' : 'twists');
    const g = createQuickGame(Array.from({ length: n }, (_, id) => `P${id}`), deck, {}, random), previews = {};
    while (g.phase === 'quick') {
      const id = g.turn, spec = actionSpec(g);
      if (spec.type !== 'none') {
        const kind = spec.type === 'seer' ? random() < .5 ? 'centre' : 'players' : spec.type;
        const count = spec.type === 'seer' ? kind === 'centre' ? 2 : 1 : spec.count;
        const options = kind === 'centre' ? [0, 1, 2] : g.players.filter(p => p.id !== id).map(p => p.id);
        const targets = [];
        while (targets.length < count) targets.push(...options.splice(Math.floor(random() * options.length), 1));
        recordQuickAction(g, { kind, targets });
      }
      previews[id] = structuredClone(g.reports[id] || previewNightAction(g, id, { kind: 'skip', targets: [] }));
      advanceQuickTurn(g);
    }
    assert.deepEqual([...g.players.map(p => p.role), ...g.centre].sort(), [...deck].sort());
    for (const p of g.players) if (p.originalRole !== 'insomniac') assert.deepEqual(g.reports[p.id], previews[p.id]);
  }
});
