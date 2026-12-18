// Feature: "address" line in the add/edit form. Paste or type the address of a place, press Enter (or the
// button) and the pin jumps there, so a place that was found in the wrong spot is fixed without dragging.
// If the address matches several spots you pick the right one from a short list.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { search } from '../core/search.js';

export function register(app) {
  const input = h('input', { type: 'text', placeholder: t('Address (paste it to move the pin)'), 'aria-label': t('Address'), autocomplete: 'off' });
  const go = h('button', { type: 'button', text: t('Find') });
  const note = h('div', { class: 'p-meta', 'aria-live': 'polite' });
  const list = h('div', { class: 'address-results', hidden: true });
  let token = 0;   // ignore answers that arrive after the form was closed or reopened

  const reset = () => { token++; note.textContent = ''; list.hidden = true; list.replaceChildren(); };
  const moveTo = (r) => {
    if (!app.moveDraft(r.lat, r.lng)) return;
    app.map.setView([r.lat, r.lng], Math.max(app.map.getZoom(), 17));
    list.hidden = true; list.replaceChildren();
    note.textContent = t('Pin moved to: {address}', { address: r.display_name });
  };

  async function run() {
    const query = input.value.trim();
    if (!query) { input.focus(); return; }
    reset();
    const mine = token;
    note.textContent = t('Searching...');
    let results;
    try { results = await search(query, { limit: 5 }); }
    catch { if (mine === token) note.textContent = t('Search failed. Check your connection.'); return; }
    if (mine !== token) return;
    if (!results.length) { note.textContent = t('No address found. Try adding the city.'); return; }
    if (results.length === 1) { moveTo(results[0]); return; }
    note.textContent = t('Several matches. Choose the right one:');
    list.hidden = false;
    list.replaceChildren(...results.map((r) => h('button', { type: 'button', class: 'address-option', text: r.display_name, onclick: () => moveTo(r) })));
  }

  go.addEventListener('click', run);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); } });   // Enter here must not save the form

  app.addFormField({
    node: h('div', { class: 'address-field' }, h('div', { class: 'address-row' }, input, go), note, list),
    load(place) {
      reset();
      input.value = (place && place.details && place.details.address) || '';
    },
    save: () => ({}),
  });
}
