import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, recommendedWolves, living, currentPlayer, roleTargets, advanceDeal, beginNight, inspect, finishNightTurn, beginDay, beginVote, castVote, nextNight, winningTeam, restoreGame, plurality } from '../public/werewolf/engine.mjs';

const names = n => Array.from({ length: n }, (_, i) => `Player ${i + 1}`);
function fixture(roles = ['wolf', 'wolf', 'seer', 'doctor', 'villager', 'villager', 'villager', 'villager']) {
  const game = createGame(names(roles.length), { wolves: roles.filter(r => r === 'wolf').length, seer: roles.includes('seer'), doctor: roles.includes('doctor'), minutes: 3 });
  game.players.forEach((p, i) => { p.role = roles[i]; });
  return game;
}
function start(game) { while (game.phase === 'deal') advanceDeal(game); beginNight(game); }
function night(game, { hunt = [4, 4], protect = 5, see = 0 } = {}) {
  while (game.phase === 'night') {
    const p = currentPlayer(game);
    if (p.role === 'seer') inspect(game, see);
    finishNightTurn(game, p.role === 'wolf' ? hunt[p.id] : p.role === 'doctor' ? protect : null);
  }
}
function vote(game, choices) { beginVote(game); for (const choice of choices) castVote(game, choice); }

test('validates player counts, unique names and a playable pack size', () => {
  for (const n of [5, 8, 12, 24]) {
    const g = createGame(names(n), { wolves: recommendedWolves(n) });
    assert.equal(g.players.length, n);
    assert.equal(g.players.filter(p => p.role === 'wolf').length, recommendedWolves(n));
    assert.equal(winningTeam(g), null);
  }
  assert.throws(() => createGame(names(4), { wolves: 1 }));
  assert.throws(() => createGame(names(25), { wolves: 1 }));
  assert.throws(() => createGame(['A', ' a ', 'B', 'C', 'D'], { wolves: 1 }));
  assert.throws(() => createGame(['', 'A', 'B', 'C', 'D'], { wolves: 1 }));
  assert.throws(() => createGame(names(6), { wolves: 3 }));
});
test('supports both special roles being disabled and preserves player seating order', () => {
  const g = createGame(names(8), { wolves: 2, seer: false, doctor: false });
  assert.deepEqual(g.players.map(p => p.name), names(8));
  assert.equal(g.players.filter(p => p.role === 'villager').length, 6);
});
test('night actions resolve together and an attacked seer still gets a vision', () => {
  const g = fixture(); start(g);
  assert.deepEqual(roleTargets(g).map(p => p.id), [2, 3, 4, 5, 6, 7]);
  finishNightTurn(g, 2); finishNightTurn(g, 2);
  assert.equal(inspect(g, 0), true);
  assert.throws(() => inspect(g, 4), /already/);
  finishNightTurn(g); finishNightTurn(g, 5);
  while (g.phase === 'night') finishNightTurn(g);
  assert.equal(g.phase, 'dawn'); assert.equal(g.players[2].alive, false);
  assert.equal(g.result.victimId, 2); assert.equal(g.players[5].alive, true);
});
test('doctor protection prevents a kill and cannot repeat on consecutive nights', () => {
  const g = fixture(); start(g); night(g, { hunt: [4, 4], protect: 4 });
  assert.equal(g.result.victimId, null); assert.equal(living(g).length, 8);
  beginDay(g); vote(g, ['skip', 'skip', 'skip', 'skip', 'skip', 'skip', 'skip', 'skip']);
  nextNight(g); beginNight(g);
  finishNightTurn(g, 4); finishNightTurn(g, 4); inspect(g, 0); finishNightTurn(g);
  assert.equal(roleTargets(g).some(p => p.id === 4), false);
  assert.equal(roleTargets(g).some(p => p.id === 3), true);
  assert.throws(() => finishNightTurn(g, 4), /available/);
});
test('split wolf votes mean no attack', () => {
  const g = fixture(); start(g); night(g, { hunt: [4, 5], protect: 6 });
  assert.equal(g.result.victimId, null); assert.equal(living(g).length, 8);
});
test('secret ballots reject self-votes and dead targets, and skip eliminated players', () => {
  const g = fixture(); start(g); night(g); beginDay(g); beginVote(g);
  assert.throws(() => castVote(g, 0), /another/);
  assert.throws(() => castVote(g, 4), /another/);
  for (const id of [0, 1, 2, 3, 5, 6, 7]) {
    assert.equal(currentPlayer(g).id, id);
    castVote(g, id === 0 ? 1 : 0);
  }
  assert.equal(g.phase, 'verdict'); assert.equal(g.result.victimId, 0);
  assert.equal(g.players[0].alive, false);
});
test('abstention and ties, including ties with abstention, eliminate nobody', () => {
  assert.equal(plurality([0, 0, 'skip', 'skip']).choice, null);
  assert.equal(plurality([0, 0, 1, 1]).choice, null);
  assert.equal(plurality(['skip', 'skip', 0]).choice, 'skip');
  const g = fixture(); start(g); night(g); beginDay(g);
  vote(g, ['skip', 'skip', 'skip', 'skip', 0, 0, 0]);
  assert.equal(g.result.victimId, null); assert.equal(g.phase, 'verdict');
});
test('village victory reveals only after the result is announced', () => {
  const g = fixture(['wolf', 'seer', 'doctor', 'villager', 'villager']); start(g);
  finishNightTurn(g, 3); inspect(g, 0); finishNightTurn(g); finishNightTurn(g, 3);
  finishNightTurn(g); finishNightTurn(g);
  beginDay(g); vote(g, [1, 0, 0, 0, 0]);
  assert.equal(g.winner, 'village'); assert.equal(g.phase, 'verdict');
  nextNight(g); assert.equal(g.phase, 'over');
});
test('wolf victory is triggered by parity after an attack', () => {
  const g = fixture(['wolf', 'wolf', 'villager', 'villager', 'villager']); start(g);
  night(g, { hunt: [2, 2] });
  assert.equal(g.winner, 'wolf'); assert.equal(g.phase, 'dawn');
  beginDay(g); assert.equal(g.phase, 'over');
});
test('saved seer visions resume without a second inspection', () => {
  const g = fixture(); start(g); finishNightTurn(g, 4); finishNightTurn(g, 4); inspect(g, 0);
  const restored = restoreGame(JSON.stringify(g));
  assert.equal(currentPlayer(restored).role, 'seer');
  assert.throws(() => inspect(restored, 1), /already/);
  finishNightTurn(restored); assert.equal(currentPlayer(restored).role, 'doctor');
  assert.equal(restoreGame('not json'), null);
  assert.equal(restoreGame('{"version":1}'), null);
});
test('discussion clock starts when dawn ends and votes require the correct phase', () => {
  const g = fixture(); start(g); assert.throws(() => beginVote(g));
  night(g); beginDay(g, 1000); assert.equal(g.clock.end, 181000);
  beginVote(g); assert.equal(g.clock, null);
});
test('simulated games keep legal turns, survive reloads, and reach a valid winner', () => {
  for (let run = 0; run < 80; run++) {
    let g = createGame(names(5 + run % 20), { wolves: recommendedWolves(5 + run % 20), seer: run % 2 === 0, doctor: run % 3 === 0 });
    start(g);
    let rounds = 0;
    while (g.phase !== 'over' && rounds++ < 60) {
      while (g.phase === 'night') {
        const p = currentPlayer(g), targets = roleTargets(g);
        let pick = targets[Math.floor(Math.random() * targets.length)]?.id;
        if (p.role === 'seer') inspect(g, pick);
        finishNightTurn(g, pick ?? null);
        g = restoreGame(JSON.stringify(g)); assert.ok(g);
      }
      beginDay(g); if (g.phase === 'over') break;
      beginVote(g);
      const nominated = living(g).find(p => p.role === 'wolf');
      while (g.phase === 'vote') castVote(g, currentPlayer(g).id === nominated.id ? 'skip' : nominated.id);
      nextNight(g); if (g.phase === 'night_intro') beginNight(g);
    }
    assert.equal(g.phase, 'over'); assert.ok(['wolf', 'village'].includes(g.winner));
  }
});
