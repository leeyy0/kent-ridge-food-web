export const VERSION = 1;
export const ROLES = {
  wolf: { name: 'Werewolf', team: 'The pack', icon: 'wolf', description: 'Choose a player outside your pack to attack each night. The pack wins when living Werewolves equal or outnumber the other living players.' },
  seer: { name: 'Seer', team: 'The village', icon: 'eye', description: 'Each night, check whether one other living player is a Werewolf. Use this information during the discussion.' },
  doctor: { name: 'Doctor', team: 'The village', icon: 'leaf', description: 'Protect one living player each night. You may protect yourself, but cannot protect the same person two nights in a row.' },
  villager: { name: 'Villager', team: 'The village', icon: 'home', description: 'No night action. Discuss your suspicions and vote to eliminate Werewolves. The village wins when every Werewolf is eliminated.' },
};
export function recommendedWolves(count) { return Math.max(1, Math.round(count / 4)); }
export function createGame(names, settings, random = secureRandom) {
  if (!Array.isArray(names) || names.length < 5 || names.length > 24) throw new Error('Add between 5 and 24 players.');
  names = names.map(n => String(n).trim());
  if (names.some(n => !n || n.length > 24)) throw new Error('Each name must be between 1 and 24 characters.');
  if (new Set(names.map(n => n.toLocaleLowerCase())).size !== names.length) throw new Error('Give each player a different name.');
  const wolves = Number(settings.wolves);
  if (!Number.isInteger(wolves) || wolves < 1 || wolves * 2 >= names.length) throw new Error('The village must outnumber the werewolves at the start.');
  const config = { wolves, seer: settings.seer !== false, doctor: settings.doctor !== false, reveal: settings.reveal !== false, minutes: [0, 2, 3, 5].includes(Number(settings.minutes)) ? Number(settings.minutes) : 3 };
  const deck = [...Array(wolves).fill('wolf'), ...(config.seer ? ['seer'] : []), ...(config.doctor ? ['doctor'] : [])];
  while (deck.length < names.length) deck.push('villager');
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return { version: VERSION, phase: 'deal', round: 1, turn: 0, settings: config, players: names.map((name, id) => ({ id, name, role: deck[id], alive: true })), actions: {}, votes: {}, lastProtected: null, history: [], winner: null, clock: null };
}
function secureRandom() { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }
export function living(game) { return game.players.filter(p => p.alive); }
export function currentPlayer(game) { return (game.phase === 'deal' ? game.players : living(game))[game.turn]; }
export function winningTeam(game) {
  const alive = living(game), wolves = alive.filter(p => p.role === 'wolf').length;
  return wolves === 0 ? 'village' : wolves >= alive.length - wolves ? 'wolf' : null;
}
export function roleTargets(game, actor = currentPlayer(game)) {
  if (game.phase === 'vote') return living(game).filter(p => p.id !== actor.id);
  if (actor.role === 'wolf') return living(game).filter(p => p.role !== 'wolf');
  if (actor.role === 'seer') return living(game).filter(p => p.id !== actor.id);
  if (actor.role === 'doctor') return living(game).filter(p => p.id !== game.lastProtected);
  return [];
}
export function advanceDeal(game) {
  requirePhase(game, 'deal');
  game.turn++;
  if (game.turn >= game.players.length) { game.phase = 'night_intro'; game.turn = 0; }
}
export function beginNight(game) {
  requirePhase(game, 'night_intro');
  game.phase = 'night'; game.turn = 0; game.actions = {}; game.clock = null;
}
export function inspect(game, targetId) {
  requirePhase(game, 'night');
  const actor = currentPlayer(game);
  if (actor.role !== 'seer') throw new Error('Only the seer can inspect a player.');
  const target = roleTargets(game, actor).find(p => p.id === targetId);
  if (!target) throw new Error('Choose a living player other than yourself.');
  if (Object.hasOwn(game.actions, actor.id)) throw new Error('You have already used your vision tonight.');
  game.actions[actor.id] = targetId;
  return target.role === 'wolf';
}
export function finishNightTurn(game, targetId = null) {
  requirePhase(game, 'night');
  const actor = currentPlayer(game);
  if (actor.role === 'seer') {
    if (!Object.hasOwn(game.actions, actor.id)) throw new Error('Use your vision before ending your turn.');
  } else if (actor.role !== 'villager') {
    if (!roleTargets(game, actor).some(p => p.id === targetId)) throw new Error('Choose an available player.');
    game.actions[actor.id] = targetId;
  } else game.actions[actor.id] = null;
  game.turn++;
  if (game.turn >= living(game).length) resolveNight(game);
}
export function plurality(choices) {
  const tally = {};
  for (const choice of choices) tally[choice] = (tally[choice] || 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const leaders = Object.keys(tally).filter(k => tally[k] === max);
  return { choice: leaders.length === 1 ? leaders[0] : null, tally, tied: leaders.length > 1 };
}
function resolveNight(game) {
  const alive = living(game);
  const hunt = plurality(alive.filter(p => p.role === 'wolf').map(p => game.actions[p.id]));
  const doctor = alive.find(p => p.role === 'doctor');
  const protectedId = doctor ? game.actions[doctor.id] : null;
  game.lastProtected = protectedId;
  const huntedId = hunt.choice === null ? null : Number(hunt.choice);
  const victimId = huntedId !== protectedId ? huntedId : null;
  if (victimId !== null) game.players.find(p => p.id === victimId).alive = false;
  game.result = { type: 'night', round: game.round, victimId };
  game.history.push({ ...game.result });
  game.winner = winningTeam(game);
  game.phase = 'dawn'; game.turn = 0;
}
export function beginDay(game, now = Date.now()) {
  requirePhase(game, 'dawn');
  if (game.winner) { game.phase = 'over'; return; }
  game.phase = 'day';
  game.clock = game.settings.minutes ? { end: now + game.settings.minutes * 60000, remaining: null } : null;
}
export function beginVote(game) {
  requirePhase(game, 'day');
  game.phase = 'vote'; game.turn = 0; game.votes = {}; game.clock = null;
}
export function castVote(game, targetId) {
  requirePhase(game, 'vote');
  const actor = currentPlayer(game);
  if (targetId !== 'skip' && !roleTargets(game, actor).some(p => p.id === targetId)) throw new Error('Vote for another living player or abstain.');
  game.votes[actor.id] = targetId;
  game.turn++;
  if (game.turn >= living(game).length) {
    const outcome = plurality(Object.values(game.votes));
    const victimId = outcome.choice === null || outcome.choice === 'skip' ? null : Number(outcome.choice);
    if (victimId !== null) game.players.find(p => p.id === victimId).alive = false;
    game.result = { type: 'vote', round: game.round, victimId, tally: outcome.tally, tied: outcome.tied };
    game.history.push({ ...game.result });
    game.winner = winningTeam(game); game.phase = 'verdict'; game.turn = 0;
  }
}
export function nextNight(game) {
  requirePhase(game, 'verdict');
  if (game.winner) game.phase = 'over';
  else { game.round++; game.phase = 'night_intro'; game.turn = 0; }
}
function requirePhase(game, phase) { if (game.phase !== phase) throw new Error('This action is not available right now.'); }
export function restoreGame(raw) {
  try {
    const g = JSON.parse(raw);
    const phases = ['deal', 'night_intro', 'night', 'dawn', 'day', 'vote', 'verdict', 'over'];
    if (g?.version !== VERSION || !phases.includes(g.phase) || !Array.isArray(g.players) || g.players.length < 5 || g.players.length > 24 || !g.settings || !g.actions || !g.votes || !Array.isArray(g.history)) return null;
    if (g.players.some((p, i) => p.id !== i || typeof p.name !== 'string' || !p.name.trim() || !ROLES[p.role] || typeof p.alive !== 'boolean')) return null;
    if (!Number.isInteger(g.turn) || g.turn < 0 || !Number.isInteger(g.round) || g.round < 1) return null;
    if (['deal', 'night', 'vote'].includes(g.phase) && !currentPlayer(g)) return null;
    if (['dawn', 'verdict'].includes(g.phase) && (!g.result || !['night', 'vote'].includes(g.result.type))) return null;
    return g;
  } catch { return null; }
}
