export const ROLES = {
  wolf: { name: 'Werewolf', team: 'Pack', icon: 'wolf', max: 2, description: 'Learn who started as the other Werewolves. If you are alone, you may view one centre card. No one is attacked at night.' },
  minion: { name: 'Minion', team: 'Pack', icon: 'mask', max: 1, description: 'Learn who started as a Werewolf. They do not learn who you are. You win with the pack, even if you die. With no final Werewolves, another player must die. A dead Tanner prevents a pack win.' },
  mason: { name: 'Mason', team: 'Village', icon: 'people', max: 2, description: 'Learn who started as the other Mason, if a player has that card. Otherwise, it is in the centre. Both Mason cards must be in the deck.' },
  seer: { name: 'Seer', team: 'Village', icon: 'eye', max: 1, description: 'View one other player’s card or two centre cards before any swaps.' },
  robber: { name: 'Robber', team: 'Village', icon: 'swap', max: 1, description: 'You may swap your card with another player, then view the card you took. Your new card sets your team. You do not use its night ability.' },
  troublemaker: { name: 'Troublemaker', team: 'Village', icon: 'shuffle', max: 1, description: 'You may swap two other players’ cards without viewing them. Choose two different players; you cannot include yourself.' },
  drunk: { name: 'Drunk', team: 'Village', icon: 'cup', max: 1, description: 'Swap your current card with one centre card. This action is required. You do not see your new card, but it sets your team.' },
  insomniac: { name: 'Insomniac', team: 'Village', icon: 'moon', max: 1, description: 'Your report shows your own card after all swaps. That card sets your final role and team.' },
  hunter: { name: 'Hunter', team: 'Village', icon: 'target', max: 1, description: 'No night action. If your final card is the Hunter and you die in the vote, the player you voted for also dies.' },
  tanner: { name: 'Tanner', team: 'Tanner', icon: 'leaf', max: 1, description: 'You win if your final card is the Tanner and you die. A dead Tanner makes the pack lose. The village can also win if a Werewolf dies.' },
  villager: { name: 'Villager', team: 'Village', icon: 'home', max: 3, description: 'No night action. Use the discussion to work out where the Werewolf cards ended up. Your final card sets your team.' },
};
export const NIGHT_ORDER = ['wolf', 'minion', 'mason', 'seer', 'robber', 'troublemaker', 'drunk', 'insomniac'];
const PHASES = ['deal', 'night_intro', 'night', 'reports_intro', 'reports', 'quick', 'checks', 'day', 'vote', 'over'];
export function presetDeck(count, preset = 'starter') {
  if (!Number.isInteger(count) || count < 3 || count > 10) throw new Error('One Night is for 3–10 players.');
  const deck = ['wolf', 'wolf', 'seer', 'robber', 'troublemaker'];
  const extra = preset === 'twists' ? ['drunk', 'insomniac', 'hunter', 'mason', 'mason', 'minion', 'tanner', 'villager'] : ['villager', 'villager', 'villager', 'insomniac', 'drunk', 'hunter', 'minion', 'tanner'];
  for (let i = 0; deck.length < count + 3; i++) deck.push(extra[i]);
  // A Mason pair is indivisible. Use a Hunter if only one slot remains.
  if (deck.filter(r => r === 'mason').length === 1) deck[deck.indexOf('mason')] = 'villager';
  return deck;
}
export function validateDeck(deck, count) {
  if (!Array.isArray(deck) || deck.length !== count + 3) throw new Error(`Choose exactly ${count + 3} cards: one per player, plus three in the centre.`);
  for (const role of deck) if (!ROLES[role]) throw new Error('The deck contains an unsupported role.');
  for (const [key, role] of Object.entries(ROLES)) if (deck.filter(r => r === key).length > role.max) throw new Error(`Use at most ${role.max} ${role.name} card${role.max > 1 ? 's' : ''}.`);
  if (!deck.includes('wolf')) throw new Error('Include at least one Werewolf card.');
  if (deck.filter(r => r === 'mason').length === 1) throw new Error('Use both Mason cards, or neither.');
  if (deck.includes('insomniac') && !deck.some(r => ['robber', 'troublemaker'].includes(r))) throw new Error('The Insomniac needs the Robber or Troublemaker in the deck.');
}
export function createGame(names, deck, settings = {}, random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) {
  if (!Array.isArray(names) || names.length < 3 || names.length > 10) throw new Error('Add between 3 and 10 players.');
  names = names.map(n => String(n).trim());
  if (names.some(n => !n || n.length > 24)) throw new Error('Each name must be between 1 and 24 characters.');
  if (new Set(names.map(n => n.toLocaleLowerCase())).size !== names.length) throw new Error('Give each player a different name.');
  validateDeck(deck, names.length);
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  return { kind: 'one-night', version: 1, phase: 'deal', turn: 0, deck: [...deck], players: names.map((name, id) => ({ id, name, originalRole: shuffled[id], role: shuffled[id] })), originalCentre: shuffled.slice(names.length), centre: shuffled.slice(names.length), choices: {}, reports: {}, log: [], votes: {}, outcome: null, settings: { minutes: [0, 3, 5, 7].includes(Number(settings.minutes)) ? Number(settings.minutes) : 5 }, clock: null };
}
function phase(g, expected) { if (g.phase !== expected) throw new Error('This action is not available right now.'); }
export function currentPlayer(g) { return g.players[g.turn]; }
export function startingPlayers(g, role) { return g.players.filter(p => p.originalRole === role); }
export function advanceDeal(g) { phase(g, 'deal'); if (++g.turn === g.players.length) { g.phase = 'night_intro'; g.turn = 0; } }
export function beginNight(g) { phase(g, 'night_intro'); g.phase = 'night'; g.turn = 0; }
export function actionSpec(g, player = currentPlayer(g)) {
  const role = player.originalRole;
  if (role === 'wolf' && startingPlayers(g, 'wolf').length === 1) return { type: 'centre', count: 1, optional: true };
  if (role === 'seer') return { type: 'seer', optional: true };
  if (role === 'robber') return { type: 'players', count: 1, optional: true };
  if (role === 'troublemaker') return { type: 'players', count: 2, optional: true };
  if (role === 'drunk') return { type: 'centre', count: 1, optional: false };
  return { type: 'none', count: 0, optional: false };
}
export function submitChoice(g, choice) {
  phase(g, 'night');
  const actor = currentPlayer(g);
  g.choices[actor.id] = validateChoice(g, actor, choice);
  if (++g.turn === g.players.length) resolveNight(g);
}
function validateChoice(g, actor, choice) {
  if (!actor) throw new Error('That player is not in this game.');
  const spec = actionSpec(g, actor);
  if (!choice || !Array.isArray(choice.targets)) throw new Error('Choose your night action.');
  if (choice.kind === 'skip') {
    if (!spec.optional && spec.type !== 'none') throw new Error('You must take your night action.');
    if (choice.targets.length) throw new Error('A skipped action has no targets.');
  } else {
    const allowed = spec.type === 'seer' ? ['players', 'centre'] : [spec.type];
    if (!allowed.includes(choice.kind) || spec.type === 'none') throw new Error('That action is not available to your role.');
    const required = spec.type === 'seer' ? choice.kind === 'centre' ? 2 : 1 : spec.count;
    if (choice.targets.length !== required || new Set(choice.targets).size !== required) throw new Error(`Choose ${required} different target${required > 1 ? 's' : ''}.`);
    for (const id of choice.targets) {
      if (!Number.isInteger(id) || (choice.kind === 'centre' ? id < 0 || id > 2 : !g.players.some(p => p.id === id) || id === actor.id)) throw new Error('Choose a valid target other than yourself.');
    }
  }
  return { kind: choice.kind, targets: [...choice.targets] };
}
// In the supported base roles, every observation before the Insomniac is
// independent of later choices: only the Robber starts moving player cards.
// Preview those observations now; commit all swaps in canonical order later.
export function previewNightAction(g, playerId, choice) {
  const p = g.players.find(p => p.id === playerId), reports = [];
  const c = validateChoice(g, p, choice);
  if (['wolf', 'minion', 'mason'].includes(p.originalRole)) {
    const peers = startingPlayers(g, p.originalRole === 'mason' ? 'mason' : 'wolf').filter(t => t.id !== p.id).map(t => t.id);
    reports.push({ type: p.originalRole === 'mason' ? 'masons' : 'wolves', ids: peers });
  }
  if (c.kind === 'skip') {
    if (actionSpec(g, p).optional) reports.push({ type: 'skipped' });
  } else if (['wolf', 'seer'].includes(p.originalRole)) {
    reports.push({ type: 'view', location: c.kind, cards: c.targets.map(id => ({ id, role: c.kind === 'centre' ? g.originalCentre[id] : g.players[id].originalRole })) });
  } else if (p.originalRole === 'robber') reports.push({ type: 'robbed', target: c.targets[0], role: g.players[c.targets[0]].originalRole });
  else if (p.originalRole === 'troublemaker') reports.push({ type: 'swapped', ids: [...c.targets] });
  else if (p.originalRole === 'drunk') reports.push({ type: 'drank', centre: c.targets[0] });
  if (p.originalRole === 'insomniac') reports.push({ type: 'pending' });
  return reports;
}
export function createQuickGame(names, deck, settings = {}, random) {
  const g = createGame(names, deck, settings, random);
  g.phase = 'quick'; g.flow = 'quick';
  return g;
}
function recordChoice(g, actorId, choice) {
  const p = g.players.find(p => p.id === actorId);
  if (Object.hasOwn(g.choices, actorId)) throw new Error('Your night action is already confirmed.');
  const normalised = validateChoice(g, p, choice);
  const report = previewNightAction(g, actorId, normalised);
  g.choices[actorId] = normalised; g.reports[actorId] = report;
  return report;
}
export function recordQuickAction(g, choice) {
  phase(g, 'quick');
  return recordChoice(g, currentPlayer(g).id, choice);
}
function enterDay(g, now = Date.now()) {
  g.phase = 'day'; g.turn = 0;
  g.clock = g.settings.minutes ? { end: now + g.settings.minutes * 60000, remaining: null } : null;
}
export function advanceQuickTurn(g, now = Date.now()) {
  phase(g, 'quick');
  const p = currentPlayer(g);
  if (!Object.hasOwn(g.choices, p.id)) {
    if (actionSpec(g, p).type !== 'none') throw new Error('Confirm or skip your action first.');
    recordChoice(g, p.id, { kind: 'skip', targets: [] });
  }
  if (++g.turn === g.players.length) {
    resolveNight(g);
    // Always use a full check pass if the deck includes an Insomniac, even if
    // that card is in the centre. Otherwise the passing order leaks its holder.
    if (g.deck.includes('insomniac')) { g.phase = 'checks'; g.turn = 0; }
    else enterDay(g, now);
  }
}
export function advanceFinalCheck(g, now = Date.now()) {
  phase(g, 'checks');
  if (++g.turn === g.players.length) enterDay(g, now);
}
export function submitConcurrentChoice(g, actorId, choice) {
  phase(g, 'night');
  const report = recordChoice(g, actorId, choice);
  if (Object.keys(g.choices).length === g.players.length) resolveNight(g);
  return report;
}
export function finishPrivateNight(g, now = Date.now()) {
  phase(g, 'reports_intro'); enterDay(g, now);
}
export function castConcurrentVote(g, actorId, target) {
  phase(g, 'vote');
  if (!g.players.some(p => p.id === actorId) || !Number.isInteger(target) || target === actorId || !g.players.some(p => p.id === target)) throw new Error('Vote for one other player.');
  if (Object.hasOwn(g.votes, actorId)) throw new Error('Your vote is already confirmed.');
  g.votes[actorId] = target;
  if (Object.keys(g.votes).length === g.players.length) { g.outcome = resolveVotes(g.players, g.votes); g.phase = 'over'; g.turn = 0; }
}
function resolveNight(g) {
  const original = g.players.map(p => p.originalRole);
  for (const p of g.players) g.reports[p.id] = [];
  const add = (id, info) => g.reports[id].push(info);
  for (const role of NIGHT_ORDER) for (const p of startingPlayers(g, role)) {
    const choice = g.choices[p.id];
    const log = { actor: p.id, role, kind: choice.kind, targets: [...choice.targets] };
    if (role === 'wolf' || role === 'minion' || role === 'mason') {
      const peers = startingPlayers(g, role === 'mason' ? 'mason' : 'wolf').filter(t => t.id !== p.id).map(t => t.id);
      add(p.id, { type: role === 'mason' ? 'masons' : 'wolves', ids: peers });
    }
    if (choice.kind === 'skip') { if (actionSpec(g, p).optional) add(p.id, { type: 'skipped' }); }
    else if (role === 'wolf') { add(p.id, { type: 'view', location: 'centre', cards: choice.targets.map(id => ({ id, role: g.originalCentre[id] })) }); }
    else if (role === 'seer') { add(p.id, { type: 'view', location: choice.kind, cards: choice.targets.map(id => ({ id, role: choice.kind === 'centre' ? g.originalCentre[id] : original[id] })) }); }
    else if (role === 'robber') {
      const target = g.players[choice.targets[0]];
      [p.role, target.role] = [target.role, p.role];
      add(p.id, { type: 'robbed', target: target.id, role: p.role });
      log.result = p.role;
    } else if (role === 'troublemaker') {
      const [a, b] = choice.targets.map(id => g.players[id]);
      [a.role, b.role] = [b.role, a.role];
      add(p.id, { type: 'swapped', ids: [...choice.targets] });
    } else if (role === 'drunk') {
      const id = choice.targets[0];
      [p.role, g.centre[id]] = [g.centre[id], p.role];
      add(p.id, { type: 'drank', centre: id });
    }
    if (role === 'insomniac') add(p.id, { type: 'final', role: p.role });
    g.log.push(log);
  }
  g.phase = 'reports_intro'; g.turn = 0;
}
export function beginReports(g) { phase(g, 'reports_intro'); g.phase = 'reports'; g.turn = 0; }
export function advanceReport(g, now = Date.now()) {
  phase(g, 'reports');
  if (++g.turn === g.players.length) {
    g.phase = 'day'; g.turn = 0;
    g.clock = g.settings.minutes ? { end: now + g.settings.minutes * 60000, remaining: null } : null;
  }
}
export function beginVote(g) { phase(g, 'day'); g.phase = 'vote'; g.turn = 0; g.clock = null; }
export function castVote(g, target) {
  phase(g, 'vote');
  const actor = currentPlayer(g);
  if (!Number.isInteger(target) || target === actor.id || !g.players.some(p => p.id === target)) throw new Error('Vote for one other player.');
  g.votes[actor.id] = target;
  if (++g.turn === g.players.length) { g.outcome = resolveVotes(g.players, g.votes); g.phase = 'over'; g.turn = 0; }
}
export function resolveVotes(players, votes) {
  if (players.some(p => !Number.isInteger(votes[p.id]) || votes[p.id] === p.id || !players.some(t => t.id === votes[p.id]))) throw new Error('Every player must vote for another player.');
  const tally = Object.fromEntries(players.map(p => [p.id, 0]));
  Object.values(votes).forEach(id => tally[id]++);
  const max = Math.max(...Object.values(tally));
  const votedOut = max > 1 ? players.filter(p => tally[p.id] === max).map(p => p.id) : [];
  const deaths = [...votedOut], hunterTargets = [];
  for (const id of votedOut) if (players.find(p => p.id === id).role === 'hunter') {
    const target = votes[id]; hunterTargets.push(target); if (!deaths.includes(target)) deaths.push(target);
  }
  const dead = players.filter(p => deaths.includes(p.id));
  const hasWolves = players.some(p => p.role === 'wolf');
  const wolfDied = dead.some(p => p.role === 'wolf'), tannerWon = dead.some(p => p.role === 'tanner');
  const villageWon = wolfDied || (!hasWolves && deaths.length === 0);
  const packWon = !tannerWon && (hasWolves ? !wolfDied : players.some(p => p.role === 'minion') && dead.some(p => p.role !== 'minion'));
  const winningTeams = [...(villageWon ? ['Village'] : []), ...(packWon ? ['Pack'] : []), ...(tannerWon ? ['Tanner'] : [])];
  const winners = players.filter(p => (p.role === 'tanner' ? tannerWon : ['wolf', 'minion'].includes(p.role) ? packWon : villageWon)).map(p => p.id);
  return { tally, votedOut, deaths, hunterTargets, winningTeams, winners };
}
export function restoreGame(raw) {
  try {
    const g = JSON.parse(raw);
    if (g?.kind !== 'one-night' || g.version !== 1 || !PHASES.includes(g.phase) || !Array.isArray(g.players) || g.players.length < 3 || g.players.length > 10) return null;
    if (g.players.some((p, i) => p.id !== i || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 24 || !ROLES[p.role] || !ROLES[p.originalRole])) return null;
    validateDeck(g.deck, g.players.length);
    for (const field of ['centre', 'originalCentre']) if (!Array.isArray(g[field]) || g[field].length !== 3 || g[field].some(r => !ROLES[r])) return null;
    if (!Number.isInteger(g.turn) || g.turn < 0 || g.turn >= g.players.length || !g.settings || !g.choices || !g.votes || !g.reports || !Array.isArray(g.log)) return null;
    if (g.phase === 'over' && (!g.outcome || !Array.isArray(g.outcome.deaths) || !Array.isArray(g.outcome.winners))) return null;
    return g;
  } catch { return null; }
}
