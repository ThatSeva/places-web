// Feature: "Pick for me". A button in the list header that chooses a random place for you, from the
// places currently shown (so the folder, tag and search filters apply). Options: only places you
// have not visited, only places open now (needs opening hours), and within some distance of you.
import { h } from '../core/dom.js';
import { t as tr, tn } from '../core/i18n.js';   // "t" is used as a variable name in this file
import { distanceKm, formatDistance } from '../core/geo.js';

const RADII = [['', tr('Any distance')], ['1', tr('Within 1 km')], ['3', tr('Within 3 km')], ['10', tr('Within 10 km')], ['30', tr('Within 30 km')]];

function randomIndex(n) {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return Math.floor((buffer[0] / 2 ** 32) * n);
}

export function register(app) {
  app.addListTool(h('button', { type: 'button', class: 'pick-btn', text: tr('Pick for me'), onclick: () => openDialog(app) }));
}

function openDialog(app) {
  let lastId = null;
  let current = null;

  const unvisited = h('input', { type: 'checkbox', checked: true, onchange: () => pick() });
  const openNow = h('input', { type: 'checkbox', onchange: () => pick() });
  const radius = h('select', { 'aria-label': tr('Distance'), onchange: onRadius }, ...RADII.map(([v, label]) => new Option(label, v)));
  const pool = h('p', { class: 'pick-pool' });
  const result = h('div', { class: 'pick-result', 'aria-live': 'polite' });
  const dlg = h('dialog', { class: 'pick-dialog' },
    h('h2', { text: tr('Pick for me') }),
    pool,
    h('label', { class: 'check' }, unvisited, ' ' + tr("Only places I haven't visited")),
    h('label', { class: 'check' }, openNow, ' ' + tr('Only places open now (needs opening hours)')),
    h('div', { style: 'margin-top:8px' }, radius),
    result,
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { type: 'button', class: 'primary', text: tr('Pick another'), onclick: () => pick() }),
      h('button', { type: 'button', text: tr('Close'), onclick: () => dlg.close() })));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();

  async function onRadius() {
    if (radius.value && app.services.location) {
      result.replaceChildren(h('p', { class: 'route-msg', text: tr('Finding your location...') }));
      try { await app.services.location.ensure(); } catch { radius.value = ''; }
    } else if (radius.value) radius.value = '';
    pick();
  }

  function candidates() {
    let list = app.visiblePlaces();
    if (unvisited.checked) list = list.filter((p) => !p.visited);
    if (openNow.checked) list = list.filter((p) => app.services.hours && app.services.hours.isOpenNow(p) === true);
    const here = app.services.location && app.services.location.current();
    if (radius.value && here) list = list.filter((p) => distanceKm(here, p) <= Number(radius.value));
    return list;
  }

  function pick() {
    const list = candidates();
    const shown = app.visiblePlaces().length;
    pool.textContent = tn(shown, 'Choosing from {n} of the {total} place in your list (folder, tag and search filters apply).', 'Choosing from {n} of the {total} places in your list (folder, tag and search filters apply).', { n: list.length, total: shown });
    if (!list.length) {
      current = null;
      result.replaceChildren(h('p', { class: 'route-msg', text: tr('Nothing matches. Try switching off an option above.') }));
      return;
    }
    const pool2 = list.length > 1 ? list.filter((p) => p.id !== lastId) : list;   // not the same one twice in a row
    current = pool2[randomIndex(pool2.length)];
    lastId = current.id;
    show(current);
  }

  function show(p) {
    const here = app.services.location && app.services.location.current();
    const status = app.services.hours && app.services.hours.describe(p);
    const facts = [p.list ? tr('Folder: {name}', { name: p.list }) : '', (p.tags || []).join(', '), here ? tr('{distance} away', { distance: formatDistance(distanceKm(here, p) * 1000) }) : '', status || '']
      .filter(Boolean);
    // h() skips empty children; replaceChildren() would turn a null into the text "null", so build through h()
    result.replaceChildren(h('div', {},
      h('div', { class: 'pick-name', text: p.name }),
      ...facts.map((t) => h('div', { class: 'pick-fact', text: t })),
      p.notes ? h('div', { class: 'pick-notes', text: p.notes }) : null,
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { type: 'button', text: tr('Show on map'), onclick: () => { dlg.close(); app.focusPlace(p.id); } }),
        h('button', { type: 'button', text: tr('Directions'), onclick: () => { dlg.close(); app.openDirections(p); } }),
        app.services.googleMapsUrl ? h('a', { class: 'btn', href: app.services.googleMapsUrl(p), target: '_blank', rel: 'noopener', text: 'Google Maps' }) : null,
        h('button', { type: 'button', text: tr('Mark visited'), onclick: (e) => { app.toggleVisited(p); e.target.disabled = true; e.target.textContent = tr('Marked'); } }))));
  }

  pick();
}
