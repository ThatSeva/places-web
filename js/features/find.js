// Feature: find your saved places. Typing in the search box filters your places (list and map) as you
// type, ignoring capitals and accents; every word must match the name, notes, folder, tags or address.
// Press Enter to search the map for an address instead. Press / anywhere to jump to the box.
import { t } from '../core/i18n.js';

const strip = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function register(app) {
  const input = document.getElementById('q');
  const form = document.getElementById('search-form');
  let words = [];
  let paused = false;      // after Enter the box is searching the map, so it stops filtering until you type again
  let timer = null;
  let ownMessage = '';

  const haystack = (p) => strip([p.name, p.notes, p.list, ...(p.tags || []), p.details && p.details.address].filter(Boolean).join(' '));
  app.addPlaceFilter((p) => !words.length || words.every((w) => haystack(p).includes(w)));

  function apply() {
    const next = paused ? [] : strip(input.value).split(/\s+/).filter(Boolean);
    if (next.join(' ') === words.join(' ')) return;
    words = next;
    app.refresh();
    if (words.length) { ownMessage = t('Showing saved places that match. Press Enter to search the map for "{query}" instead.', { query: input.value.trim() }); app.setStatus(ownMessage); }
    else if (ownMessage) { app.setStatus(''); ownMessage = ''; }
  }

  input.addEventListener('input', () => { paused = false; clearTimeout(timer); timer = setTimeout(apply, 120); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; paused = false; apply(); } });
  form.addEventListener('submit', () => { paused = true; clearTimeout(timer); apply(); });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); input.focus(); input.select(); }
  });
}
