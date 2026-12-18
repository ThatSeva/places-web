// Feature: sorting. A menu in the list header: "Added" (default), "A to Z" or "Nearest".
// "Nearest" turns your location on, shows the folder-less list ordered by distance, and puts the
// distance on every row; it re-sorts as you move (when you have moved about 150 m).
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { distanceKm, formatDistance } from '../core/geo.js';

const KEY = 'sort.mode';
const MIN_MOVE_KM = 0.15;

export function register(app) {
  let mode = 'added';
  try { if (localStorage.getItem(KEY) === 'name') mode = 'name'; } catch { /* storage blocked */ }   // "nearest" needs location, so it never starts on its own
  let lastSorted = null;
  app.addBackupKey(KEY);

  const select = h('select', { 'aria-label': t('Sort places') },
    new Option(t('Sort: added'), 'added'), new Option(t('Sort: A to Z'), 'name'), new Option(t('Sort: nearest'), 'nearest'));
  select.value = mode;
  app.addListTool(select);

  const here = () => (app.services.location && app.services.location.current());

  app.setPlaceSorter(() => {
    if (mode === 'name') return { flat: false, compare: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) };
    if (mode === 'nearest' && here()) {
      const from = here();
      const km = new Map(app.store.all().map((p) => [p.id, distanceKm(from, p)]));
      lastSorted = from;
      return { flat: true, compare: (a, b) => km.get(a.id) - km.get(b.id) };
    }
    return null;
  });

  // In "nearest" mode each row shows its distance and (since folders are not shown as groups) its folder.
  app.addRowSuffix((p) => {
    if (mode !== 'nearest' || !here()) return '';
    return [{ text: formatDistance(distanceKm(here(), p) * 1000), class: 'dist' }, p.list ? { text: p.list } : ''];
  });

  function setMode(next) {
    mode = next;
    select.value = next;
    try { if (next !== 'nearest') localStorage.setItem(KEY, next); } catch { /* ignore */ }
    app.refresh();
  }

  select.addEventListener('change', async () => {
    const wanted = select.value;
    if (wanted !== 'nearest') { setMode(wanted); return; }
    if (!app.services.location) { app.setStatus(t('Turn the location feature on to sort by distance.')); select.value = mode; return; }
    app.setStatus(t('Finding your location...'));
    try { await app.services.location.ensure(); app.setStatus(''); setMode('nearest'); }
    catch { select.value = mode; }               // the location feature already explained what went wrong
  });

  if (app.services.location) {
    app.services.location.onUpdate((pos) => {
      if (mode !== 'nearest') return;
      if (!pos) {                                 // location was switched off: the order no longer means anything
        setMode('added');
        app.setStatus(t('Location is off, so the list is no longer sorted by distance.'));
        return;
      }
      if (!lastSorted || distanceKm(lastSorted, pos) >= MIN_MOVE_KM) app.refresh();
    });
  }
}
