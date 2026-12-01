import { ROLES, createGame, recommendedWolves, living, currentPlayer, roleTargets, advanceDeal, beginNight, inspect, finishNightTurn, beginDay, beginVote, castVote, nextNight, restoreGame } from './engine.mjs';

const $ = s => document.querySelector(s);
const app = $('#app'), modal = $('#modal');
const KEY = 'moonfall.game.v1', DRAFT = 'moonfall.setup.v1';
let storageOK = true;
function read(key) { try { return localStorage.getItem(key); } catch { storageOK = false; return null; } }
function write(key, value) { try { localStorage.setItem(key, value); } catch { storageOK = false; } }
let game = restoreGame(read(KEY)), resumeGate = !!game;
let draft = { names: Array.from({ length: 8 }, (_, i) => `Player ${i + 1}`), wolves: 2, seer: true, doctor: true, reveal: true, minutes: 3 };
try { const saved = JSON.parse(read(DRAFT)); if (saved && Array.isArray(saved.names) && saved.names.length >= 5 && saved.names.length <= 24) draft = { ...draft, ...saved }; } catch { /* Start with defaults. */ }
let privateOpen = false, selected = null, setupError = '', toastTimer;
const icons = {
  moon: '<path d="M20.8 13.1A9 9 0 0 1 10.9 3.2 9 9 0 1 0 20.8 13.1Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  wolf: '<path d="m4 4 6 4h4l6-4-1 10-7 7-7-7Z"/><path d="m7 11 3 2m7-2-3 2m-4 4h4l-2 2Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  leaf: '<path d="M20 3C9 2 3 8 5 15s16 8 15-12Z"/><path d="m3 22 12-12m-7 7v-5m4 1h5"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v12h14V9m-10 12v-8h6v8"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v2"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',
  check: '<path d="m5 12 4 4L20 5"/>',
  vote: '<path d="m9 3 8 3-4 10-8-3Zm-5 9-2 3v6h20v-6l-3-3m-17 3h6m7 0h7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};
function icon(name, cls = '') { return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.moon}</svg>`; }
function esc(text) { return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function btn(label, action, cls = 'primary', extra = '') { return `<button class="button ${cls}" data-action="${action}" ${extra}>${label}</button>`; }
function save() { if (game) write(KEY, JSON.stringify(game)); write(DRAFT, JSON.stringify(draft)); }
function notify(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500); }
function phaseLabel() { return ({ deal: 'Secret roles', night_intro: `Night ${game.round}`, night: `Night ${game.round}`, dawn: `Dawn ${game.round}`, day: `Day ${game.round}`, vote: `Vote ${game.round}`, verdict: `Verdict ${game.round}`, over: 'Game complete' })[game.phase]; }
function steps(active) { return `<div class="steps" aria-label="Game progress">${['Gather', 'Discover', 'Survive'].map((t, i) => `<span class="${i === active ? 'active' : i < active ? 'done' : ''}" ${i === active ? 'aria-current="step"' : ''}><b>${i < active ? '✓' : `0${i + 1}`}</b>${t}</span>`).join('')}</div>`; }
function scenicMoon() {
  return `<svg class="landscape" viewBox="0 0 600 390" aria-hidden="true"><defs><radialGradient id="glow"><stop stop-color="#e49c87" stop-opacity=".12"/><stop offset="1" stop-color="#e49c87" stop-opacity="0"/></radialGradient><linearGradient id="moon-grad" x2=".8" y2="1"><stop stop-color="#f5c8a1"/><stop offset="1" stop-color="#db7d72"/></linearGradient><linearGradient id="hill-grad" x2="0" y2="1"><stop stop-color="#34303d"/><stop offset="1" stop-color="#1a1822"/></linearGradient></defs><circle cx="330" cy="155" r="190" fill="url(#glow)"/><g fill="#c7bfbd"><circle cx="100" cy="66" r="1.5"/><circle cx="181" cy="129" r="1"/><circle cx="455" cy="57" r="1"/><circle cx="496" cy="145" r="1.5"/><circle cx="214" cy="37" r="1"/><path d="m402 104 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z"/></g><circle cx="313" cy="145" r="90" fill="url(#moon-grad)"/><g fill="#ad6b66" opacity=".13"><circle cx="282" cy="121" r="22"/><circle cx="341" cy="176" r="32"/><circle cx="325" cy="90" r="12"/><circle cx="259" cy="161" r="10"/></g><path d="M0 282 82 235l83 23 101-63 90 61 77-28 79 42 88-23v143H0Z" fill="url(#hill-grad)"/><path d="m0 331 115-52 98 43 111-61 136 61 140-47v115H0Z" fill="#211e2a"/><g fill="#13121a"><path d="m59 355 30-40H76l20-34H85l20-42 20 42h-11l20 34h-13l30 40h-39v35h-14v-35Zm363 8 39-55h-16l28-45h-15l27-55 27 55h-15l28 45h-16l39 55h-52v27h-18v-27Zm99 7 24-35h-10l18-30h-9l18-36 18 36h-9l18 30h-10l24 35h-35v20h-12v-20Z"/><path d="m193 360 21-12 8-31 17 17 16-12 1-20 17 19 11 24 25 15-1 11-13 2-18-11-10 8-7 20h-13l3-24-18-4-12 28h-13l8-34-22 13Z"/><path d="M0 378q100-23 198 0t191-1 211-3v16H0Z"/></g></svg>`;
}
function hero() { return `<section class="intro"><div class="eyebrow"><span class="tiny-dot"></span> THE NIGHT IS FULL OF SECRETS</div><h1>Good friends.<br>Bad <em>alibis.</em></h1><p class="intro-copy">A quiet village. A hidden pack.<br>And someone at this table is lying.</p>${scenicMoon()}<div class="game-facts"><span>${icon('people')}5–24 players</span><span>${icon('clock')}15–30 min</span><span>${icon('phone')}One phone</span></div><p class="in-person">Play together in the same room. No moderator needed.</p></section>`; }
function roleChip(role, count) { return `<div class="role-chip ${role}"><span class="role-glyph">${icon(ROLES[role].icon)}</span><span>${ROLES[role].name}${count > 1 ? 's' : ''}</span><b>${count}</b></div>`; }
function renderSetup() {
  const max = Math.floor((draft.names.length - 1) / 2);
  draft.wolves = Math.max(1, Math.min(max, Number(draft.wolves) || 1));
  const villagers = draft.names.length - draft.wolves - Number(draft.seer) - Number(draft.doctor);
  app.innerHTML = `<div class="setup-layout">${hero()}<section class="setup-panel">${steps(0)}<div class="panel-heading"><div><p class="eyebrow">MAKE YOUR CIRCLE</p><h2>Who's in the village?</h2></div><span class="count-badge">${draft.names.length}</span></div><p class="muted small">Use names everyone recognises. Then pass the phone.</p><div class="player-inputs">${draft.names.map((n, i) => `<div class="player-input"><span class="input-number">${String(i + 1).padStart(2, '0')}</span><input data-name="${i}" aria-label="Player ${i + 1} name" value="${esc(n)}" maxlength="24" autocomplete="off" spellcheck="false"><button class="remove-button" data-action="remove" data-index="${i}" aria-label="Remove player ${i + 1}" ${draft.names.length <= 5 ? 'disabled' : ''}>${icon('close')}</button></div>`).join('')}</div><button class="add-player" data-action="add" ${draft.names.length >= 24 ? 'disabled' : ''}><span>＋</span> Add player <span class="muted">${draft.names.length}/24</span></button><div class="divider"></div><div class="section-label"><h3>The cast of characters</h3><span class="small muted">Assigned at random</span></div><div class="role-chips">${roleChip('wolf', draft.wolves)}${draft.seer ? roleChip('seer', 1) : ''}${draft.doctor ? roleChip('doctor', 1) : ''}${roleChip('villager', villagers)}</div><details class="settings"><summary>House rules <span class="muted small">Make it your game</span></summary><div class="settings-body"><div class="setting-row"><span>Werewolves</span><div class="stepper"><button data-action="wolves-down" aria-label="Fewer werewolves" ${draft.wolves <= 1 ? 'disabled' : ''}>−</button><b>${draft.wolves}</b><button data-action="wolves-up" aria-label="More werewolves" ${draft.wolves >= max ? 'disabled' : ''}>＋</button></div></div><label class="setting-row">Include the Seer<input type="checkbox" data-setting="seer" ${draft.seer ? 'checked' : ''}></label><label class="setting-row">Include the Doctor<input type="checkbox" data-setting="doctor" ${draft.doctor ? 'checked' : ''}></label><label class="setting-row">Reveal eliminated roles<input type="checkbox" data-setting="reveal" ${draft.reveal ? 'checked' : ''}></label><label class="setting-row">Discussion timer<select data-setting="minutes">${[0, 2, 3, 5].map(n => `<option value="${n}" ${draft.minutes === n ? 'selected' : ''}>${n ? `${n} minutes` : 'No timer'}</option>`).join('')}</select></label></div></details><p id="setup-error" class="error" role="alert">${esc(setupError)}</p>${btn(`Let the night begin ${icon('arrow')}`, 'start', 'primary full')}<p class="privacy-note">${icon('lock')} Secret roles. Secret votes. Shared suspicion.</p>${!storageOK ? '<p class="error">Progress cannot be saved in this browser. Keep this tab open during the game.</p>' : ''}</section></div>`;
}
function renderResume() { app.innerHTML = `<div class="setup-layout">${hero()}<section class="setup-panel resume-panel">${steps(2)}<div class="orb">${icon('moon')}</div><p class="eyebrow">YOUR VILLAGE IS WAITING</p><h2>Unfinished business.</h2><p class="muted">${game.players.length} players · ${esc(phaseLabel())}<br>Your game is saved on this device.</p>${btn(`Return to the village ${icon('arrow')}`, 'resume', 'primary full')}${btn('Start a new game', 'new', 'ghost full')}</section></div>`; }
function gameHeader() { return `<div class="game-topline"><span class="phase-pill">${icon(['day', 'dawn', 'vote', 'verdict'].includes(game.phase) ? 'sun' : 'moon')}${esc(phaseLabel())}</span><span class="small muted">${living(game).length} of ${game.players.length} alive</span><button data-action="new" class="text-button small">End game</button></div>`; }
function progress(index, total, label) { return `<div class="turn-progress"><span class="eyebrow">${label}</span><span class="small muted">${index + 1} / ${total}</span><div class="progress-track"><span style="width:${(index + 1) / total * 100}%"></span></div></div>`; }
function privateCurtain(player, label, total) { return `<section class="play-card curtain">${progress(game.turn, total, label)}<div class="orb">${icon('lock')}</div><p class="eyebrow">PASS THE PHONE TO</p><h1 class="player-title">${esc(player.name)}</h1><p class="muted">Everyone else, look away.<br>What happens next is just for you.</p>${btn(`I'm ${esc(player.name)} ${icon('arrow')}`, 'reveal', 'primary full')}<p class="privacy-note">${icon('eye')} Only open when you have the phone.</p></section>`; }
function wolfTeam(player) { const teammates = game.players.filter(p => p.role === 'wolf' && p.id !== player.id); return `<div class="secret-note"><b>Your pack</b><p>${teammates.length ? teammates.map(p => `${esc(p.name)}${p.alive ? '' : ' (eliminated)'}`).join(', ') : 'You are the lone wolf.'}</p><span class="small muted">${teammates.length ? 'Your living packmates choose their own targets. A tied hunt means no attack.' : 'Keep your identity hidden.'}</span></div>`; }
function renderDeal() {
  const p = currentPlayer(game), role = ROLES[p.role];
  if (!privateOpen) return privateCurtain(p, 'SECRET ROLE', game.players.length);
  return `<section class="play-card role-reveal ${p.role}">${progress(game.turn, game.players.length, 'FOR YOUR EYES ONLY')}<p class="eyebrow">${esc(p.name)}, YOU ARE THE</p><div class="role-emblem">${icon(role.icon)}</div><h1>${role.name}</h1><span class="team-pill">${role.team}</span><p class="role-description">${role.description}</p>${p.role === 'wolf' ? wolfTeam(p) : ''}${btn(`Hide & ${game.turn === game.players.length - 1 ? 'start the game' : 'pass the phone'} ${icon('arrow')}`, 'deal-next', 'primary full')}<p class="privacy-note">Remember your role. Keep a straight face.</p></section>`;
}
function roster({ all = false } = {}) { return `<div class="roster">${game.players.map(p => `<div class="roster-player ${p.alive ? '' : 'eliminated'}"><span class="avatar avatar-${p.id % 5}">${all || (!p.alive && game.settings.reveal) ? icon(ROLES[p.role].icon) : esc(p.name.charAt(0).toUpperCase())}</span><span><b>${esc(p.name)}</b><small>${all || (!p.alive && game.settings.reveal) ? ROLES[p.role].name : p.alive ? 'In the village' : 'Eliminated'}</small></span><span class="life-dot ${p.alive ? 'alive' : ''}" aria-label="${p.alive ? 'Alive' : 'Eliminated'}"></span></div>`).join('')}</div>`; }
function renderNightIntro() { return `<section class="play-card chapter-card"><div class="orb large">${icon('moon')}</div><p class="eyebrow">NIGHT ${game.round}</p><h1>The village<br>falls asleep.</h1><p class="muted">Keep the screen to yourself on your turn.<br>Every living player gets the phone, even villagers.</p><div class="callout">${icon('phone')}<p>Pass in the same order. Take a moment on every turn to keep your role a secret.</p></div>${btn(`Enter the night ${icon('arrow')}`, 'night-start', 'primary full')}<button data-action="show-village" class="text-button">See the village</button></section>`; }
function targetGrid(targets, { abstain = false } = {}) { return `<div class="target-grid" role="group" aria-label="Choose a player">${targets.map(p => `<button class="target ${selected === p.id ? 'selected' : ''}" data-target="${p.id}" aria-pressed="${selected === p.id}"><span class="avatar avatar-${p.id % 5}">${esc(p.name.charAt(0).toUpperCase())}</span><span>${esc(p.name)}${currentPlayer(game).id === p.id ? '<small>You</small>' : ''}</span><span class="target-check">${icon('check')}</span></button>`).join('')}${abstain ? `<button class="target abstain ${selected === 'skip' ? 'selected' : ''}" data-target="skip" aria-pressed="${selected === 'skip'}"><span class="avatar">—</span><span>Abstain<small>Keep everyone in</small></span><span class="target-check">${icon('check')}</span></button>` : ''}</div>`; }
function renderNight() {
  const p = currentPlayer(game), r = ROLES[p.role];
  if (!privateOpen) return privateCurtain(p, 'PRIVATE NIGHT TURN', living(game).length);
  const seen = p.role === 'seer' && Object.hasOwn(game.actions, p.id);
  const targets = roleTargets(game, p);
  const prompt = { wolf: 'Who will you hunt?', seer: 'Whose secret will you see?', doctor: 'Who will you protect?', villager: 'Stay quiet. Stay curious.' }[p.role];
  const hint = { wolf: 'Choose someone outside your pack. The target with the most pack votes is attacked. A tie means no attack.', seer: 'Choose one living player. Only you will see their allegiance.', doctor: 'Your protection stops tonight’s attack. You can protect yourself, but never the same person on consecutive nights.', villager: 'The village needs your instincts tomorrow. Take a breath before passing the phone.' }[p.role];
  let body;
  if (seen) {
    const target = game.players.find(t => t.id === game.actions[p.id]);
    const isWolf = target.role === 'wolf';
    body = `<div class="vision ${isWolf ? 'danger' : 'safe'}">${icon(isWolf ? 'wolf' : 'home')}<h2>${esc(target.name)}</h2><p>${isWolf ? 'Is a werewolf.' : 'Is part of the village.'}</p><small>This vision is yours to keep. Choose carefully who to trust.</small></div>${btn(`Hide & pass ${icon('arrow')}`, 'night-next', 'primary full')}`;
  } else if (p.role === 'villager') body = `<div class="sleeping-moon">${icon('moon')}<span>Nothing to do tonight.<br>Plenty to say tomorrow.</span></div>${btn(`Rest & pass ${icon('arrow')}`, 'night-next', 'primary full')}`;
  else body = `${p.role === 'wolf' ? wolfTeam(p) : ''}${targetGrid(targets)}${btn(`${p.role === 'seer' ? 'Read their aura' : p.role === 'wolf' ? 'Confirm hunt & hide' : 'Protect & hide'} ${icon(p.role === 'seer' ? 'eye' : 'arrow')}`, p.role === 'seer' ? 'inspect' : 'night-next', 'primary full', selected === null ? 'disabled' : '')}`;
  return `<section class="play-card action-card ${p.role}">${progress(game.turn, living(game).length, `${esc(p.name)} · ${r.name}`)}<div class="action-icon">${icon(r.icon)}</div><h1>${seen ? 'The truth comes to light.' : prompt}</h1>${seen ? '' : `<p class="muted">${hint}</p>`}${body}<p class="privacy-note">${icon('lock')} Your choice stays private.</p></section>`;
}
function renderDawn() {
  const victim = game.result.victimId === null ? null : game.players.find(p => p.id === game.result.victimId);
  return `<section class="play-card chapter-card dawn"><div class="orb large">${icon('sun')}</div><p class="eyebrow">DAWN · DAY ${game.round}</p><h1>${victim ? 'One seat<br>is empty.' : 'Everyone made<br>it through.'}</h1><p class="result-text">${victim ? `<b>${esc(victim.name)}</b> was taken by the pack.${game.settings.reveal ? `<span class="revealed-role">They were the ${ROLES[victim.role].name}.</span>` : ''}` : 'No one was eliminated last night.<br>But the danger hasn’t passed.'}</p>${victim ? '<p class="small muted">Eliminated players watch quietly and keep all secrets.</p>' : ''}${btn(`${game.winner ? 'Reveal the outcome' : 'Gather the village'} ${icon('arrow')}`, 'day-start', 'primary full')}<p class="privacy-note">Everyone can look at the screen now.</p></section>`;
}
function remaining() { if (!game?.clock) return 0; return Math.max(0, game.clock.remaining !== null ? game.clock.remaining : game.clock.end - Date.now()); }
function timeText() { const seconds = Math.ceil(remaining() / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
function renderDay() { return `<div class="day-layout"><section class="play-card discussion-card"><p class="eyebrow">DAY ${game.round} · EVERY VOICE COUNTS</p><h1>Someone has<br>a <em>story.</em></h1><p class="muted">Ask questions. Compare alibis.<br>Who do you trust — and who trusts you?</p>${game.clock ? `<div class="timer-block"><span id="timer" class="timer" role="timer" aria-label="Discussion time remaining">${timeText()}</span><span id="timer-label" class="eyebrow">${remaining() <= 0 ? 'TIME TO MAKE YOUR CASE' : game.clock.remaining !== null ? 'PAUSED' : 'DISCUSSION TIME'}</span><div class="timer-tools"><button data-action="timer-toggle" class="text-button">${game.clock.remaining !== null ? 'Resume' : 'Pause'}</button><span>·</span><button data-action="timer-reset" class="text-button">Reset</button></div></div>` : '<div class="callout">Take the time you need. Start the vote when everyone is ready.</div>'}<div class="discussion-prompt"><span class="eyebrow">BREAK THE SILENCE</span><p>“Who’s being a little too quiet?”</p></div>${btn(`Put it to a vote ${icon('vote')}`, 'vote-start', 'primary full')}<p class="privacy-note">Every living player gets one secret ballot.</p></section><section class="village-panel"><div class="section-label"><h3>The village</h3><span class="small muted">${living(game).length} still standing</span></div>${roster()}</section></div>`; }
function renderVote() { const p = currentPlayer(game); if (!privateOpen) return privateCurtain(p, 'SECRET BALLOT', living(game).length); return `<section class="play-card action-card">${progress(game.turn, living(game).length, `${esc(p.name)}'S BALLOT`)}<div class="action-icon">${icon('vote')}</div><h1>Who do you<br>suspect?</h1><p class="muted">Choose who leaves the village, or abstain.<br>Your vote is final once you confirm.</p>${targetGrid(roleTargets(game, p), { abstain: true })}${btn(`Cast vote & hide ${icon('arrow')}`, 'vote-next', 'primary full', selected === null ? 'disabled' : '')}<p class="privacy-note">${icon('lock')} Individual ballots stay secret.</p></section>`; }
function renderVerdict() { const r = game.result, victim = r.victimId === null ? null : game.players.find(p => p.id === r.victimId); const max = Math.max(1, ...Object.values(r.tally)); return `<section class="play-card chapter-card"><div class="orb">${icon('vote')}</div><p class="eyebrow">THE VILLAGE HAS SPOKEN</p><h1>${victim ? `${esc(victim.name)}<br>leaves the village.` : r.tied ? 'A village<br>divided.' : 'A little<br>mercy.'}</h1><p class="muted">${victim ? game.settings.reveal ? `They were the <b>${ROLES[victim.role].name}</b>.` : 'Their secret leaves with them.' : r.tied ? 'The vote is tied. No one is eliminated.' : 'Abstention won. No one is eliminated.'}</p><div class="tallies">${Object.entries(r.tally).sort((a, b) => b[1] - a[1]).map(([id, count]) => `<div class="tally"><span>${id === 'skip' ? 'Abstain' : esc(game.players.find(p => p.id === Number(id)).name)}</span><div class="tally-track"><i style="width:${count / max * 100}%"></i></div><b>${count}</b></div>`).join('')}</div>${btn(`${game.winner ? 'Reveal the outcome' : 'The next night awaits'} ${icon('arrow')}`, 'next-night', 'primary full')}<p class="privacy-note">${victim ? 'Eliminated players stay silent and keep their secrets.' : 'Trust is getting harder to come by.'}</p></section>`; }
function renderOver() { const wolvesWin = game.winner === 'wolf'; return `<section class="ending"><div class="ending-header"><div class="orb large ${wolvesWin ? 'wolf' : 'safe'}">${icon(wolvesWin ? 'wolf' : 'sun')}</div><p class="eyebrow">AFTER ${game.round} ${game.round === 1 ? 'NIGHT' : 'NIGHTS'}</p><h1>${wolvesWin ? 'The pack<br>takes the village.' : 'The village<br>sees another day.'}</h1><p class="muted">${wolvesWin ? 'The werewolves equal or outnumber the remaining villagers. A well-played deception.' : 'Every werewolf has been found. Trust, for once, paid off.'}</p></div><div class="ending-body"><div><div class="section-label"><h3>No more secrets</h3><span class="small muted">The full cast</span></div>${roster({ all: true })}</div><div class="history-panel"><h3>How the story unfolded</h3><ol class="history">${game.history.map(r => `<li><span>${r.type === 'night' ? '☾ Night' : '☀ Vote'} ${r.round}</span><p>${r.victimId === null ? 'No one was eliminated.' : `${esc(game.players.find(p => p.id === r.victimId).name)} was eliminated.`}</p></li>`).join('')}</ol></div></div><div class="ending-actions">${btn(`Same village, new secrets ${icon('arrow')}`, 'rematch', 'primary')}${btn('Change players', 'new', 'ghost')}</div></section>`; }
function render() {
  const isPrivate = game && !resumeGate && ['deal', 'night', 'vote'].includes(game.phase);
  $('#privacy').hidden = !isPrivate; $('#privacy').innerHTML = icon('lock');
  document.body.dataset.phase = game && !resumeGate ? game.phase : 'setup';
  if (!game) renderSetup();
  else if (resumeGate) renderResume();
  else {
    const views = { deal: renderDeal, night_intro: renderNightIntro, night: renderNight, dawn: renderDawn, day: renderDay, vote: renderVote, verdict: renderVerdict, over: renderOver };
    app.innerHTML = `<div class="game-shell">${gameHeader()}${views[game.phase]()}</div>`;
  }
  if (!storageOK && game && !$('#storage-warning')) app.insertAdjacentHTML('afterbegin', '<p class="storage-warning" id="storage-warning">Progress cannot be saved in this browser. Keep this tab open.</p>');
}
function changed({ scroll = true } = {}) { save(); render(); if (scroll) { window.scrollTo({ top: 0, behavior: 'instant' }); app.focus({ preventScroll: true }); } }
function closePrivate() { privateOpen = false; selected = null; }
function openDialog(html) { $('#modal-content').innerHTML = html; if (!modal.open) modal.showModal(); }
function rules() { openDialog(`<div class="modal-heading"><p class="eyebrow">A QUICK FIELD GUIDE</p><button class="icon-button" data-action="close-modal" aria-label="Close rules">${icon('close')}</button></div><h2>Trust is a dangerous thing.</h2><p class="muted">Moonfall is Werewolf for 5–24 people in the same room. Share one phone; everyone plays.</p><ol class="rules-list"><li><b>Discover your role.</b> Pass the phone in seating order. Read your role privately, hide it, and pass it on. Werewolves learn their packmates.</li><li><b>Survive the night.</b> Every living player gets a private turn. Wolves choose a non-wolf to attack. The Seer checks one person’s allegiance. The Doctor protects one person. Villagers simply rest.</li><li><b>Talk it out.</b> At dawn, any elimination is announced. Discuss your suspicions. You may tell the truth, bluff, or lie about your role.</li><li><b>Make your choice.</b> Every living player casts a secret vote for another player, or abstains. The unique most-voted choice wins. Any tie, including with abstention, means no elimination.</li><li><b>See who’s left.</b> The village wins when all wolves are gone. The pack wins when it equals or outnumbers everyone else. Otherwise, night falls again.</li></ol><div class="rules-roles">${Object.entries(ROLES).map(([key, r]) => `<div>${icon(r.icon)}<p><b>${r.name}</b><span>${r.description}</span></p></div>`).join('')}</div><h3>A few house rules</h3><p class="small muted">Night actions resolve together: a Seer or Doctor still acts if attacked that night. Wolves vote independently; a tied hunt causes no attack. The Doctor can protect themself, but cannot repeat last night’s target. Only the Seer learns whether someone is a wolf, never their exact village role.</p><p class="small muted">Eliminated players stop taking turns and keep quiet. Stay on your own screen, spend a similar amount of time on each turn, and keep the same passing order. Saved games stay in this browser on this device. Share the link to introduce the game; it does not create an online room.</p>${btn('Got it. Trust no one.', 'close-modal', 'primary full')}`); }
function confirmNew() { if (game?.phase === 'over') return reset(); openDialog(`<p class="eyebrow">LEAVE THE VILLAGE?</p><h2>Start a fresh story?</h2><p class="muted">This ends the saved game on this device. Your player names and house rules will stay.</p><div class="modal-actions">${btn('Keep playing', 'close-modal', 'ghost')}${btn('End & start fresh', 'confirm-new', 'primary')}</div>`); }
function reset() { modal.close(); game = null; resumeGate = false; closePrivate(); setupError = ''; try { localStorage.removeItem(KEY); } catch { storageOK = false; } changed(); }
document.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  if (target.hasAttribute('data-target')) {
    selected = target.dataset.target === 'skip' ? 'skip' : Number(target.dataset.target);
    const y = window.scrollY;
    render(); window.scrollTo({ top: y, behavior: 'instant' });
    app.querySelector(`[data-target="${selected}"]`)?.focus({ preventScroll: true });
    return;
  }
  const action = target.dataset.action;
  if (!action) return;
  try {
    if (action === 'close-modal') return modal.close();
    if (action === 'new') return confirmNew();
    if (action === 'confirm-new') return reset();
    if (action === 'show-village') return openDialog(`<div class="modal-heading"><h2>The village</h2><button data-action="close-modal" class="icon-button" aria-label="Close village">${icon('close')}</button></div>${roster()}`);
    if (action === 'add') { if (draft.names.length >= 24) return; let n = draft.names.length + 1; while (draft.names.some(name => name.toLowerCase() === `player ${n}`)) n++; draft.names.push(`Player ${n}`); draft.wolves = recommendedWolves(draft.names.length); changed({ scroll: false }); const input = app.querySelector(`[data-name="${draft.names.length - 1}"]`); input?.focus(); input?.select(); return; }
    if (action === 'remove') { if (draft.names.length <= 5) return; draft.names.splice(Number(target.dataset.index), 1); draft.wolves = recommendedWolves(draft.names.length); changed({ scroll: false }); return; }
    if (action === 'wolves-down' || action === 'wolves-up') { draft.wolves += action === 'wolves-up' ? 1 : -1; changed({ scroll: false }); app.querySelector('.settings')?.setAttribute('open', ''); return; }
    if (action === 'start') {
      try { game = createGame(draft.names, draft); } catch (err) { setupError = err.message; $('#setup-error').textContent = setupError; return; }
      resumeGate = false; closePrivate();
    } else if (action === 'resume') { resumeGate = false; closePrivate(); }
    else if (action === 'reveal') privateOpen = true;
    else if (action === 'deal-next') { if (!privateOpen) return; advanceDeal(game); closePrivate(); }
    else if (action === 'night-start') { beginNight(game); closePrivate(); }
    else if (action === 'inspect') { if (!privateOpen || selected === null) return; inspect(game, selected); selected = null; }
    else if (action === 'night-next') { if (!privateOpen) return; finishNightTurn(game, selected); closePrivate(); }
    else if (action === 'day-start') beginDay(game);
    else if (action === 'vote-start') { beginVote(game); closePrivate(); }
    else if (action === 'vote-next') { if (!privateOpen || selected === null) return; castVote(game, selected); closePrivate(); }
    else if (action === 'next-night') { nextNight(game); closePrivate(); }
    else if (action === 'timer-toggle' && game?.clock) {
      if (game.clock.remaining === null) game.clock = { end: null, remaining: remaining() };
      else game.clock = { end: Date.now() + game.clock.remaining, remaining: null };
      return changed({ scroll: false });
    } else if (action === 'timer-reset' && game?.clock) { game.clock = { end: Date.now() + game.settings.minutes * 60000, remaining: null }; return changed({ scroll: false }); }
    else if (action === 'rematch') { draft = { names: game.players.map(p => p.name), ...game.settings }; game = createGame(draft.names, draft); closePrivate(); }
    else return;
    changed();
  } catch (err) { notify(err.message || 'Something went wrong. Please try again.'); }
});
app.addEventListener('input', event => { if (event.target.hasAttribute('data-name')) { draft.names[Number(event.target.dataset.name)] = event.target.value; setupError = ''; const error = $('#setup-error'); if (error) error.textContent = ''; write(DRAFT, JSON.stringify(draft)); } });
app.addEventListener('change', event => { const key = event.target.dataset.setting; if (!key) return; draft[key] = event.target.type === 'checkbox' ? event.target.checked : Number(event.target.value); changed({ scroll: false }); app.querySelector('.settings')?.setAttribute('open', ''); });
$('#rules').addEventListener('click', rules);
$('#privacy').addEventListener('click', () => { closePrivate(); render(); notify('Private screen hidden.'); });
document.querySelector('.brand').addEventListener('click', event => { if (game) { event.preventDefault(); confirmNew(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { closePrivate(); save(); render(); } });
window.addEventListener('pagehide', () => { closePrivate(); save(); });
window.addEventListener('storage', event => {
  if (event.key !== KEY) return;
  game = restoreGame(event.newValue); resumeGate = !!game; closePrivate(); modal.close(); render();
  notify('The game changed in another tab. Continue here when ready.');
});
setInterval(() => {
  if (game?.phase !== 'day' || !game.clock || resumeGate) return;
  const timer = $('#timer'), label = $('#timer-label');
  if (timer) { timer.textContent = timeText(); timer.classList.toggle('expired', remaining() <= 0); }
  if (label) label.textContent = remaining() <= 0 ? 'TIME TO MAKE YOUR CASE' : game.clock.remaining !== null ? 'PAUSED' : 'DISCUSSION TIME';
}, 500);
render();
