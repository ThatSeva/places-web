// Feature: bottom sheet for small screens. The list panel becomes a sheet under the map with three heights:
// peek (just the search box), half and full. Drag the handle, tap it to cycle, or use the arrow keys.
// It moves by itself where that helps: up when you add a place, search or ask for directions, and down
// to the peek height when you pick a place from the list, so the map and its popup are visible.
// On wide screens (a computer) this does nothing and the handle is hidden.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';

const STATES = ['peek', 'half', 'full'];

export function register(app) {
  const aside = document.getElementById('side');
  const root = document.documentElement;
  const small = window.matchMedia('(max-width: 700px)');
  let state = 'half';

  const handle = h('div', { class: 'sheet-handle', role: 'separator', 'aria-orientation': 'horizontal', tabindex: 0,
    'aria-label': t('Resize the panel: drag, tap, or use the up and down arrow keys') }, h('span'));
  aside.prepend(handle);

  const heights = () => ({ peek: 132, half: Math.round(window.innerHeight * 0.52), full: window.innerHeight - 64 });
  const setHeight = (px) => root.style.setProperty('--sheet-h', `${px}px`);

  function apply() {
    if (!small.matches) { root.style.removeProperty('--sheet-h'); delete root.dataset.sheet; return; }
    root.dataset.sheet = state;      // lets the stylesheet hide the map buttons when the sheet covers almost all of the map
    setHeight(heights()[state]);
    settle();
  }
  // The map is the space above the sheet: tell it when that space has changed size.
  let settling = null;
  function settle() {
    clearTimeout(settling);
    settling = setTimeout(() => app.map.invalidateSize({ animate: false }), 260);
  }

  function set(next) { state = next; apply(); }
  const atLeast = (next) => { if (STATES.indexOf(state) < STATES.indexOf(next)) set(next); };
  const step = (from, delta) => STATES[Math.min(STATES.length - 1, Math.max(0, STATES.indexOf(from) + delta))];
  app.services.sheet = { set, atLeast, state: () => state };

  // ---- dragging ----------------------------------------------------------------
  let startY = null, startH = 0, startState = state, moved = false;
  handle.addEventListener('pointerdown', (e) => {
    if (!small.matches) return;
    handle.setPointerCapture(e.pointerId);
    startY = e.clientY; startH = aside.getBoundingClientRect().height; startState = state; moved = false;
    aside.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 4) moved = true;
    const hs = heights();
    setHeight(Math.min(hs.full, Math.max(hs.peek, startH - dy)));
  });
  const finish = (e) => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    startY = null;
    aside.classList.remove('dragging');
    if (!moved) { set(step(state, state === 'full' ? -2 : 1)); return; }        // a tap cycles: peek, half, full, peek
    const now = aside.getBoundingClientRect().height, hs = heights();
    let target = STATES.reduce((best, s) => (Math.abs(hs[s] - now) < Math.abs(hs[best] - now) ? s : best), STATES[0]);
    if (target === startState && Math.abs(dy) > 50) target = step(startState, dy < 0 ? 1 : -1);   // a short flick still moves one step
    set(target);
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  handle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); set(step(state, 1)); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); set(step(state, -1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(step(state, state === 'full' ? -2 : 1)); }
  });

  // ---- moving by itself --------------------------------------------------------
  app.events.on('form-open', () => atLeast('half'));
  app.events.on('panel-open', () => atLeast('half'));
  app.events.on('place-focus', () => { if (small.matches) set('peek'); });
  document.getElementById('q').addEventListener('focus', () => atLeast('half'));

  small.addEventListener('change', apply);
  window.addEventListener('resize', apply);
  apply();
}
