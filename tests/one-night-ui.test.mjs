import test from 'node:test';
import assert from 'node:assert/strict';
import { actionSpec, createGame, createQuickGame } from '../public/werewolf/one-night/engine.mjs';

// Exercise the real application event handlers and rendering without external
// browser dependencies. Layout still needs a browser, which this does not mock.
test('UI plays a complete game, hides private screens, and resumes without leaking roles', async () => {
  const nodes = new Map(), documentHandlers = new Map(), windowHandlers = new Map();
  class Element {
    innerHTML = ''; textContent = ''; hidden = false; open = false; listeners = new Map();
    classList = { add() {}, remove() {}, toggle() {} };
    addEventListener(type, handler) { this.listeners.set(type, handler); }
    querySelector() { return null; }
    insertAdjacentHTML(where, html) { this.innerHTML = where === 'afterbegin' ? html + this.innerHTML : this.innerHTML + html; }
    focus() {} select() {} showModal() { this.open = true; } close() { this.open = false; }
  }
  const element = selector => { if (!nodes.has(selector)) nodes.set(selector, new Element()); return nodes.get(selector); };
  globalThis.document = { querySelector: element, addEventListener: (type, handler) => documentHandlers.set(type, handler), hidden: false };
  globalThis.window = { scrollY: 0, scrollTo() {}, addEventListener: (type, handler) => windowHandlers.set(type, handler) };
  const data = new Map([['moonfall.game.v1', 'classic save stays here']]);
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const originalInterval = globalThis.setInterval; globalThis.setInterval = () => 0;
  const app = element('#app'), state = () => JSON.parse(data.get('moonfall.one-night.game.v1'));
  const click = dataset => {
    if (dataset.action) assert.ok(app.innerHTML.includes(`data-action="${dataset.action}"`) || element('#modal-content').innerHTML.includes(`data-action="${dataset.action}"`), `Rendered action ${dataset.action}`);
    const button = { dataset, disabled: false, closest() { return this; } };
    documentHandlers.get('click')({ target: button });
  };
  try {
    await import('../public/werewolf/one-night/app.mjs?ui-test');
    assert.match(app.innerHTML, /One Night<br><em>Werewolf/); assert.match(app.innerHTML, /Deal 8 cards/);
    click({ action: 'start' });
    assert.equal(state().phase, 'quick'); assert.doesNotMatch(app.innerHTML, /quick-card/);
    click({ action: 'reveal' }); assert.match(app.innerHTML, /quick-card/);
    document.hidden = true; documentHandlers.get('visibilitychange')();
    assert.doesNotMatch(app.innerHTML, /quick-card/); document.hidden = false;
    while (state().phase === 'quick') {
      const spec = actionSpec(state()); click({ action: 'reveal' });
      if (spec.type !== 'none') {
        if (spec.optional) click({ action: 'quick-skip' });
        else { click({ pick: '0' }); click({ action: 'quick-action' }); }
      }
      click({ action: 'quick-next' });
      assert.doesNotMatch(app.innerHTML, /quick-card/);
    }
    assert.equal(state().phase, 'day'); assert.match(app.innerHTML, /Start final vote/);
    assert.doesNotMatch(app.innerHTML, /role-reveal|report-list|result-table/);
    click({ action: 'timer-toggle' }); assert.ok(state().clock.remaining !== null);
    click({ action: 'timer-toggle' }); assert.equal(state().clock.remaining, null);
    click({ action: 'vote-start' });
    while (state().phase === 'vote') {
      const target = (state().turn + 1) % state().players.length;
      click({ action: 'reveal' }); click({ pick: String(target) }); click({ action: 'vote-confirm' });
    }
    assert.equal(state().phase, 'over'); assert.match(app.innerHTML, /result-table/);
    assert.deepEqual(state().outcome.deaths, []); assert.match(app.innerHTML, /Night actions in order/);
    click({ action: 'rematch' }); assert.equal(state().phase, 'quick'); assert.doesNotMatch(app.innerHTML, /result-table|role-reveal/);
    await import('../public/werewolf/one-night/app.mjs?resume-test');
    assert.match(app.innerHTML, /Resume One Night/); assert.doesNotMatch(app.innerHTML, /role-reveal/);
    click({ action: 'resume' }); assert.doesNotMatch(app.innerHTML, /role-reveal/);
    assert.equal(data.get('moonfall.game.v1'), 'classic save stays here');

    // Exercise every choice widget with a known deck, including both Seer
    // modes and the two-target Troublemaker selection.
    const roles = ['seer', 'robber', 'troublemaker', 'drunk', 'insomniac', 'wolf', 'wolf', 'villager'];
    const fixture = createGame(['A', 'B', 'C', 'D', 'E'], roles, {}, () => .999999);
    data.set('moonfall.one-night.game.v1', JSON.stringify(fixture));
    await import('../public/werewolf/one-night/app.mjs?choice-widgets');
    click({ action: 'resume' });
    while (state().phase === 'deal') { click({ action: 'reveal' }); click({ action: 'deal-next' }); }
    click({ action: 'night-start' }); click({ action: 'reveal' });
    click({ pick: '1' }); click({ seer: 'centre' });
    assert.match(app.innerHTML, /Choose 2 centre cards/);
    click({ pick: '0' }); click({ pick: '1' }); click({ action: 'night-confirm' });
    assert.deepEqual(state().choices[0], { kind: 'centre', targets: [0, 1] });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ action: 'night-confirm' });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ pick: '1' }); click({ action: 'night-confirm' });
    assert.deepEqual(state().choices[2], { kind: 'players', targets: [0, 1] });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ action: 'night-confirm' });
    click({ action: 'reveal' }); click({ action: 'night-rest' });
    assert.equal(state().phase, 'reports_intro');
    assert.deepEqual(state().players.map(p => p.role), ['seer', 'robber', 'troublemaker', 'wolf', 'insomniac']);
    click({ action: 'reports-start' }); click({ action: 'reveal' });
    assert.match(app.innerHTML, /CENTRE I · WHEN YOU LOOKED/);
    windowHandlers.get('pagehide')(); assert.doesNotMatch(app.innerHTML, /report-list/);
    windowHandlers.get('pageshow')(); assert.doesNotMatch(app.innerHTML, /report-list/);

    // New games combine role + action + result in one private turn.
    data.set('moonfall.one-night.game.v1', JSON.stringify(createQuickGame(['A', 'B', 'C', 'D', 'E'], roles, {}, () => .999999)));
    await import('../public/werewolf/one-night/app.mjs?quick-widgets');
    click({ action: 'resume' }); click({ action: 'reveal' });
    click({ seer: 'centre' }); click({ pick: '0' }); click({ pick: '1' }); click({ action: 'quick-action' });
    assert.match(app.innerHTML, /CENTRE I · WHEN YOU LOOKED/);
    assert.equal(state().phase, 'quick'); assert.equal(state().turn, 0);
    assert.equal(state().reports[0][0].cards[0].role, 'wolf');
    click({ action: 'quick-next' });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ action: 'quick-action' });
    assert.match(app.innerHTML, /YOU ROBBED A/); assert.match(app.innerHTML, /Seer/);
    click({ action: 'quick-next' });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ pick: '1' }); click({ action: 'quick-action' }); click({ action: 'quick-next' });
    click({ action: 'reveal' }); click({ pick: '0' }); click({ action: 'quick-action' });
    assert.doesNotMatch(app.innerHTML, /YOUR CARD AFTER ALL SWAPS/); click({ action: 'quick-next' });
    click({ action: 'reveal' }); assert.match(app.innerHTML, /after everyone has taken their turn/); click({ action: 'quick-next' });
    assert.equal(state().phase, 'checks');
    while (state().phase === 'checks') {
      const who = state().players[state().turn]; click({ action: 'reveal' });
      if (who.originalRole === 'insomniac') assert.match(app.innerHTML, /YOUR CARD AFTER ALL SWAPS/);
      else assert.doesNotMatch(app.innerHTML, /YOUR CARD AFTER ALL SWAPS/);
      click({ action: 'check-next' });
    }
    assert.equal(state().phase, 'day');
  } finally { globalThis.setInterval = originalInterval; }
});
