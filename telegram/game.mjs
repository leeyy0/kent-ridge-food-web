import { ROLES, presetDeck, createGame, actionSpec, advanceDeal, beginNight, previewNightAction, submitConcurrentChoice, finishPrivateNight, beginVote, castConcurrentVote } from '../public/werewolf/one-night/engine.mjs';

export function emptyState() { return { version: 1, rooms: {}, processed: [], outbox: [], sequence: 0, offset: 0 }; }
const html = value => String(value).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const nameOf = (room, id) => html(room.players[id].name);
const roleName = key => ROLES[key].name;
const help = 'One Night Werewolf\n\nIn a group:\n/newgame — open a lobby\n/deck starter or /deck twists — select roles\n/begin — deal roles and start\n/vote — open the final vote\n/status — see progress\n/rematch — play again with the same group\n/cancel — end your game\n\nJoin through the lobby’s private link. Roles, actions and votes stay in your own chat. Only the host can start, change the deck, open voting or cancel.\n\nIn a private chat, /resume restores your current action.';

export function reportsText(room, reports) {
  return reports.map(r => {
    if (r.type === 'wolves') return r.ids.length ? `Starting Werewolves: <b>${r.ids.map(id => nameOf(room, id)).join(', ')}</b>.` : 'No other player started as a Werewolf.';
    if (r.type === 'masons') return r.ids.length ? `The other starting Mason: <b>${r.ids.map(id => nameOf(room, id)).join(', ')}</b>.` : 'The other Mason started in the centre.';
    if (r.type === 'view') return r.cards.map(c => `${r.location === 'centre' ? `Centre ${c.id + 1}` : nameOf(room, c.id)}: <b>${roleName(c.role)}</b> (before swaps).`).join('\n');
    if (r.type === 'robbed') return `You swapped with ${nameOf(room, r.target)} and saw <b>${roleName(r.role)}</b>. A later swap may still move that card.`;
    if (r.type === 'swapped') return `You swapped ${r.ids.map(id => nameOf(room, id)).join(' and ')} without viewing their cards.`;
    if (r.type === 'drank') return `You exchanged your card with centre ${r.centre + 1}. Your new role stays hidden.`;
    if (r.type === 'final') return `Your final card: <b>${roleName(r.role)}</b>. Your team is ${ROLES[r.role].team}.`;
    if (r.type === 'pending') return 'Your final-card check will arrive after all night actions.';
    return 'You skipped your optional action.';
  }).join('\n\n');
}
function button(room, id, action, value = '') {
  const v = room.views[id];
  return [room.code, room.epoch, id, room.game.phase === 'vote' ? 'v' : 'n', v.rev, action, value].join('.');
}
function targetButtons(room, id) {
  const view = room.views[id], spec = actionSpec(room.game, room.game.players[id]);
  const voting = room.game.phase === 'vote';
  const kind = voting ? 'players' : view.kind;
  const needed = voting ? 1 : spec.type === 'seer' ? kind === 'centre' ? 2 : 1 : spec.count;
  const options = kind === 'centre' ? [0, 1, 2].map(id => ({ id, name: `Centre ${id + 1}` })) : room.game.players.filter(p => p.id !== id);
  const rows = [];
  if (!voting && spec.type === 'seer') rows.push([{ text: `${kind === 'players' ? '✓ ' : ''}One player`, callback_data: button(room, id, 'mode', 'players') }, { text: `${kind === 'centre' ? '✓ ' : ''}Two centre cards`, callback_data: button(room, id, 'mode', 'centre') }]);
  for (let i = 0; i < options.length; i += 2) rows.push(options.slice(i, i + 2).map(p => ({ text: `${view.selected.includes(p.id) ? '✓ ' : ''}${p.name}`, callback_data: button(room, id, 'pick', p.id) })));
  if (view.selected.length === needed) rows.push([{ text: voting ? 'Confirm vote' : ['seer', 'wolf', 'robber'].includes(room.game.players[id].originalRole) ? 'See result' : 'Confirm action', callback_data: button(room, id, 'confirm') }]);
  if (!voting && spec.optional) rows.push([{ text: 'Skip action', callback_data: button(room, id, 'skip') }]);
  return { inline_keyboard: rows };
}
function turnText(room, id) {
  if (room.game.phase === 'vote') return '<b>Final vote</b>\nChoose another player, then confirm. Your vote cannot be changed.';
  const p = room.game.players[id];
  const spec = actionSpec(room.game, p);
  return `<b>Your starting role: ${roleName(p.originalRole)}</b>\n\n${html(ROLES[p.originalRole].description)}${spec.type === 'none' ? '' : '\n\nChoose below, then confirm.'}`;
}
function resultText(room) {
  const g = room.game, out = g.outcome;
  const teams = out.winningTeams.length ? `${out.winningTeams.join(' + ')} ${out.winningTeams.length > 1 ? 'win' : 'wins'}` : 'No winning team';
  const deaths = out.deaths.length ? `Eliminated: ${out.deaths.map(id => nameOf(room, id)).join(', ')}.` : 'Everyone received one vote. No one was eliminated.';
  return `<b>${teams}</b>\n${deaths}${out.hunterTargets.length ? `\nHunter’s target: ${out.hunterTargets.map(id => nameOf(room, id)).join(', ')}.` : ''}\n\n${g.players.map(p => `${out.winners.includes(p.id) ? '🏆 ' : ''}<b>${html(p.name)}</b>: ${roleName(p.originalRole)} → ${roleName(p.role)}\nVoted for ${nameOf(room, g.votes[p.id])} · received ${out.tally[p.id]} vote(s)`).join('\n\n')}\n\nCentre: ${g.centre.map(roleName).join(', ')}\n\nHost: /rematch for another game.`;
}

// Pure update reducer: no Telegram calls and no credentials. Its output is
// persisted atomically with an outbox before any messages are delivered.
export function reduceUpdate(state, update, options = {}) {
  const username = options.username;
  if (!/^[A-Za-z0-9_]{5,32}$/.test(username || '')) throw new Error('Configure TELEGRAM_BOT_USERNAME.');
  if (!Number.isSafeInteger(update.update_id)) throw new Error('Invalid Telegram update.');
  if (state.processed.includes(update.update_id)) return state;
  const now = options.now ?? Date.now(), token = options.token ?? (() => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join(''));
  for (const [code, room] of Object.entries(state.rooms)) if (now - room.updatedAt > 48 * 3600000) delete state.rooms[code];
  const effect = (method, params, failure = null) => state.outbox.push({ id: ++state.sequence, method, params, failure, claim: null });
  const send = (chatId, text, markup, privateRoom = null, player = null) => effect('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...(markup ? { reply_markup: markup } : {}), ...(privateRoom ? { protect_content: true } : {}) }, privateRoom ? { chatId: privateRoom.groupId, name: player?.name || 'A player' } : null);
  const privateSend = (room, id, text, markup) => send(room.players[id].chatId, text, markup, room, room.players[id]);
  const groupSend = (room, text, markup) => send(room.groupId, text, markup);
  const refreshView = (room, id) => { room.views[id] = { rev: 0, kind: actionSpec(room.game, room.game.players[id]).type === 'centre' ? 'centre' : 'players', selected: [] }; };
  const completeNight = room => {
    if (room.game.phase !== 'reports_intro') return;
    for (const p of room.game.players) if (p.originalRole === 'insomniac') privateSend(room, p.id, reportsText(room, room.game.reports[p.id].filter(r => r.type === 'final')));
    finishPrivateNight(room.game, now);
    groupSend(room, '<b>Discuss the night</b>\nAll actions are complete. Your final card determines your team. The host can use /vote when everyone is ready.');
  };
  const start = room => {
    room.epoch = token(); room.views = {};
    room.game = createGame(room.players.map(p => p.name), presetDeck(room.players.length, room.preset), { minutes: 5 }, options.random);
    while (room.game.phase === 'deal') advanceDeal(room.game);
    beginNight(room.game); room.phase = 'playing';
    groupSend(room, '<b>Night started</b>\nCheck your private chat for your role and action. No phones to pass.');
    for (const p of room.game.players) {
      refreshView(room, p.id);
      if (actionSpec(room.game, p).type === 'none') {
        const report = submitConcurrentChoice(room.game, p.id, { kind: 'skip', targets: [] });
        privateSend(room, p.id, `${turnText(room, p.id)}${report.length ? `\n\n${reportsText(room, report)}` : '\n\nNo night action. Wait for the discussion.'}`);
      } else privateSend(room, p.id, turnText(room, p.id), targetButtons(room, p.id));
    }
    completeNight(room);
  };
  const callback = update.callback_query;
  if (callback) {
    const ack = { callback_query_id: callback.id }; effect('answerCallbackQuery', ack);
    try {
      const [code, epoch, idText, stage, revText, action, value] = String(callback.data || '').split('.');
      const room = state.rooms[code], id = Number(idText), rev = Number(revText);
      if (!room || room.phase !== 'playing' || room.epoch !== epoch || !room.players[id] || room.players[id].userId !== callback.from?.id || callback.message?.chat?.type !== 'private' || callback.message.chat.id !== room.players[id].chatId) throw new Error('This button is not for your active game.');
      const g = room.game, view = room.views[id];
      if (!['night', 'vote'].includes(g.phase) || stage !== (g.phase === 'vote' ? 'v' : 'n') || view.rev !== rev || Object.hasOwn(g.phase === 'vote' ? g.votes : g.choices, id)) throw new Error('That button has expired. Use /resume for your current turn.');
      const voting = g.phase === 'vote', spec = actionSpec(g, g.players[id]);
      if (action === 'mode') {
        if (voting || spec.type !== 'seer' || !['players', 'centre'].includes(value)) throw new Error('That selection is unavailable.');
        view.kind = value; view.selected = [];
      } else if (action === 'pick') {
        const picked = Number(value), kind = voting ? 'players' : view.kind;
        if (!Number.isInteger(picked) || (kind === 'centre' ? picked < 0 || picked > 2 : !g.players[picked] || picked === id)) throw new Error('Choose a valid target other than yourself.');
        const count = voting ? 1 : spec.type === 'seer' ? kind === 'centre' ? 2 : 1 : spec.count;
        if (!count) throw new Error('Your role has no selection.');
        view.selected = view.selected.includes(picked) ? view.selected.filter(n => n !== picked) : count === 1 ? [picked] : [...view.selected.slice(-(count - 1)), picked];
      } else if (!['confirm', 'skip'].includes(action)) throw new Error('Unknown button. Use /resume.');
      let text = turnText(room, id), markup;
      if (['confirm', 'skip'].includes(action)) {
        if (voting) {
          if (action !== 'confirm' || view.selected.length !== 1) throw new Error('Choose one player and confirm your vote.');
          castConcurrentVote(g, id, view.selected[0]); text = `Your vote for <b>${nameOf(room, view.selected[0])}</b> is confirmed.`;
        } else {
          const report = submitConcurrentChoice(g, id, action === 'skip' ? { kind: 'skip', targets: [] } : { kind: spec.type === 'seer' ? view.kind : spec.type, targets: view.selected });
          text = `<b>Your action is confirmed</b>\n\n${reportsText(room, report) || 'No extra information.'}`;
        }
        view.rev++; markup = { inline_keyboard: [] };
      } else { view.rev++; markup = targetButtons(room, id); }
      effect('editMessageText', { chat_id: room.players[id].chatId, message_id: callback.message.message_id, text, parse_mode: 'HTML', reply_markup: markup }, { chatId: room.groupId, name: room.players[id].name });
      completeNight(room);
      if (g.phase === 'over') { room.phase = 'over'; groupSend(room, resultText(room)); }
      room.updatedAt = now;
    } catch (error) { ack.text = error.message; ack.show_alert = true; }
  } else if (update.message?.text && update.message.from && !update.message.from.is_bot) {
    const message = update.message, user = message.from, chat = message.chat;
    const [raw, ...args] = message.text.trim().split(/\s+/), [command, mention] = raw.split('@');
    if (!command.startsWith('/') || (mention && mention.toLowerCase() !== username.toLowerCase())) return finish();
    const privateChat = chat.type === 'private', group = ['group', 'supergroup'].includes(chat.type);
    let room = Object.values(state.rooms).findLast(r => r.groupId === chat.id && r.phase !== 'cancelled');
    const hostOnly = () => { if (!room || room.hostId !== user.id) throw new Error('Only this game’s host can do that.'); };
    try {
      if (command === '/start' && privateChat && args[0]?.startsWith('join_')) {
        room = state.rooms[args[0].slice(5)];
        if (!room || room.phase !== 'lobby') throw new Error('This lobby has closed. Ask the host for a new game.');
        if (room.players.some(p => p.userId === user.id)) { send(chat.id, 'You have already joined. Wait for the host to use /begin in the group.'); }
        else {
          if (room.players.length >= 10) throw new Error('The lobby is full (10 players).');
          let name = String(user.first_name || user.username || 'Player').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 20).trim() || 'Player';
          const base = name; let suffix = 2;
          while (room.players.some(p => p.name.toLowerCase() === name.toLowerCase())) name = `${base.slice(0, 19)} (${suffix++})`;
          room.players.push({ userId: user.id, chatId: chat.id, name }); room.updatedAt = now;
          send(chat.id, `You joined <b>${html(room.code)}</b>. Your role will arrive here when the host starts.`);
          groupSend(room, `${html(name)} joined · ${room.players.length}/10 players.\n${room.players.length >= 3 ? 'Host: /begin when ready.' : 'At least 3 players are needed.'}`);
        }
      } else if (command === '/newgame' && group) {
        if (room && ['lobby', 'playing'].includes(room.phase)) throw new Error('A game is already open here. Its host can use /cancel first.');
        if (Object.keys(state.rooms).length >= 200) throw new Error('The bot has too many open games. Try again after an older game ends.');
        let code; do { code = token().slice(0, 8); } while (state.rooms[code]);
        room = { code, epoch: token(), hostId: user.id, groupId: chat.id, players: [], preset: args[0] === 'twists' ? 'twists' : 'starter', phase: 'lobby', views: {}, createdAt: now, updatedAt: now };
        state.rooms[code] = room;
        groupSend(room, '<b>One Night lobby</b>\n3–10 players. Tap Join, then press Start in the private chat. The host joins the same way.\n\nHost: /begin once everyone has joined. Use /deck twists for more special roles.', { inline_keyboard: [[{ text: 'Join privately', url: `https://t.me/${username}?start=join_${code}` }]] });
      } else if (command === '/resume' && privateChat) {
        const active = Object.values(state.rooms).filter(r => r.phase === 'playing' && r.players.some(p => p.userId === user.id));
        if (!active.length) throw new Error('No active game. Join through your group’s lobby link.');
        for (const r of active) {
          const id = r.players.findIndex(p => p.userId === user.id), g = r.game;
          if (g.phase === 'night' && !Object.hasOwn(g.choices, id) || g.phase === 'vote' && !Object.hasOwn(g.votes, id)) { r.views[id].rev++; privateSend(r, id, turnText(r, id), targetButtons(r, id)); }
          else if (g.phase === 'night') privateSend(r, id, reportsText(r, g.reports[id]) || 'Your action is confirmed. Wait for the others.');
          else if (g.phase === 'day') privateSend(r, id, `<b>Your starting role: ${roleName(g.players[id].originalRole)}</b>\n\n${reportsText(r, g.reports[id]) || 'No extra information.'}\n\nThe group is discussing. Later swaps may have changed your card unless this was an Insomniac final check.`);
          else privateSend(r, id, 'Your vote is confirmed. Wait for the other ballots.');
        }
      } else if (command === '/begin' && group) {
        hostOnly(); if (room.phase !== 'lobby') throw new Error('This game has already started.');
        if (room.players.length < 3) throw new Error('At least 3 players must join through the private link.');
        start(room);
      } else if (command === '/deck' && group) {
        hostOnly(); if (room.phase !== 'lobby') throw new Error('Change the deck before starting.');
        if (!['starter', 'twists'].includes(args[0])) throw new Error('Use /deck starter or /deck twists.');
        room.preset = args[0]; groupSend(room, `${room.preset === 'starter' ? 'Starter deck' : 'More special roles'} selected.`);
      } else if (command === '/vote' && group) {
        hostOnly(); if (room.game?.phase !== 'day') throw new Error('Wait until all night actions are complete.');
        beginVote(room.game); groupSend(room, '<b>Final vote</b>\nVote privately in your bot chat. Each ballot is final once confirmed.');
        for (const p of room.game.players) { refreshView(room, p.id); privateSend(room, p.id, turnText(room, p.id), targetButtons(room, p.id)); }
      } else if (command === '/cancel' && group) {
        hostOnly(); room.phase = 'cancelled'; delete room.game; room.views = {}; groupSend(room, 'Game ended. Use /newgame to open another lobby.');
      } else if (command === '/rematch' && group) {
        hostOnly(); if (room.phase !== 'over') throw new Error('Finish the current game before a rematch.'); start(room);
      } else if (command === '/status' && group) {
        if (!room) throw new Error('No game here. Use /newgame.');
        const g = room.game;
        groupSend(room, room.phase === 'lobby' ? `Lobby: ${room.players.map(p => html(p.name)).join(', ') || 'no players yet'} (${room.players.length}/10).` : room.phase === 'over' ? 'Game complete. Host: /rematch to play again.' : g.phase === 'night' ? `Night: ${Object.keys(g.choices).length}/${room.players.length} actions complete. Open your private chat or use /resume there.` : g.phase === 'vote' ? `Voting: ${Object.keys(g.votes).length}/${room.players.length} ballots received.` : 'Discussion. Host: /vote when everyone is ready.');
      } else if (['/help', '/start', '/newgame'].includes(command)) send(chat.id, html(help));
    } catch (error) { send(chat.id, html(error.message)); }
  }
  return finish();
  function finish() {
    state.processed.push(update.update_id); state.processed = state.processed.slice(-2000);
    state.offset = Math.max(state.offset, update.update_id + 1);
    return state;
  }
}
