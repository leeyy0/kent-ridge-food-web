(() => {
  'use strict';

  const DATA = Array.isArray(window.WORKBOOK) ? window.WORKBOOK : [];
  const byId = new Map(DATA.map(item => [item.id, item]));
  const KEY = window.__IS2108_STATE_KEY__ || 'is2108-workbook-v1';
  const UI_KEY = window.__IS2108_UI_KEY__ || 'is2108-workbook-ui-v1';
  const THEME_KEY = 'is2108-workbook-theme-v1';
  const DEFAULT_SECONDS = 120;

  const TOPICS = {
    'foundations': 'Foundations & AI solutioning',
    'architecture': 'Software architecture',
    'html-css': 'HTML & CSS',
    'git': 'Git & version control',
    'django': 'Django',
    'drf': 'Django REST Framework',
    'flask': 'Flask',
    'openapi': 'Flask + Connexion + OpenAPI',
    'ai-integration': 'AI model integration',
    'ai-assisted': 'AI-assisted software engineering',
    'security': 'Software security',
    'testing': 'Software testing',
  };
  const TOPIC_ORDER = Object.keys(TOPICS);
  const LIBRARY_LABELS = { mcq: 'MCQ drill', mrq: 'MRQ drill', mock: 'Mock paper', past: 'Past paper' };
  const TYPE_LABELS = { mcq: 'MCQ', mrq: 'MRQ', numeric: 'Numeric', structured: 'Structured', r: 'R / practical' };
  const STATUS_LABELS = {
    generated: 'Hard',
    exam: 'Exam-style',
    past: 'Past paper',
    ambiguous: 'Ambiguous',
  };
  const STATUS_ORDER = ['all', 'todo', 'redo', 'done', 'wrong'];

  const cardsEl = document.getElementById('cards');
  const emptyEl = document.getElementById('empty');
  const activeFilter = document.getElementById('activeFilter');
  const searchEl = document.getElementById('search');
  const sidebar = document.getElementById('sidebar');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const sidebarClose = document.getElementById('sidebarClose');
  const navToggle = document.getElementById('navToggle');
  const themeEl = document.getElementById('theme');
  const moreBtn = document.getElementById('moreBtn');
  const toolbarActions = document.getElementById('toolbarActions');
  const toastEl = document.getElementById('toast');
  const historyDialog = document.getElementById('historyDialog');
  const historyList = document.getElementById('historyList');
  const historySearch = document.getElementById('historySearch');
  const importFile = document.getElementById('importFile');

  const timers = new Map();
  const AUTOSTART_KEY = 'is2108-workbook-autostart-v1';
  const autostartInput = document.getElementById('autostartTimer');
  let autostart = false;
  try {
    autostart = localStorage.getItem(AUTOSTART_KEY) === '1';
  } catch (error) {
    // Ignore an unavailable store.
  }
  if (autostartInput) autostartInput.checked = autostart;
  let focusedId = null;
  let focusScheduled = false;
  let pageActive = document.visibilityState === 'visible' && document.hasFocus();
  let toastTimer = null;
  let scrollTimer = null;

  let state = loadState();
  let ui = loadUi();

  function blankState() {
    return { redo: {}, done: {}, notes: {}, open: {}, choices: {}, attempts: {}, selfMarks: {} };
  }

  function loadState() {
    const next = blankState();
    if (window.__IS2108_FORCE_PRESET__ && window.__IS2108_PRESET_STATE__) {
      const preset = window.__IS2108_PRESET_STATE__;
      for (const group of Object.keys(next)) {
        const source = preset[group];
        if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
        for (const [id, value] of Object.entries(source)) {
          if (byId.has(id)) next[group][id] = value;
        }
      }
      return next;
    }
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return next;
      for (const group of Object.keys(next)) {
        if (parsed[group] && typeof parsed[group] === 'object' && !Array.isArray(parsed[group])) {
          for (const [id, value] of Object.entries(parsed[group])) {
            if (byId.has(id)) next[group][id] = value;
          }
        }
      }
    } catch (error) {
      // A corrupt or unavailable store should never stop the workbook loading.
    }
    return next;
  }

  function saveState() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (error) {
      toast('Could not save progress in this browser.');
    }
  }

  function blankUi() {
    return { library: 'all', topic: 'all', status: 'all', query: '', scrollY: 0 };
  }

  function loadUi() {
    const next = blankUi();
    try {
      const parsed = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return next;
      if (['all', 'mcq', 'mrq', 'mock', 'past'].includes(parsed.library)) next.library = parsed.library;
      if (typeof parsed.topic === 'string') next.topic = parsed.topic;
      if (STATUS_ORDER.includes(parsed.status)) next.status = parsed.status;
      if (typeof parsed.query === 'string') next.query = parsed.query;
      if (Number.isFinite(parsed.scrollY)) next.scrollY = parsed.scrollY;
    } catch (error) {
      // Ignore a corrupt UI record.
    }
    return next;
  }

  function saveUi() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch (error) {
      // Non-critical.
    }
  }

  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));

  function topicLabel(topic) {
    if (TOPICS[topic]) return TOPICS[topic];
    return String(topic || 'Other').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function libraryLabel(library) {
    return library === 'all' ? 'All libraries' : (LIBRARY_LABELS[library] || library);
  }

  function statusLabel(status) {
    return status === 'all' ? 'All cards' : ({
      todo: 'Todo', redo: 'Redo', done: 'Done', wrong: 'Wrong / partial',
    }[status] || status);
  }

  function sameSet(left, right) {
    const a = [...left].sort();
    const b = [...right].sort();
    return a.length === b.length && a.every((value, index) => value === b[index]);
  }

  function hasWrong(id) {
    if (['partial', 'missed'].includes(state.selfMarks[id])) return true;
    return (state.attempts[id] || []).some(attempt => attempt && attempt.ok === false);
  }

  function isSolved(item) {
    return !!(item.correct && item.correct.length) && sameSet(state.choices[item.id] || [], item.correct);
  }

  function formatDate(timestamp) {
    try {
      return new Date(timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'Unknown date';
    }
  }

  function formatTimer(seconds) {
    const over = seconds < 0;
    const total = Math.ceil(Math.abs(seconds));
    const minutes = Math.floor(total / 60);
    const rest = String(total % 60).padStart(2, '0');
    return (over ? '+' : '') + minutes + ':' + rest;
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function closeNav() {
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('open');
  }

  function openNav() {
    sidebar.classList.add('open');
    sidebarOverlay.classList.add('open');
  }

  function closeToolbarMenu() {
    toolbarActions.classList.remove('is-open');
    moreBtn.setAttribute('aria-expanded', 'false');
  }

  function saveScroll() {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      ui.scrollY = window.scrollY;
      saveUi();
    }, 120);
  }

  function cardSubtitle(item) {
    const bits = [item.section];
    if (item.marks) bits.push(`${item.marks} mark${item.marks === 1 ? '' : 's'}`);
    bits.push(topicLabel(item.topic));
    return bits.filter(Boolean).join(' · ');
  }

  function statusPill(item) {
    return `<span class="pill status-${esc(item.status)}">${esc(STATUS_LABELS[item.status] || item.status)}</span>`;
  }

  function optionsMarkup(item) {
    if (!['mcq', 'mrq', 'numeric'].includes(item.type) || !item.options.length) return '';
    return `<div class="options" data-options>${item.options.map(option => `
      <button class="option" type="button" data-action="option" data-option="${esc(option.id)}" aria-pressed="false">
        <span class="letter">${esc(option.id)}</span>
        <span class="option-body">${option.html}</span>
      </button>`).join('')}</div>`;
  }

  function quizBarMarkup(item) {
    if (item.type === 'mcq' || item.type === 'mrq') {
      const hasKey = item.correct && item.correct.length;
      return `<div class="quiz-bar">
        <span class="quiz-prompt">${item.type === 'mrq' ? 'Select all that apply — all-or-nothing' : 'Select one answer'}</span>
        ${item.type === 'mrq' && hasKey ? '<button class="text-btn" type="button" data-action="check">Check answer</button>' : ''}
        <button class="text-btn" type="button" data-action="clear">Clear</button>
        ${hasKey ? '' : '<span class="quiz-prompt">No verified key — use Show solution</span>'}
        <span class="feedback" data-feedback></span>
      </div>`;
    }
    if (item.type === 'numeric') {
      return `<div class="numeric-check">
        <input type="number" step="any" data-numeric-input placeholder="Your answer" aria-label="Your numeric answer">
        ${item.unit ? `<span class="unit">${esc(item.unit)}</span>` : ''}
        <button class="text-btn" type="button" data-action="check-numeric">Check answer</button>
        <button class="text-btn" type="button" data-action="clear">Clear</button>
        <span class="feedback" data-feedback></span>
      </div>`;
    }
    return '';
  }

  function selfMarkMarkup(item) {
    if (!['structured', 'r'].includes(item.type)) return '';
    return `<div class="self-mark" data-self-mark>
      <span class="self-mark-label">After comparing, mark yourself:</span>
      <button class="self-btn full" type="button" data-action="self" data-self="full" aria-pressed="false">Full marks</button>
      <button class="self-btn partial" type="button" data-action="self" data-self="partial" aria-pressed="false">Partial</button>
      <button class="self-btn missed" type="button" data-action="self" data-self="missed" aria-pressed="false">Missed</button>
    </div>`;
  }

  function canvasLinkMarkup(item) {
    const href = item.canvas_attempt_url || item.canvas_history_url || item.canvas_quiz_url;
    if (!href) return '';
    const label = item.canvas_attempt_url
      ? (item.canvas_attempt_label || 'Canvas attempt')
      : item.canvas_history_url ? 'Canvas attempts' : 'Canvas quiz';
    return `<a class="text-btn canvas-link" href="${esc(href)}" target="_blank" rel="noopener" title="Open ${esc(label)} on Canvas">${esc(label)}</a>`;
  }

  function sourceLinksMarkup(item) {
    const links = [];
    if (item.canvas_quiz_url) links.push(`<a href="${esc(item.canvas_quiz_url)}" target="_blank" rel="noopener">Canvas quiz</a>`);
    if (item.canvas_history_url) links.push(`<a href="${esc(item.canvas_history_url)}" target="_blank" rel="noopener">Attempt history</a>`);
    if (item.canvas_attempt_url) links.push(`<a href="${esc(item.canvas_attempt_url)}" target="_blank" rel="noopener">${esc(item.canvas_attempt_label || 'Attempt')}</a>`);
    if (item.source_url) links.push(`<a href="${esc(item.source_url)}" target="_blank" rel="noopener">Source PDF</a>`);
    return links.length ? ` · ${links.join(' · ')}` : '';
  }

  function sourcePdfMarkup(item) {
    if (!item.source_url || item.canvas_quiz_url || item.canvas_history_url || item.canvas_attempt_url) return '';
    return `<a class="text-btn" href="${esc(item.source_url)}" target="_blank" rel="noopener" title="Open source PDF">Source PDF</a>`;
  }

  function cardMarkup(item) {
    const solution = item.solution
      ? `<div class="solution" data-solution hidden>
          <div class="solution-label">Worked solution</div>
          ${item.solution}
          ${selfMarkMarkup(item)}
          <div class="source-line"><strong>Source:</strong> ${esc(item.source_ref)}${sourceLinksMarkup(item)}</div>
        </div>`
      : '';
    return `
      <article class="card" id="${esc(item.id)}" data-id="${esc(item.id)}" data-library="${esc(item.library)}" data-topic="${esc(item.topic)}">
        <div class="card-head">
          <div>
            <div class="labels">
              <span class="pill">${esc(topicLabel(item.topic))}</span>
              <span class="pill type">${esc(TYPE_LABELS[item.type] || item.type)}</span>
              ${statusPill(item)}
              <span class="done-badge">Done</span>
            </div>
            <h2 class="card-title">${esc(item.source)}</h2>
            <div class="card-sub">${esc(cardSubtitle(item))}</div>
          </div>
          <div class="card-actions">
            <div class="timer" data-timer>
              <button class="timer-btn" type="button" data-action="timer" title="Start timer" aria-label="Start timer">${formatTimer(item.seconds || DEFAULT_SECONDS)}</button>
              <button class="timer-reset" type="button" data-action="timer-reset" title="Reset timer" aria-label="Reset timer">&#8635;</button>
            </div>
            <button class="icon-btn redo" type="button" data-action="redo" aria-pressed="false" title="Mark for redo" aria-label="Mark for redo">&#9734;</button>
            <button class="text-btn done" type="button" data-action="done" aria-pressed="false" title="Mark as done">Mark done</button>
            ${item.solution ? '<button class="text-btn" type="button" data-action="answer">Show solution</button>' : ''}
            ${canvasLinkMarkup(item)}
            ${sourcePdfMarkup(item)}
            <button class="text-btn" type="button" data-action="link" title="Copy a direct link">Copy link</button>
          </div>
        </div>
        <div class="card-body">
          <div class="question">${item.prompt}</div>
          ${optionsMarkup(item)}
          ${quizBarMarkup(item)}
          ${solution}
          <details class="notes">
            <summary>Notes</summary>
            <textarea data-notes maxlength="20000" placeholder="Optional typed notes for this question..." aria-label="Notes for this question"></textarea>
          </details>
          <details class="attempts">
            <summary>Attempt history <span class="attempt-count" data-attempt-count>0</span></summary>
            <ol class="attempt-list" data-attempt-list></ol>
          </details>
        </div>
      </article>`;
  }

  function timerState(id) {
    let timer = timers.get(id);
    if (!timer) {
      const item = byId.get(id);
      const limit = Math.max(30, Number(item?.seconds) || DEFAULT_SECONDS);
      timer = { remaining: limit, limit, running: false, last: 0, userPaused: false, finished: false };
      timers.set(id, timer);
    }
    return timer;
  }

  function paintTimer(card) {
    const wrap = card.querySelector('[data-timer]');
    if (!wrap) return;
    const id = card.dataset.id;
    const item = byId.get(id);
    const timer = timers.get(id);
    const button = wrap.querySelector('[data-action="timer"]');
    const limit = timer?.limit || Number(item?.seconds) || DEFAULT_SECONDS;
    const remaining = timer ? timer.remaining : limit;
    button.textContent = formatTimer(remaining);
    wrap.classList.toggle('running', !!timer?.running);
    wrap.classList.toggle('overtime', remaining < 0 && !timer?.finished);
    wrap.classList.toggle('finished', !!timer?.finished);
    button.title = timer?.finished
      ? 'Finished - reset to run again'
      : timer?.running
        ? 'Pause timer'
        : remaining < 0
          ? 'Resume overtime timer'
          : 'Start timer';
    button.setAttribute('aria-label', `${button.title} ${button.textContent}`);
  }

  function paintAllTimers() {
    for (const card of cardsEl.querySelectorAll('.card')) paintTimer(card);
  }

  function isDone(id) {
    return !!state.done[id];
  }

  function focusCard() {
    const focusY = Math.min(window.innerHeight * 0.35, 300);
    let best = null;
    let bestDist = Infinity;
    for (const card of cardsEl.querySelectorAll('.card')) {
      if (card.hidden || card.classList.contains('is-done')) continue;
      const rect = card.getBoundingClientRect();
      if (rect.bottom < 80 || rect.top > window.innerHeight) continue;
      const dist = rect.top <= focusY && rect.bottom >= focusY
        ? 0
        : Math.min(Math.abs(rect.top - focusY), Math.abs(rect.bottom - focusY));
      if (dist < bestDist) {
        best = card;
        bestDist = dist;
      }
    }
    const nextId = best ? best.dataset.id : null;
    if (nextId === focusedId) return;
    if (autostart && focusedId) {
      const previous = timers.get(focusedId);
      if (previous?.running) {
        previous.running = false;
        paintAllTimers();
      }
    }
    focusedId = nextId;
    if (autostart && pageActive && focusedId) {
      const timer = timerState(focusedId);
      if (!timer.userPaused && !timer.finished && !isDone(focusedId) && !timer.running) {
        for (const [otherId, other] of timers) {
          if (otherId !== focusedId) other.running = false;
        }
        timer.running = true;
        timer.last = Date.now();
        paintAllTimers();
      }
    }
  }

  function scheduleFocus() {
    if (focusScheduled) return;
    focusScheduled = true;
    requestAnimationFrame(() => {
      focusScheduled = false;
      focusCard();
    });
  }

  window.addEventListener('scroll', scheduleFocus, { passive: true });
  window.addEventListener('resize', scheduleFocus);

  function elapsedSeconds(id) {
    const timer = timers.get(id);
    if (!timer) return 0;
    return Math.max(0, Math.round(timer.limit - timer.remaining));
  }

  function recordAttempt(id, payload) {
    const attempts = Array.isArray(state.attempts[id]) ? state.attempts[id] : [];
    attempts.unshift({
      at: Date.now(),
      sel: Array.isArray(payload.sel) ? payload.sel.slice(0, 8) : [],
      ok: !!payload.ok,
      secs: Number.isFinite(payload.secs) ? Math.max(0, Math.round(payload.secs)) : 0,
      ...(payload.self ? { self: payload.self } : {}),
    });
    state.attempts[id] = attempts.slice(0, 30);
  }

  function renderAttempts(card) {
    const id = card.dataset.id;
    const list = state.attempts[id] || [];
    const count = card.querySelector('[data-attempt-count]');
    const target = card.querySelector('[data-attempt-list]');
    if (count) count.textContent = String(list.length);
    if (!target) return;
    if (!list.length) {
      target.innerHTML = '<li>No attempts yet.</li>';
      return;
    }
    target.innerHTML = list.map(attempt => {
      const result = attempt.self
        ? `Self: ${attempt.self}`
        : attempt.ok ? 'Correct' : 'Incorrect';
      const resultClass = attempt.self ? 'self' : attempt.ok ? 'ok' : 'bad';
      const selection = attempt.sel && attempt.sel.length
        ? attempt.sel.map(value => String(value).toUpperCase()).join(', ')
        : '—';
      return `<li><span>${esc(formatDate(attempt.at))}</span><span>Answer: ${esc(selection)}</span><span class="${resultClass}">${esc(result)}</span>${attempt.secs ? `<span>${attempt.secs}s</span>` : ''}</li>`;
    }).join('');
  }

  function setFeedback(card, message, kind) {
    const feedback = card.querySelector('[data-feedback]');
    if (!feedback) return;
    feedback.textContent = message;
    feedback.className = `feedback ${kind || ''}`.trim();
  }

  function clearFeedback(card) {
    const feedback = card.querySelector('[data-feedback]');
    if (!feedback) return;
    feedback.textContent = '';
    feedback.className = 'feedback';
  }

  function applyState(card) {
    const id = card.dataset.id;
    const item = byId.get(id);
    if (!item) return;

    const redo = !!state.redo[id];
    const done = !!state.done[id];
    card.classList.toggle('is-redo', redo);
    card.classList.toggle('is-done', done);

    const redoBtn = card.querySelector('[data-action="redo"]');
    if (redoBtn) {
      redoBtn.textContent = redo ? '\u2605' : '\u2606';
      redoBtn.setAttribute('aria-pressed', String(redo));
      redoBtn.title = redo ? 'Remove redo bookmark' : 'Mark for redo';
    }

    const doneBtn = card.querySelector('[data-action="done"]');
    if (doneBtn) {
      doneBtn.textContent = done ? 'Done' : 'Mark done';
      doneBtn.setAttribute('aria-pressed', String(done));
    }

    const answerBtn = card.querySelector('[data-action="answer"]');
    const solution = card.querySelector('[data-solution]');
    const open = !!state.open[id];
    if (answerBtn) answerBtn.textContent = open ? 'Hide solution' : 'Show solution';
    if (solution) solution.hidden = !open;

    const choices = state.choices[id] || [];
    const solved = isSolved(item);
    const last = (state.attempts[id] || [])[0];
    const lastWrong = !!(last && last.ok === false && !last.self && sameSet(last.sel || [], choices));
    card.querySelectorAll('.option').forEach(button => {
      const selected = choices.includes(button.dataset.option);
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-correct', !!solved && item.correct.includes(button.dataset.option));
      button.classList.toggle('is-wrong', lastWrong && selected);
    });

    const numericInput = card.querySelector('[data-numeric-input]');
    if (numericInput && choices.length) numericInput.value = choices[0];

    card.querySelectorAll('[data-action="self"]').forEach(button => {
      button.setAttribute('aria-pressed', String(state.selfMarks[id] === button.dataset.self));
    });

    const feedback = card.querySelector('[data-feedback]');
    if (feedback && last && sameSet(last.sel || [], choices) && (choices.length || last.self === undefined)) {
      if (last.self) {
        feedback.textContent = `Self-marked: ${last.self}.`;
        feedback.className = 'feedback neutral';
      } else {
        feedback.textContent = last.ok ? 'Correct.' : 'Not quite — try again.';
        feedback.className = `feedback ${last.ok ? 'correct' : 'incorrect'}`;
      }
    }

    paintTimer(card);
  }

  function stopTimer(id) {
    const timer = timers.get(id);
    if (!timer) return;
    timer.running = false;
    timer.finished = true;
  }

  function checkChoice(card) {
    const item = byId.get(card.dataset.id);
    if (!item || !item.correct || !item.correct.length) return;
    const selected = state.choices[item.id] || [];
    if (!selected.length) {
      setFeedback(card, 'Select an option first.', 'neutral');
      return;
    }
    const ok = sameSet(selected, item.correct);
    recordAttempt(item.id, { sel: selected, ok, secs: elapsedSeconds(item.id) });
    if (ok) {
      state.open[item.id] = true;
      state.done[item.id] = true;
      stopTimer(item.id);
      setFeedback(card, 'Correct.', 'correct');
    } else {
      setFeedback(card, 'Not quite — try again.', 'incorrect');
    }
    saveState();
    applyState(card);
    renderAttempts(card);
    updateStats();
  }

  function checkNumeric(card) {
    const item = byId.get(card.dataset.id);
    const input = card.querySelector('[data-numeric-input]');
    if (!item || !input) return;
    const raw = input.value.trim();
    if (!raw) {
      setFeedback(card, 'Enter a number first.', 'neutral');
      return;
    }
    const value = Number(raw);
    const answer = Number(item.answer);
    if (!Number.isFinite(value) || !Number.isFinite(answer)) {
      setFeedback(card, 'Enter a valid number.', 'incorrect');
      return;
    }
    const tolerance = Number.isFinite(Number(item.tolerance)) ? Math.abs(Number(item.tolerance)) : 1e-9;
    const ok = Math.abs(value - answer) <= tolerance;
    state.choices[item.id] = [raw];
    recordAttempt(item.id, { sel: [raw], ok, secs: elapsedSeconds(item.id) });
    if (ok) {
      state.open[item.id] = true;
      state.done[item.id] = true;
      stopTimer(item.id);
      setFeedback(card, `Correct. The answer is ${answer}.`, 'correct');
    } else {
      setFeedback(card, 'Not quite — try again.', 'incorrect');
    }
    saveState();
    applyState(card);
    renderAttempts(card);
    updateStats();
  }

  function markSelf(card, value) {
    const item = byId.get(card.dataset.id);
    if (!item || !['full', 'partial', 'missed'].includes(value)) return;
    state.selfMarks[item.id] = value;
    state.open[item.id] = true;
    recordAttempt(item.id, { sel: [], ok: value === 'full', secs: elapsedSeconds(item.id), self: value });
    stopTimer(item.id);
    if (value !== 'full') state.redo[item.id] = true;
    saveState();
    applyState(card);
    renderAttempts(card);
    updateStats();
    toast(value === 'full' ? 'Marked full marks' : value === 'partial' ? 'Marked partial — added to redo' : 'Marked missed — added to redo');
  }

  function setChoice(card, letter) {
    const item = byId.get(card.dataset.id);
    if (!item || !['mcq', 'mrq'].includes(item.type)) return;
    const selected = new Set(state.choices[item.id] || []);
    if (item.type === 'mrq') {
      if (selected.has(letter)) selected.delete(letter);
      else selected.add(letter);
    } else if (selected.has(letter) && selected.size === 1) {
      selected.clear();
    } else {
      selected.clear();
      selected.add(letter);
    }
    if (selected.size) state.choices[item.id] = [...selected].sort();
    else delete state.choices[item.id];
    clearFeedback(card);
    saveState();
    applyState(card);
    if (item.type === 'mcq' && selected.size) checkChoice(card);
  }

  function toggleCardButton(card, action) {
    const id = card.dataset.id;
    if (action === 'redo') {
      state.redo[id] = !state.redo[id];
      if (!state.redo[id]) delete state.redo[id];
    } else if (action === 'done') {
      state.done[id] = !state.done[id];
      if (!state.done[id]) delete state.done[id];
    } else if (action === 'answer') {
      state.open[id] = !state.open[id];
      if (!state.open[id]) delete state.open[id];
    } else {
      return;
    }
    saveState();
    applyState(card);
    updateVisible();
  }

  function handleTimer(card, action) {
    const id = card.dataset.id;
    if (action === 'timer-reset') {
      const item = byId.get(id);
      const limit = Math.max(30, Number(item?.seconds) || DEFAULT_SECONDS);
      timers.set(id, { remaining: limit, limit, running: false, last: 0, userPaused: false, finished: false });
      paintTimer(card);
      if (autostart) {
        focusedId = null;
        scheduleFocus();
      }
      return;
    }
    const timer = timerState(id);
    if (timer.running) {
      timer.running = false;
      timer.userPaused = true;
    } else {
      for (const [otherId, other] of timers) {
        if (otherId !== id) other.running = false;
      }
      timer.running = true;
      timer.last = Date.now();
      timer.userPaused = false;
      timer.finished = false;
    }
    paintAllTimers();
  }

  cardsEl.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const card = button.closest('.card');
    if (!card) return;
    const action = button.dataset.action;
    if (action === 'option') {
      setChoice(card, button.dataset.option);
    } else if (action === 'check') {
      checkChoice(card);
    } else if (action === 'check-numeric') {
      checkNumeric(card);
    } else if (action === 'clear') {
      delete state.choices[card.dataset.id];
      clearFeedback(card);
      saveState();
      applyState(card);
      updateStats();
    } else if (action === 'self') {
      markSelf(card, button.dataset.self);
    } else if (action === 'timer' || action === 'timer-reset') {
      handleTimer(card, action);
    } else if (action === 'link') {
      const url = location.href.split(/[?#]/)[0] + '#' + card.dataset.id;
      copyText(url, 'Link copied');
    } else {
      toggleCardButton(card, action);
    }
  });

  cardsEl.addEventListener('input', event => {
    if (!event.target.matches('textarea[data-notes]')) return;
    const card = event.target.closest('.card');
    const id = card?.dataset.id;
    if (!id) return;
    state.notes[id] = event.target.value;
    if (!event.target.value) delete state.notes[id];
    saveState();
  });

  function renderCards() {
    cardsEl.innerHTML = DATA.map(cardMarkup).join('');
    for (const card of cardsEl.querySelectorAll('.card')) {
      const id = card.dataset.id;
      const notes = card.querySelector('textarea[data-notes]');
      if (notes && state.notes[id]) notes.value = state.notes[id];
      addCodeHeaders(card);
      applyState(card);
      renderAttempts(card);
      renderMath(card);
    }
    updateVisible();
  }

  function addCodeHeaders(card) {
    card.querySelectorAll('.codehilite').forEach(block => {
      if (block.querySelector('.codeblock-head')) return;
      const language = (block.dataset.lang || 'code').toLowerCase();
      const label = language === 'r' ? 'R code' : language === 'output' ? 'R output' : language === 'text' ? 'Output' : language;
      const head = document.createElement('div');
      head.className = 'codeblock-head';
      head.innerHTML = `<span>${esc(label)}</span><button class="copy-code" type="button">Copy</button>`;
      const copy = head.querySelector('button');
      copy.addEventListener('click', () => {
        const code = block.querySelector('pre')?.textContent || '';
        copyText(code, 'Code copied');
      });
      block.insertBefore(head, block.firstChild);
    });
  }

  function renderMath(card) {
    if (typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(card, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true },
        ],
        throwOnError: false,
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
      });
    } catch (error) {
      // A malformed formula should not take down the card.
    }
  }

  function matches(item) {
    if (ui.query) {
      const needle = ui.query.replace(/-/g, ' ');
      const haystack = item.search.replace(/-/g, ' ');
      if (ui.phraseMatch) return haystack.includes(needle);
      const terms = needle.split(/\s+/).filter(Boolean);
      return terms.every(term => haystack.includes(term));
    }
    if (ui.library !== 'all' && item.library !== ui.library) return false;
    if (ui.topic !== 'all' && item.topic !== ui.topic) return false;
    if (ui.status === 'todo' && state.done[item.id]) return false;
    if (ui.status === 'redo' && !state.redo[item.id]) return false;
    if (ui.status === 'done' && !state.done[item.id]) return false;
    if (ui.status === 'wrong' && !hasWrong(item.id)) return false;
    return true;
  }

  function updateVisible() {
    const needle = ui.query.replace(/-/g, ' ').trim();
    ui.phraseMatch = needle ? DATA.some(item => item.search.replace(/-/g, ' ').includes(needle)) : false;
    let visible = 0;
    for (const card of cardsEl.querySelectorAll('.card')) {
      const item = byId.get(card.dataset.id);
      const show = !!item && matches(item);
      card.hidden = !show;
      if (show) visible += 1;
    }
    emptyEl.hidden = visible !== 0;
    const parts = [];
    if (ui.query) {
      parts.push(`“${ui.query}”`, 'all cards');
    } else {
      if (ui.library !== 'all') parts.push(libraryLabel(ui.library));
      if (ui.topic !== 'all') parts.push(topicLabel(ui.topic));
      if (ui.status !== 'all') parts.push(statusLabel(ui.status));
    }
    activeFilter.innerHTML = `Showing <b>${visible}</b> card${visible === 1 ? '' : 's'}${parts.length ? ' · ' + parts.map(esc).join(' · ') : ''}`;
    updateStats();
    scheduleFocus();
  }

  function updateStats() {
    const total = DATA.length;
    const done = DATA.filter(item => state.done[item.id]).length;
    const redo = DATA.filter(item => state.redo[item.id]).length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    document.getElementById('statTotal').textContent = String(total);
    document.getElementById('statDone').textContent = String(done);
    document.getElementById('statRedo').textContent = String(redo);
    document.getElementById('progressPercent').textContent = `${percent}%`;
    document.getElementById('progressFill').style.width = `${percent}%`;
    document.getElementById('progressDone').textContent = `${done} done`;
    document.getElementById('progressTotal').textContent = `${total} cards`;
    renderNav();
  }

  function navButton(kind, value, label, count, active) {
    return `<button class="nav-btn${active ? ' active' : ''}" type="button" data-nav="${kind}" data-value="${esc(value)}"><span>${esc(label)}</span><span class="nav-count">${count}</span></button>`;
  }

  function renderNav() {
    const searching = Boolean(ui.query);
    const libraryBase = DATA.filter(item => ui.library === 'all' || item.library === ui.library);
    const topicBase = libraryBase.filter(item => ui.topic === 'all' || item.topic === ui.topic);

    const libraryCounts = { all: DATA.length };
    for (const item of DATA) libraryCounts[item.library] = (libraryCounts[item.library] || 0) + 1;
    const libraryNav = [
      navButton('library', 'all', 'All libraries', libraryCounts.all, !searching && ui.library === 'all'),
      ...['mcq', 'mrq', 'mock', 'past'].filter(key => libraryCounts[key]).map(key =>
        navButton('library', key, LIBRARY_LABELS[key], libraryCounts[key], !searching && ui.library === key)),
    ].join('');

    const topicCounts = {};
    for (const item of libraryBase) topicCounts[item.topic] = (topicCounts[item.topic] || 0) + 1;
    const topicKeys = Object.keys(topicCounts).sort((a, b) => {
      const ai = TOPIC_ORDER.indexOf(a);
      const bi = TOPIC_ORDER.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
    });
    const topicNav = [
      navButton('topic', 'all', 'All topics', libraryBase.length, !searching && ui.topic === 'all'),
      ...topicKeys.map(key => navButton('topic', key, topicLabel(key), topicCounts[key], !searching && ui.topic === key)),
    ].join('');

    const statusCounts = {
      all: topicBase.length,
      todo: topicBase.filter(item => !state.done[item.id]).length,
      redo: topicBase.filter(item => state.redo[item.id]).length,
      done: topicBase.filter(item => state.done[item.id]).length,
      wrong: topicBase.filter(item => hasWrong(item.id)).length,
    };
    const statusNav = STATUS_ORDER.map(key =>
      navButton('status', key, statusLabel(key), statusCounts[key], !searching && ui.status === key)).join('');

    document.getElementById('libraryNav').innerHTML = libraryNav;
    document.getElementById('topicNav').innerHTML = topicNav;
    document.getElementById('statusNav').innerHTML = statusNav;
  }

  document.querySelector('.sidebar').addEventListener('click', event => {
    const button = event.target.closest('[data-nav]');
    if (!button) return;
    const kind = button.dataset.nav;
    const value = button.dataset.value;
    if (!['library', 'topic', 'status'].includes(kind)) return;
    if (ui.query) {
      ui.query = '';
      searchEl.value = '';
    }
    ui[kind] = value;
    if (kind === 'library' && ui.topic !== 'all') {
      const topicExists = DATA.some(item =>
        (ui.library === 'all' || item.library === ui.library) && item.topic === ui.topic);
      if (!topicExists) ui.topic = 'all';
    }
    renderNav();
    saveUi();
    updateVisible();
    closeNav();
  });

  function applySearch() {
    ui.query = searchEl.value.trim().toLowerCase().replace(/\s+/g, ' ');
    renderNav();
    updateVisible();
    saveUi();
  }

  searchEl.addEventListener('input', applySearch);
  searchEl.addEventListener('search', applySearch);

  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const active = document.activeElement;
    if (active && (active.matches('input, textarea, select') || active.isContentEditable)) return;
    event.preventDefault();
    searchEl.focus();
    searchEl.select();
  });

  navToggle.addEventListener('click', openNav);
  sidebarClose.addEventListener('click', closeNav);
  sidebarOverlay.addEventListener('click', closeNav);

  themeEl.value = document.documentElement.dataset.theme || 'night';
  themeEl.addEventListener('change', () => {
    document.documentElement.dataset.theme = themeEl.value;
    try {
      localStorage.setItem(THEME_KEY, themeEl.value);
    } catch (error) {
      // Non-critical.
    }
  });

  moreBtn.addEventListener('click', () => {
    const open = !toolbarActions.classList.contains('is-open');
    toolbarActions.classList.toggle('is-open', open);
    moreBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', event => {
    if (!toolbarActions.classList.contains('is-open')) return;
    if (toolbarActions.contains(event.target) || moreBtn.contains(event.target)) return;
    closeToolbarMenu();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeToolbarMenu();
      closeNav();
    }
  });

  window.addEventListener('scroll', saveScroll, { passive: true });

  function setPageActive() {
    const next = document.visibilityState === 'visible' && document.hasFocus();
    if (next === pageActive) return;
    pageActive = next;
    const now = Date.now();
    for (const timer of timers.values()) timer.last = now;
    if (next && autostart) {
      focusedId = null;
      scheduleFocus();
    }
  }

  window.addEventListener('focus', setPageActive);
  window.addEventListener('blur', setPageActive);
  document.addEventListener('visibilitychange', setPageActive);

  autostartInput?.addEventListener('change', () => {
    autostart = autostartInput.checked;
    try {
      localStorage.setItem(AUTOSTART_KEY, autostart ? '1' : '0');
    } catch (error) {
      // The setting still applies for this session.
    }
    if (autostart) {
      focusedId = null;
      scheduleFocus();
    }
  });

  setInterval(() => {
    const now = Date.now();
    for (const [id, timer] of timers) {
      if (!timer.running) continue;
      if (pageActive) timer.remaining -= (now - timer.last) / 1000;
      timer.last = now;
      const card = document.getElementById(id);
      if (card) paintTimer(card);
    }
  }, 250);

  function exportProgress() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      redo: Object.keys(state.redo).filter(id => state.redo[id]),
      done: Object.keys(state.done).filter(id => state.done[id]),
      notes: state.notes,
      choices: state.choices,
      attempts: state.attempts,
      selfMarks: state.selfMarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'is2108-workbook-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    toast('Progress exported');
  }

  function importProgress(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(reader.result);
        if (!confirm('Replace the current redo, done, notes, answers, self-marks and attempt history with this file?')) return;
        const next = blankState();
        const ids = new Set(DATA.map(item => item.id));
        for (const id of payload.redo || []) if (ids.has(id)) next.redo[id] = true;
        for (const id of payload.done || []) if (ids.has(id)) next.done[id] = true;
        for (const [id, note] of Object.entries(payload.notes || {})) {
          if (ids.has(id) && typeof note === 'string') next.notes[id] = note;
        }
        for (const [id, choices] of Object.entries(payload.choices || {})) {
          if (!ids.has(id) || !Array.isArray(choices)) continue;
          const valid = choices.filter(choice => typeof choice === 'string');
          if (valid.length) next.choices[id] = valid;
        }
        for (const [id, selfMark] of Object.entries(payload.selfMarks || {})) {
          if (ids.has(id) && ['full', 'partial', 'missed'].includes(selfMark)) next.selfMarks[id] = selfMark;
        }
        for (const [id, attempts] of Object.entries(payload.attempts || {})) {
          if (!ids.has(id) || !Array.isArray(attempts)) continue;
          const valid = attempts.filter(attempt =>
            attempt && Number.isFinite(attempt.at) && typeof attempt.ok === 'boolean' &&
            Array.isArray(attempt.sel) && attempt.sel.length <= 8
          ).slice(0, 30);
          if (valid.length) next.attempts[id] = valid;
        }
        state = next;
        timers.clear();
        saveState();
        renderCards();
        toast('Progress imported');
      } catch (error) {
        alert('Could not read that progress file.');
      }
    };
    reader.readAsText(file);
  }

  function resetProgress() {
    if (!confirm('Clear all redo, done, notes, answers, self-marks and attempt history?')) return;
    state = blankState();
    timers.clear();
    saveState();
    renderCards();
    toast('Progress cleared');
  }

  async function copyText(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      toast(message || 'Copied');
    } catch (error) {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        toast(message || 'Copied');
      } catch (fallbackError) {
        toast('Copy failed — select the text manually.');
      } finally {
        area.remove();
      }
    }
  }

  function copyRedoList() {
    const base = location.href.split(/[?#]/)[0];
    const items = DATA.filter(item => state.redo[item.id]);
    if (!items.length) {
      toast('No redo questions yet');
      return;
    }
    const text = items.map(item => `- [ ] ${item.source} — ${item.section} — ${base}#${item.id}`).join('\n');
    copyText(text, 'Redo list copied');
  }

  function renderHistory() {
    const query = historySearch.value.trim().toLowerCase();
    const rows = [];
    for (const item of DATA) {
      for (const attempt of state.attempts[item.id] || []) {
        const result = attempt.self ? `self: ${attempt.self}` : attempt.ok ? 'correct' : 'incorrect';
        const haystack = `${item.source} ${item.section} ${item.topic} ${result} ${(attempt.sel || []).join(' ')}`.toLowerCase();
        if (query && !haystack.includes(query)) continue;
        rows.push({ item, attempt, result });
      }
    }
    rows.sort((a, b) => b.attempt.at - a.attempt.at);
    if (!rows.length) {
      historyList.innerHTML = '<p style="color:var(--muted);font-size:12px">No attempts match.</p>';
      return;
    }
    historyList.innerHTML = rows.map(({ item, attempt, result }) => {
      const selected = attempt.sel && attempt.sel.length ? attempt.sel.join(', ') : '—';
      return `<div class="history-item">
        <b>${esc(item.source)} — ${esc(item.section)}</b>
        <span>${esc(formatDate(attempt.at))} · answer ${esc(selected)} · ${esc(result)}${attempt.secs ? ` · ${attempt.secs}s` : ''}</span>
      </div>`;
    }).join('');
  }

  function openHistory() {
    historySearch.value = '';
    renderHistory();
    closeNav();
    if (!historyDialog.open) historyDialog.showModal();
    historySearch.focus();
  }

  historySearch.addEventListener('input', renderHistory);
  document.getElementById('historyBtn').addEventListener('click', openHistory);
  document.getElementById('historyClose').addEventListener('click', () => historyDialog.close());

  document.getElementById('shuffleBtn')?.addEventListener('click', () => {
    const cards = [...cardsEl.children];
    for (let i = cards.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    for (const card of cards) cardsEl.appendChild(card);
    toast('Cards shuffled');
  });
  for (const id of ['exportBtn', 'exportBtn2']) document.getElementById(id)?.addEventListener('click', exportProgress);
  for (const id of ['importBtn', 'importBtn2']) document.getElementById(id)?.addEventListener('click', () => importFile.click());
  for (const id of ['resetBtn', 'resetBtn2']) document.getElementById(id)?.addEventListener('click', resetProgress);
  for (const id of ['copyRedoBtn', 'copyRedoBtn2']) document.getElementById(id)?.addEventListener('click', copyRedoList);
  importFile.addEventListener('change', event => {
    const file = event.target.files[0];
    if (file) importProgress(file);
    event.target.value = '';
  });

  function revealHash() {
    const raw = location.hash.slice(1);
    if (!raw) return;
    let id = raw;
    try { id = decodeURIComponent(raw); } catch (error) { /* keep raw */ }
    if (!byId.has(id)) return;
    ui.library = 'all';
    ui.topic = 'all';
    ui.status = 'all';
    ui.query = '';
    searchEl.value = '';
    saveUi();
    updateVisible();
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  }

  window.addEventListener('hashchange', revealHash);

  function init() {
    if (!DATA.length) {
      emptyEl.hidden = false;
      emptyEl.innerHTML = '<strong>No cards loaded.</strong> Run the build script to generate html/data.js.';
      return;
    }
    if (new URLSearchParams(location.search).get('open') === 'all') {
      for (const item of DATA) state.open[item.id] = true;
    }
    searchEl.value = ui.query;
    renderNav();
    renderCards();
    if (location.hash) {
      revealHash();
    } else if (ui.scrollY) {
      requestAnimationFrame(() => window.scrollTo(0, ui.scrollY));
    }
  }

  init();
})();
