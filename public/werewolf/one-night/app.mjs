import { ROLES, NIGHT_ORDER, presetDeck, createGame, currentPlayer, actionSpec, advanceDeal, beginNight, submitChoice, beginReports, advanceReport, beginVote, castVote, restoreGame } from './engine.mjs';

const $ = s => document.querySelector(s), app = $('#app'), modal = $('#modal');
const KEY = 'moonfall.one-night.game.v1', SETUP_KEY = 'moonfall.one-night.setup.v1';
let storageOK = true;
function read(key) { try { return localStorage.getItem(key); } catch { storageOK = false; return null; } }
function write(key, value) { try { localStorage.setItem(key, value); } catch { storageOK = false; } }
let game = restoreGame(read(KEY)), resumeGate = !!game;
let draft = { names: ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'], preset: 'starter', minutes: 5, deck: presetDeck(5) };
try { const saved = JSON.parse(read(SETUP_KEY)); if (saved && Array.isArray(saved.names) && saved.names.length >= 3 && saved.names.length <= 10 && saved.names.every(n => typeof n === 'string') && Array.isArray(saved.deck) && saved.deck.every(r => ROLES[r])) draft = { ...draft, ...saved }; } catch { /* Use the default village. */ }
let privateOpen = false, selected = [], seerMode = 'players', error = '', toastTimer;
const paths = {
  wolf: '<path d="m4 4 6 4h4l6-4-1 10-7 7-7-7Z"/><path d="m7 11 3 2m7-2-3 2m-4 4h4l-2 2Z"/>',
  moon: '<path d="M20.8 13.1A9 9 0 0 1 10.9 3.2 9 9 0 1 0 20.8 13.1Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v12h14V9m-10 12v-8h6v8"/>',
  swap: '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
  shuffle: '<path d="M3 5h3l12 14h3m-4-4 4 4-4 3M3 19h3L18 5h3m-4-3 4 3-4 4"/>',
  cup: '<path d="M5 3h12v13a5 5 0 0 1-10 0V3m10 2h3v6h-3M7 21h10"/>',
  mask: '<path d="M3 5q9 5 18 0v8q-9 14-18 0Z"/><path d="m6 11 3 1m9-1-3 1m-6 5q3-3 6 0"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v2"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>',
  leaf: '<path d="M20 3C9 2 3 8 5 15s16 8 15-12Z"/><path d="m3 22 12-12m-7 7v-5m4 1h5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L20 5"/>',
  vote: '<path d="m9 3 8 3-4 10-8-3Zm-5 9-2 3v6h20v-6l-3-3m-17 3h6m7 0h7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.moon}</svg>`; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function button(text, action, cls = 'primary full', attrs = '') { return `<button class="button ${cls}" data-action="${action}" ${attrs}>${text}</button>`; }
function save() { if (game) write(KEY, JSON.stringify(game)); write(SETUP_KEY, JSON.stringify(draft)); }
function notify(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500); }
function hide() { privateOpen = false; selected = []; seerMode = 'players'; }
function changed(scroll = true) { save(); render(); if (scroll) { window.scrollTo({ top: 0, behavior: 'instant' }); app.focus({ preventScroll: true }); } }
function person(id) { return esc(game.players.find(p => p.id === id).name); }
function roleName(key) { return ROLES[key].name; }
function counts(deck) { return Object.fromEntries(Object.keys(ROLES).map(k => [k, deck.filter(r => r === k).length])); }
function deckChips(deck) { return `<div class="deck-summary">${Object.entries(counts(deck)).filter(([, n]) => n).map(([r, n]) => `<span title="${esc(ROLES[r].description)}">${icon(ROLES[r].icon)}${ROLES[r].name}<b>×${n}</b></span>`).join('')}</div>`; }
function centreCards() { return `<div class="centre-display" aria-label="Three hidden centre cards">${['I', 'II', 'III'].map(n => `<div class="centre-card"><span>◒</span><b>${n}</b></div>`).join('')}</div>`; }
function hero() { return `<section class="intro one-intro"><div class="eyebrow"><span class="tiny-dot"></span> ULTIMATE ONE NIGHT</div><h1>One night.<br>Many <em>alibis.</em></h1><p class="intro-copy">Your role was a secret.<br>Now it might not even be yours.</p><div class="centre-hero">${centreCards()}<div class="centre-orbit" aria-hidden="true"></div></div><div class="game-facts"><span>3–10 players</span><span>~10 minutes</span><span>One phone</span></div><p class="in-person">Three centre cards. Secret swaps. One final vote.<br>Play together in the same room; everyone stays in.</p><a class="classic-return" href="/werewolf/">← Looking for Classic Werewolf?</a></section>`; }
function renderSetup() {
  const needed = draft.names.length + 3, total = draft.deck.length, cardCounts = counts(draft.deck);
  app.innerHTML = `<div class="setup-layout">${hero()}<section class="setup-panel one-setup"><div class="one-steps"><span class="active">01 Gather</span><span>02 One night</span><span>03 One vote</span></div><div class="panel-heading"><div><p class="eyebrow">THE USUAL SUSPECTS</p><h2>Who's staying up?</h2></div><span class="count-badge">${draft.names.length}</span></div><p class="muted small">Add names in passing order. No moderator needed.</p><div class="player-inputs">${draft.names.map((n, i) => `<div class="player-input"><span class="input-number">${String(i + 1).padStart(2, '0')}</span><input data-name="${i}" aria-label="Player ${i + 1} name" value="${esc(n)}" maxlength="24" autocomplete="off"><button class="remove-button" data-action="remove" data-index="${i}" aria-label="Remove player ${i + 1}" ${draft.names.length <= 3 ? 'disabled' : ''}>${icon('close')}</button></div>`).join('')}</div><button class="add-player" data-action="add" ${draft.names.length >= 10 ? 'disabled' : ''}><span>＋</span>Add player<span class="muted">${draft.names.length}/10</span></button><div class="divider"></div><div class="section-label"><h3>Choose the deck</h3><span class="small ${total === needed ? 'safe' : 'error'}">${total}/${needed} cards</span></div><div class="preset-tabs" aria-label="Deck preset"><button class="${draft.preset === 'starter' ? 'active' : ''}" data-preset="starter">First night</button><button class="${draft.preset === 'twists' ? 'active' : ''}" data-preset="twists">Twists & turns</button><button class="${draft.preset === 'custom' ? 'active' : ''}" data-preset="custom">Custom</button></div>${draft.preset === 'custom' ? `<div class="custom-deck">${Object.entries(ROLES).map(([key, r]) => `<div class="custom-role"><span class="custom-role-name">${icon(r.icon)}<span>${r.name}<small>${r.team}</small></span></span><div class="stepper"><button data-role="${key}" data-delta="-1" aria-label="Remove ${r.name}" ${cardCounts[key] === 0 ? 'disabled' : ''}>−</button><b>${cardCounts[key]}</b><button data-role="${key}" data-delta="1" aria-label="Add ${r.name}" ${cardCounts[key] >= r.max ? 'disabled' : ''}>＋</button></div></div>`).join('')}</div>` : deckChips(draft.deck)}<p class="deck-hint muted small">${draft.names.length} player cards + 3 face-down centre cards.<br>${draft.preset === 'custom' ? 'Masons come as a pair. Doppelgänger and expansion roles are not included.' : draft.preset === 'starter' ? 'Start here to learn the bluffing and swapping.' : 'More powers, more swaps, more to piece together.'}</p><label class="setting-row timer-setting">Discussion timer<select id="minutes" aria-label="Discussion timer">${[0, 3, 5, 7].map(n => `<option value="${n}" ${draft.minutes === n ? 'selected' : ''}>${n ? `${n} minutes` : 'No timer'}</option>`).join('')}</select></label><p id="setup-error" class="error" role="alert">${esc(error)}</p>${button(`Deal ${needed} secret cards ${icon('arrow')}`, 'start', 'primary full', total !== needed ? 'disabled' : '')}<p class="privacy-note">${icon('lock')} Classic games and saves stay separate.</p></section></div>`;
}
function label() { return ({ deal: 'Secret roles', night_intro: 'One night', night: 'Night choices', reports_intro: 'Night resolved', reports: 'Private reports', day: 'The discussion', vote: 'The final vote', over: 'The reveal' })[game.phase]; }
function progress(text) { return `<div class="turn-progress"><span class="eyebrow">${text}</span><span class="small muted">${game.turn + 1} / ${game.players.length}</span><div class="progress-track"><span style="width:${(game.turn + 1) / game.players.length * 100}%"></span></div></div>`; }
function curtain(text) { const p = currentPlayer(game); return `<section class="play-card curtain">${progress(text)}<div class="orb">${icon('lock')}</div><p class="eyebrow">PASS THE PHONE TO</p><h1 class="player-title">${esc(p.name)}</h1><p class="muted">Everyone else, look away.<br>This part is just for you.</p>${button(`I'm ${esc(p.name)} ${icon('arrow')}`, 'reveal')}<p class="privacy-note">${icon('eye')} Open only when you have the phone.</p></section>`; }
function renderDeal() { if (!privateOpen) return curtain('YOUR STARTING ROLE'); const p = currentPlayer(game), r = ROLES[p.originalRole]; return `<section class="play-card role-reveal ${p.originalRole}">${progress('FOR YOUR EYES ONLY')}<p class="eyebrow">${esc(p.name)}, YOU START AS THE</p><div class="role-emblem">${icon(r.icon)}</div><h1>${r.name}</h1><span class="team-pill">${r.team}</span><p class="role-description">${r.description}</p><div class="callout"><p>Remember this role. Someone may move your card tonight without you knowing.</p></div>${button(`Hide & pass ${icon('arrow')}`, 'deal-next')}</section>`; }
function renderNightIntro() { return `<section class="play-card chapter-card"><div class="orb large">${icon('moon')}</div><p class="eyebrow">ONE NIGHT · NO ELIMINATIONS</p><h1>Let the<br>secrets move.</h1><p class="muted">First, everyone chooses privately.<br>Then, everyone reads their night report.</p><div class="callout"><p>Choices resolve in the correct role order, regardless of where you sit. Don’t discuss anything until everyone has read their report.</p></div>${button(`Choose in secret ${icon('arrow')}`, 'night-start')}<p class="privacy-note">Take a similar amount of time on every turn.</p></section>`; }
function targetGrid(kind, max) {
  const p = currentPlayer(game), options = kind === 'centre' ? [0, 1, 2].map(id => ({ id, name: `Centre ${['I', 'II', 'III'][id]}` })) : game.players.filter(t => t.id !== p.id);
  return `<div class="selection-hint">Choose ${max}${max === 2 ? ' different cards' : ' target'} <span>${selected.length}/${max}</span></div><div class="target-grid ${kind === 'centre' ? 'centre-targets' : ''}" role="group" aria-label="Choose ${kind === 'centre' ? 'centre cards' : 'players'}">${options.map(t => `<button class="target ${selected.includes(t.id) ? 'selected' : ''}" data-pick="${t.id}" aria-pressed="${selected.includes(t.id)}"><span class="avatar avatar-${t.id % 5}">${kind === 'centre' ? '◒' : esc(t.name.charAt(0).toUpperCase())}</span><span>${esc(t.name)}</span><span class="target-check">${icon('check')}</span></button>`).join('')}</div>`;
}
function renderNight() {
  if (!privateOpen) return curtain('PRIVATE NIGHT CHOICE');
  const p = currentPlayer(game), r = ROLES[p.originalRole], spec = actionSpec(game);
  const titles = { wolf: spec.type === 'none' ? 'You have company.' : 'A lone wolf’s advantage.', minion: 'An ally in the shadows.', mason: 'Someone to trust. For now.', seer: 'Where will you look?', robber: 'Whose card will you take?', troublemaker: 'Mix up their stories.', drunk: 'A change you won’t remember.', insomniac: 'You will wake up last.', hunter: 'Make your vote count.', tanner: 'Make yourself suspicious.', villager: 'Keep your story straight.' };
  let kind = spec.type === 'seer' ? seerMode : spec.type;
  const required = spec.type === 'seer' ? kind === 'centre' ? 2 : 1 : spec.count;
  let action = spec.type === 'seer' ? `<div class="preset-tabs seer-tabs"><button class="${seerMode === 'players' ? 'active' : ''}" data-seer="players">One player</button><button class="${seerMode === 'centre' ? 'active' : ''}" data-seer="centre">Two centre cards</button></div>` : '';
  if (spec.type === 'none') action += `<div class="callout"><p>${['wolf', 'minion', 'mason', 'insomniac'].includes(p.originalRole) ? 'Your night report will show what you learn after everyone has chosen.' : 'No night action. Take a moment, then pass the phone.'}</p></div>${button(`Rest & hide ${icon('arrow')}`, 'night-rest')}`;
  else action += `${targetGrid(kind, required)}${button(`Save choice & hide ${icon('arrow')}`, 'night-confirm', 'primary full', selected.length === required ? '' : 'disabled')}${spec.optional ? button('Skip my ability tonight', 'night-skip', 'ghost full') : ''}`;
  return `<section class="play-card action-card ${p.originalRole}">${progress(`${esc(p.name)} · ${r.name}`)}<div class="action-icon">${icon(r.icon)}</div><h1>${titles[p.originalRole]}</h1><p class="muted">${r.description}</p>${action}<p class="privacy-note">${icon('lock')} Nobody sees your selection.</p></section>`;
}
function reportHTML(info) {
  if (info.type === 'wolves' || info.type === 'masons') return `<div class="report-item"><span class="eyebrow">${info.type === 'wolves' ? 'STARTING WEREWOLVES' : 'THE OTHER STARTING MASON'}</span><p>${info.ids.length ? info.ids.map(person).join(', ') : info.type === 'masons' ? 'The other Mason started in the centre.' : currentPlayer(game).originalRole === 'wolf' ? 'You were the only starting Werewolf.' : 'All Werewolves started in the centre.'}</p><small>These are starting identities. Cards may have moved later.</small></div>`;
  if (info.type === 'view') return info.cards.map(c => `<div class="report-item"><span class="eyebrow">${info.location === 'centre' ? `CENTRE ${['I', 'II', 'III'][c.id]}` : person(c.id)} · WHEN YOU LOOKED</span><p class="report-role">${icon(ROLES[c.role].icon)}${roleName(c.role)}</p><small>This was before the Robber, Troublemaker and Drunk acted.</small></div>`).join('');
  if (info.type === 'robbed') return `<div class="report-item"><span class="eyebrow">YOU ROBBED ${person(info.target)}</span><p class="report-role">${icon(ROLES[info.role].icon)}${roleName(info.role)}</p><small>This was your card immediately after robbing. Later swaps may have changed it.</small></div>`;
  if (info.type === 'swapped') return `<div class="report-item"><span class="eyebrow">YOU SWAPPED</span><p>${info.ids.map(person).join(' ↔ ')}</p><small>You did not see either card.</small></div>`;
  if (info.type === 'drank') return `<div class="report-item"><span class="eyebrow">YOU TOOK CENTRE ${['I', 'II', 'III'][info.centre]}</span><p>Your new card is a mystery.</p><small>You do not get to look at it. Your final card determines your team.</small></div>`;
  if (info.type === 'final') return `<div class="report-item"><span class="eyebrow">YOUR CARD AFTER ALL SWAPS</span><p class="report-role">${icon(ROLES[info.role].icon)}${roleName(info.role)}</p><small>Your final team is ${ROLES[info.role].team}. You do not perform another night action.</small></div>`;
  return '<div class="report-item"><p>You chose not to use your optional ability.</p></div>';
}
function renderReportsIntro() { return `<section class="play-card chapter-card"><div class="orb large">${icon('swap')}</div><p class="eyebrow">THE NIGHT HAS RESOLVED</p><h1>Same faces.<br>Different secrets.</h1><p class="muted">One more private pass.<br>Read only the information your role learned.</p><div class="callout"><p>The Seer looked before any swaps. The Robber acted before the Troublemaker. The Drunk swapped next. The Insomniac checked last.</p></div>${button(`Read the night reports ${icon('arrow')}`, 'reports-start')}</section>`; }
function renderReports() {
  if (!privateOpen) return curtain('YOUR NIGHT REPORT');
  const p = currentPlayer(game), reports = game.reports[p.id];
  return `<section class="play-card action-card">${progress(`${esc(p.name)} · PRIVATE REPORT`)}<div class="action-icon">${icon('eye')}</div><h1>What you<br>learned tonight.</h1><p class="muted">You started as the <b>${roleName(p.originalRole)}</b>.</p><div class="report-list">${reports.length ? reports.map(reportHTML).join('') : '<div class="report-item"><p>You have no extra information tonight.</p><small>Your card may still have changed. You do not get to check it.</small></div>'}</div><p class="small muted report-reminder">Keep this in mind. Only the Insomniac gets to see their final card; everyone else must piece together later swaps.</p>${button(`Hide & ${game.turn === game.players.length - 1 ? 'begin the discussion' : 'pass'} ${icon('arrow')}`, 'report-next')}</section>`;
}
function remaining() { if (!game?.clock) return 0; return Math.max(0, game.clock.remaining !== null ? game.clock.remaining : game.clock.end - Date.now()); }
function timeText() { const s = Math.ceil(remaining() / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function renderDay() { return `<div class="day-layout"><section class="play-card discussion-card"><p class="eyebrow">ONE DISCUSSION · EVERYONE IS STILL IN</p><h1>Who are you<br><em>now?</em></h1><p class="muted">Share clues. Bluff. Track the swaps.<br>You win with your final card, even if you don’t know what it is.</p>${game.clock ? `<div class="timer-block"><span id="timer" class="timer" role="timer" aria-label="Discussion time remaining">${timeText()}</span><span id="timer-label" class="eyebrow">DISCUSSION TIME</span><div class="timer-tools"><button class="text-button" data-action="timer-toggle">${game.clock.remaining !== null ? 'Resume' : 'Pause'}</button><span>·</span><button class="text-button" data-action="timer-reset">Reset</button></div></div>` : '<div class="callout">Discuss until everyone is ready to vote.</div>'}<div class="discussion-prompt"><span class="eyebrow">START WITH THIS</span><p>“Did anyone move my card?”</p></div>${button(`Commit to the final vote ${icon('vote')}`, 'vote-start')}<p class="privacy-note">No return to discussion after voting starts.</p></section><section class="village-panel"><div class="section-label"><h3>The possible roles</h3><span class="small muted">${game.deck.length} cards</span></div>${deckChips(game.deck)}${centreCards()}<p class="centre-caption muted small">Three cards stayed in the centre.<br>Every Werewolf could be there.</p><div class="one-reminder"><h3>One vote can change everything.</h3><p class="muted small">All players tied for most votes die if they have 2 or more votes. If everyone gets exactly one vote, nobody dies.</p><p class="muted small">To choose nobody, coordinate a circle vote. Everyone must vote for someone else.</p></div></section></div>`; }
function renderVote() { if (!privateOpen) return curtain('YOUR FINAL BALLOT'); const p = currentPlayer(game); return `<section class="play-card action-card">${progress(`${esc(p.name)} · SECRET BALLOT`)}<div class="action-icon">${icon('vote')}</div><h1>One choice.<br>No take-backs.</h1><p class="muted">Vote for one other player. Your vote stays hidden until everyone has voted.</p>${targetGrid('players', 1)}${button(`Cast vote & hide ${icon('arrow')}`, 'vote-confirm', 'primary full', selected.length === 1 ? '' : 'disabled')}<p class="privacy-note">${icon('lock')} No roles are shown during voting.</p></section>`; }
function describeLog(log) {
  const name = person(log.actor), ids = log.targets.map(person);
  if (log.kind === 'skip') return `${name} ${['wolf', 'minion', 'mason', 'insomniac'].includes(log.role) ? `used the ${roleName(log.role)} information ability` : 'skipped their optional action'}.`;
  if (log.role === 'wolf') return `${name} looked at centre ${['I', 'II', 'III'][log.targets[0]]}.`;
  if (log.role === 'seer') return `${name} viewed ${log.kind === 'centre' ? log.targets.map(i => `centre ${['I', 'II', 'III'][i]}`).join(' and ') : ids.join(', ')}.`;
  if (log.role === 'robber') return `${name} swapped with ${ids[0]} and saw ${roleName(log.result)}.`;
  if (log.role === 'troublemaker') return `${name} swapped ${ids[0]} and ${ids[1]}.`;
  if (log.role === 'drunk') return `${name} exchanged their card with centre ${['I', 'II', 'III'][log.targets[0]]} without looking.`;
  return `${name} checked their final card.`;
}
function renderOver() {
  const out = game.outcome, title = out.winningTeams.length ? `${out.winningTeams.join(' + ')}<br>${out.winningTeams.length > 1 ? 'win together.' : 'wins the night.'}` : 'No one<br>wins this time.';
  const deathText = out.deaths.length ? `${out.deaths.map(person).join(', ')} ${out.deaths.length > 1 ? 'were' : 'was'} eliminated.` : 'No one received more than one vote. Nobody died.';
  return `<section class="ending"><div class="ending-header"><div class="orb large">${icon(out.winningTeams.includes('Pack') ? 'wolf' : 'sun')}</div><p class="eyebrow">ONE NIGHT · THE FULL STORY</p><h1>${title}</h1><p class="muted">${deathText}${out.hunterTargets.length ? `<br>The Hunter took ${out.hunterTargets.map(person).join(', ')} with them.` : ''}</p><p class="winner-names">${out.winners.length ? `Winning players: ${out.winners.map(person).join(', ')}` : 'A new night is a chance for a better alibi.'}</p></div><div class="result-table-wrap"><table class="result-table"><caption>Starting cards, final cards and every vote</caption><thead><tr><th>Player</th><th>Started as</th><th>Finished as</th><th>Voted for</th><th>Result</th></tr></thead><tbody>${game.players.map(p => `<tr class="${out.winners.includes(p.id) ? 'won' : ''}"><th scope="row">${esc(p.name)}</th><td>${roleName(p.originalRole)}</td><td class="${p.originalRole !== p.role ? 'card-changed' : ''}">${roleName(p.role)}${p.originalRole !== p.role ? ' ↔' : ''}</td><td>${person(game.votes[p.id])}<small>${out.tally[p.id]} ${out.tally[p.id] === 1 ? 'vote' : 'votes'} received</small></td><td>${out.winners.includes(p.id) ? 'Won' : 'Lost'}<small>${out.deaths.includes(p.id) ? 'Eliminated' : 'Survived'}</small></td></tr>`).join('')}</tbody></table></div><div class="ending-body"><section><h3>The three centre cards</h3><div class="revealed-centre">${game.centre.map((r, i) => `<div><span class="eyebrow">CENTRE ${['I', 'II', 'III'][i]}</span>${icon(ROLES[r].icon)}<b>${roleName(r)}</b><small>Started as ${roleName(game.originalCentre[i])}</small></div>`).join('')}</div></section><section><h3>Night actions, in order</h3><ol class="history">${game.log.map(l => `<li><span>${roleName(l.role)}</span><p>${describeLog(l)}</p></li>`).join('')}</ol></section></div><div class="ending-actions">${button(`Same group, shuffle again ${icon('arrow')}`, 'rematch', 'primary')}${button('Change the setup', 'new', 'ghost')}</div></section>`;
}
function renderResume() { return `<section class="play-card chapter-card resume-one"><div class="orb large">${icon('moon')}</div><p class="eyebrow">YOUR ONE NIGHT IS SAVED</p><h1>Still a few<br>loose threads.</h1><p class="muted">${game.players.length} players · ${label()}<br>Your classic game has a separate save.</p>${button(`Resume One Night ${icon('arrow')}`, 'resume')}${button('Start a fresh One Night game', 'new', 'ghost full')}</section>`; }
function render() {
  $('#privacy').hidden = !game || resumeGate || !['deal', 'night', 'reports', 'vote'].includes(game.phase); $('#privacy').innerHTML = icon('lock');
  if (!game) renderSetup();
  else if (resumeGate) app.innerHTML = `<div class="game-shell">${renderResume()}</div>`;
  else {
    const views = { deal: renderDeal, night_intro: renderNightIntro, night: renderNight, reports_intro: renderReportsIntro, reports: renderReports, day: renderDay, vote: renderVote, over: renderOver };
    app.innerHTML = `<div class="game-shell"><div class="game-topline"><span class="phase-pill">${icon(['day', 'vote', 'over'].includes(game.phase) ? 'sun' : 'moon')}${label()}</span><span class="small muted">ONE NIGHT · ${game.players.length} PLAYERS</span><button data-action="new" class="text-button small">End game</button></div>${views[game.phase]()}</div>`;
  }
  if (!storageOK) app.insertAdjacentHTML('afterbegin', '<p class="storage-warning">Progress cannot be saved in this browser. Keep this tab open.</p>');
}
function openDialog(html) { $('#modal-content').innerHTML = html; if (!modal.open) modal.showModal(); }
function rules() { openDialog(`<div class="modal-heading"><h2 id="modal-title">One night changes everything.</h2><button data-action="close-modal" class="icon-button" aria-label="Close rules">${icon('close')}</button></div><p class="muted">A one-phone variant inspired by One Night Ultimate Werewolf. 3–10 people, together in the same room.</p><ol class="rules-list"><li><b>Deal players + 3 cards.</b> Everyone privately learns a starting role. Three cards are hidden in the centre.</li><li><b>Choose privately, then read reports.</b> Pass once to choose actions. The game resolves them in night order. Pass again to learn only what your original role saw at its own turn. The information may be out of date after later swaps.</li><li><b>Discuss one time.</b> No one dies during the night. Bluff, share clues and work out who holds which role now. Do not show screens or revisit private cards during discussion.</li><li><b>Vote one time.</b> Everyone must vote for another player. The highest vote eliminates all tied leaders if the count is at least two. If nobody has more than one vote, nobody dies. Agree on a circle vote if you want that outcome.</li><li><b>Use final cards to decide winners.</b> The village wins if a Werewolf dies, or if no player is a Werewolf and nobody dies. The pack wins if a Werewolf is present and no Werewolf or Tanner dies. With no Werewolves, a Minion wins if someone else dies and the Tanner does not. The Tanner wins by dying; if a Werewolf also dies, the Tanner and village both win. If the Hunter dies, their vote target also dies.</li></ol><h3>Night order</h3><p class="small muted">${NIGHT_ORDER.map(r => roleName(r)).join(' → ')}</p><div class="rules-roles">${Object.values(ROLES).map(r => `<div>${icon(r.icon)}<p><b>${r.name}</b><span>${r.description}</span></p></div>`).join('')}</div><p class="small muted">Supported: these 11 roles. Doppelgänger and expansion roles are not included. This adaptation collects decisions before showing reports to preserve role order on one phone. Saved games stay on this browser and device.</p><p class="small muted">Original game by Ted Alspach and Akihisa Okui, published by <a href="https://beziergames.com/products/one-night-ultimate-werewolf" target="_blank" rel="noopener noreferrer">Bezier Games</a>. This is an independent fan adaptation with original interface and artwork.</p>${button('Ready for one night', 'close-modal')}`); }
function confirmNew() { if (game?.phase === 'over') return reset(); openDialog(`<p class="eyebrow">A FRESH SHUFFLE?</p><h2 id="modal-title">End this One Night game?</h2><p class="muted">Names and deck settings stay. The current One Night game will end. Your Classic save stays separate.</p><div class="modal-actions">${button('Keep playing', 'close-modal', 'ghost')}${button('End & start fresh', 'confirm-new', 'primary')}</div>`); }
function reset() { modal.close(); game = null; resumeGate = false; hide(); error = ''; try { localStorage.removeItem(KEY); } catch { storageOK = false; } changed(); }
function refreshDeck() { if (draft.preset === 'custom') draft.preset = 'starter'; draft.deck = presetDeck(draft.names.length, draft.preset); error = ''; }
document.addEventListener('click', event => {
  const el = event.target.closest('button'); if (!el || el.disabled) return;
  try {
    if (el.dataset.pick !== undefined) {
      if (!privateOpen) return;
      const id = Number(el.dataset.pick), spec = game.phase === 'vote' ? { type: 'players', count: 1 } : actionSpec(game);
      const max = spec.type === 'seer' ? seerMode === 'centre' ? 2 : 1 : spec.count;
      selected = selected.includes(id) ? selected.filter(n => n !== id) : max === 1 ? [id] : selected.length < max ? [...selected, id] : [...selected.slice(1), id];
      const y = window.scrollY; render(); window.scrollTo({ top: y, behavior: 'instant' }); app.querySelector(`[data-pick="${id}"]`)?.focus({ preventScroll: true }); return;
    }
    if (el.dataset.seer) { seerMode = el.dataset.seer; selected = []; render(); return; }
    if (el.dataset.preset) { draft.preset = el.dataset.preset; if (draft.preset !== 'custom') refreshDeck(); return changed(false); }
    if (el.dataset.role) {
      const r = el.dataset.role, amount = Number(el.dataset.delta) * (r === 'mason' ? 2 : 1), n = draft.deck.filter(k => k === r).length;
      if (n + amount < 0 || n + amount > ROLES[r].max) return;
      if (amount > 0) for (let i = 0; i < amount; i++) draft.deck.push(r);
      else for (let i = 0; i < -amount; i++) draft.deck.splice(draft.deck.indexOf(r), 1);
      error = ''; return changed(false);
    }
    const action = el.dataset.action;
    if (action === 'close-modal') return modal.close();
    if (action === 'new') return confirmNew();
    if (action === 'confirm-new') return reset();
    if (action === 'add') { if (draft.names.length >= 10) return; let n = draft.names.length + 1; while (draft.names.some(t => t.toLowerCase() === `player ${n}`)) n++; draft.names.push(`Player ${n}`); refreshDeck(); changed(false); const input = app.querySelector(`[data-name="${draft.names.length - 1}"]`); input?.focus(); input?.select(); return; }
    if (action === 'remove') { if (draft.names.length <= 3) return; draft.names.splice(Number(el.dataset.index), 1); refreshDeck(); return changed(false); }
    if (action === 'start') { try { game = createGame(draft.names, draft.deck, draft); } catch (e) { error = e.message; $('#setup-error').textContent = error; return; } resumeGate = false; hide(); }
    else if (action === 'resume') { resumeGate = false; hide(); }
    else if (action === 'reveal') privateOpen = true;
    else if (action === 'deal-next') { if (!privateOpen) return; advanceDeal(game); hide(); }
    else if (action === 'night-start') { beginNight(game); hide(); }
    else if (['night-rest', 'night-skip', 'night-confirm'].includes(action)) {
      if (!privateOpen) return;
      const spec = actionSpec(game);
      submitChoice(game, action === 'night-confirm' ? { kind: spec.type === 'seer' ? seerMode : spec.type, targets: selected } : { kind: 'skip', targets: [] }); hide();
    } else if (action === 'reports-start') { beginReports(game); hide(); }
    else if (action === 'report-next') { if (!privateOpen) return; advanceReport(game); hide(); }
    else if (action === 'vote-start') { beginVote(game); hide(); }
    else if (action === 'vote-confirm') { if (!privateOpen || selected.length !== 1) return; castVote(game, selected[0]); hide(); }
    else if (action === 'timer-toggle' && game?.clock) { if (game.clock.remaining === null) game.clock = { end: null, remaining: remaining() }; else game.clock = { end: Date.now() + game.clock.remaining, remaining: null }; return changed(false); }
    else if (action === 'timer-reset' && game?.clock) { game.clock = { end: Date.now() + game.settings.minutes * 60000, remaining: null }; return changed(false); }
    else if (action === 'rematch') { game = createGame(game.players.map(p => p.name), game.deck, game.settings); hide(); }
    else return;
    changed();
  } catch (e) { notify(e.message || 'Please try that again.'); }
});
app.addEventListener('input', event => { if (event.target.dataset.name !== undefined) { draft.names[Number(event.target.dataset.name)] = event.target.value; error = ''; const alert = $('#setup-error'); if (alert) alert.textContent = ''; write(SETUP_KEY, JSON.stringify(draft)); } });
app.addEventListener('change', event => { if (event.target.id === 'minutes') { draft.minutes = Number(event.target.value); save(); } });
$('#rules').addEventListener('click', rules);
$('#privacy').addEventListener('click', () => { hide(); render(); notify('Private information hidden.'); });
document.querySelector('.brand').addEventListener('click', event => { if (game) { event.preventDefault(); confirmNew(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { hide(); save(); render(); } });
window.addEventListener('pagehide', () => { hide(); save(); render(); });
window.addEventListener('pageshow', () => { hide(); render(); });
window.addEventListener('storage', event => { if (event.key === KEY) { game = restoreGame(event.newValue); resumeGate = !!game; hide(); modal.close(); render(); notify('This One Night game changed in another tab.'); } });
setInterval(() => { if (game?.phase !== 'day' || !game.clock || resumeGate) return; const timer = $('#timer'), label = $('#timer-label'); if (timer) { timer.textContent = timeText(); timer.classList.toggle('expired', remaining() <= 0); } if (label) label.textContent = remaining() <= 0 ? 'TIME TO VOTE WHEN YOU’RE READY' : game.clock.remaining !== null ? 'PAUSED' : 'DISCUSSION TIME'; }, 500);
render();
