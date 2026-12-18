// Base application: map + search + a list of saved places.
//
// Everything else (lists, details popup, Google import, backup, ...) lives in
// js/features/ and plugs in through the small API returned by createApp():
//
//   app.map, app.store, app.L        the Leaflet map, the place store, Leaflet itself
//   addToolbarWidget(node, {menu})   put any element in the toolbar, or in the "More" menu with {menu: true}
//   addToolbarButton(text, onClick, {menu})  shortcut for a button (returns it)
//   addPinColor(fn)                  fn(place) -> '#rrggbb' (or ''): colour of that place's map pin
//   addPanel(node)                   a section at the top of the sidebar (e.g. directions)
//   addListTool(node)                a small control in the list header (next to "Show all")
//   setPlaceSorter(fn)               fn() -> null | { compare(a, b), flat }: order of places in the list
//   toast(text, {action, onAction})  a short message at the bottom of the map, with an optional button (Undo)
//   focusPlace(id), revealMarker(id, cb)   select a place and fly to it / run cb(marker) once its pin is visible
//   setDirectionsHandler(fn)         fn(place) replaces the default "open OpenStreetMap directions"
//   services                         plain object features use to share things (e.g. services.location)
//   events.on(name, fn) / events.emit(name, data)   'form-open', 'place-focus' (a list row was chosen), 'panel-open'
//   addPlaceAt(lat, lng)             open the add-a-place form with its pin at this position
//   addBackupSection({key, export(), import(data)})   a feature's own data in the backup file (folders, tag library)
//   addBackupKey(localStorageKey)    a setting that goes into the backup file
//   addPlaceFilter(fn)               fn(place) -> bool, hides places when false
//   addRowSuffix(fn)                 fn(place) -> string | {text, class} | an array of those: small tags on a row
//   addRowAction(fn)                 fn(place) -> element (or null) added next to Edit / Visited / Delete
//   addFormField({node, load(place|null, source|null), save() -> {fields}})   extra inputs in the add/edit form
//                                    (source = the search result a new place came from, if any)
//   setListGrouping({groupOf, order, header, isCollapsed, extraGroups})   show the list in groups
//   addRefreshHook(fn)               fn() runs at the start of every redraw
//   addPlaceOpenHandler(fn)          fn(place) runs when a pin or list row is clicked
//   getMarker(id), refresh(), fitAll(), visiblePlaces()
//   editPlace / deletePlace / toggleVisited / openDirections (take a place object)
//   setStatus(text)                  message line under the search box
import { h } from './dom.js';
import { search } from './search.js';
import { t, tn } from './i18n.js';

const DEFAULT_VIEW = { center: [41.39, 2.17], zoom: 12 }; // shown while nothing is saved

export function createApp(store) {
  const L = window.L;
  const $ = (id) => document.getElementById(id);
  const listEl = $('list'), countEl = $('count'), statusEl = $('status'), toolbarEl = $('toolbar');
  const moreEl = $('more'), moreMenuEl = $('more-menu'), panelsEl = $('panels');
  let directionsHandler = null;
  const services = {};
  const backupSections = [], backupKeys = [];
  const handlers = new Map();
  const events = {
    on(name, fn) { if (!handlers.has(name)) handlers.set(name, []); handlers.get(name).push(fn); },
    emit(name, data) { (handlers.get(name) || []).forEach((fn) => fn(data)); },
  };
  const resultsEl = $('results'), queryEl = $('q');
  const formExtra = $('form-extra');
  const form = $('place-form'), fName = $('f-name'), fNotes = $('f-notes'), fVisited = $('f-visited'), fCoords = $('f-coords');

  const filters = [], suffixes = [], refreshHooks = [], openHandlers = [], formFields = [], rowActions = [], pinColors = [];
  let grouping = null;     // set by a feature to show the list in groups (folders)
  const markers = new Map();       // place id -> pin
  const markerSigs = new Map();    // place id -> what the pin looks like (to redraw only what changed)
  let sorter = null;               // set by a feature: () => null | { compare, flat }
  let activeId = null;
  let draft = null;        // { lat, lng, id } while the form is open
  let draftMarker = null;

  // zoomSnap 0 allows smooth, fractional zoom (needed for pinch).
  const map = L.map('map', { zoomSnap: 0, zoomDelta: 1 }).setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    crossOrigin: true, // proper (non-opaque) responses, so the offline cache stays small
    attribution: `&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ${t('contributors')}`,
  }).addTo(map);

  // Pins live in a cluster group when the plugin is loaded (many nearby places merge into one numbered
  // circle), otherwise in a plain layer group.
  const cluster = L.markerClusterGroup
    ? L.markerClusterGroup({
      showCoverageOnHover: false, maxClusterRadius: 48, disableClusteringAtZoom: 18, spiderfyOnMaxZoom: true,
      iconCreateFunction: (c) => L.divIcon({ className: '', html: `<div class="cluster">${c.getChildCount()}</div>`, iconSize: [38, 38] }),
    })
    : L.layerGroup();
  cluster.addTo(map);
  // Leaflet's own zoom buttons
  for (const [selector, label] of [['.leaflet-control-zoom-in', t('Zoom in')], ['.leaflet-control-zoom-out', t('Zoom out')]]) {
    const button = map.getContainer().querySelector(selector);
    if (button) { button.title = label; button.setAttribute('aria-label', label); }
  }
  const addPins = (list) => (cluster.addLayers ? cluster.addLayers(list) : list.forEach((m) => cluster.addLayer(m)));
  const removePins = (list) => (cluster.removeLayers ? cluster.removeLayers(list) : list.forEach((m) => cluster.removeLayer(m)));

  const pinIcon = (cls = '', color = '') => L.divIcon({
    className: '', html: `<div class="pin ${cls}"${/^#[0-9a-f]{3,8}$/i.test(color) ? ` style="--pin:${color}"` : ''}></div>`,
    iconSize: [22, 22], iconAnchor: [11, 22], popupAnchor: [0, -22],
  });

  // "More" menu: closes after a button is used, on outside click and on Escape.
  moreEl.addEventListener('click', (e) => { if (e.target.closest('#more-menu button')) moreEl.open = false; });
  document.addEventListener('click', (e) => { if (moreEl.open && !moreEl.contains(e.target)) moreEl.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') moreEl.open = false; });

  const setStatus = (text) => { statusEl.textContent = text; };
  store.onError = () => setStatus(t('Could not save your places in this browser (storage is full or blocked).'));

  // ---- rendering -----------------------------------------------------
  const visiblePlaces = () => store.all().filter((p) => filters.every((f) => f(p)));

  function render() {
    refreshHooks.forEach((fn) => fn());
    listEl.replaceChildren();
    const order = sorter ? sorter() : null;
    const shown = order ? [...visiblePlaces()].sort(order.compare) : visiblePlaces();
    const total = store.all().length;
    countEl.textContent = tn(shown.length, '{n} place', '{n} places') + (shown.length !== total ? ' ' + t('(of {total})', { total }) : '');

    // Pins: only add, remove or redraw the ones that changed (fast with hundreds of places).
    // They are always drawn, even for places in a collapsed folder.
    const wanted = new Map();
    for (const p of shown) {
      const color = pinColors.map((fn) => fn(p)).find(Boolean) || '';
      wanted.set(p.id, { p, color, sig: [p.lat, p.lng, p.visited, p.name, color].join('|') });
    }
    const stale = [];
    for (const [id, marker] of markers) {
      if (!wanted.has(id) || markerSigs.get(id) !== wanted.get(id).sig) { stale.push(marker); markers.delete(id); markerSigs.delete(id); }
    }
    if (stale.length) removePins(stale);
    const fresh = [];
    for (const { p, color, sig } of wanted.values()) {
      if (markers.has(p.id)) continue;
      const marker = L.marker([p.lat, p.lng], { icon: pinIcon(p.visited ? 'visited' : '', color), title: p.name, keyboard: false });
      marker.on('click', () => { select(p.id); openPlace(p.id); });
      markers.set(p.id, marker);
      markerSigs.set(p.id, sig);
      fresh.push(marker);
    }
    if (fresh.length) addPins(fresh);

    if (grouping && !(order && order.flat)) renderGrouped(shown);
    else shown.forEach((p) => listEl.append(row(p)));

    if (!listEl.children.length) {
      listEl.append(h('li', { class: 'empty', text: total
        ? t('No places match.')
        : t('Nothing saved yet. Search for somewhere, right-click the map, or import your Google Maps lists.') }));
    }
  }

  function renderGrouped(shown) {
    const groups = new Map();
    for (const p of shown) {
      const g = grouping.groupOf(p) || '';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    }
    for (const g of grouping.extraGroups ? grouping.extraGroups() : []) if (!groups.has(g)) groups.set(g, []);
    for (const g of grouping.order([...groups.keys()])) {
      const items = groups.get(g);
      listEl.append(grouping.header(g, items.length));
      if (!grouping.isCollapsed(g)) items.forEach((p) => listEl.append(row(p)));
    }
  }

  function row(p) {
    const tags = suffixes.flatMap((fn) => [].concat(fn(p) || []))
      .map((s) => (typeof s === 'string' ? { text: s } : s))
      .filter((s) => s.text)
      .map((s) => h('span', { class: `tag ${s.class || ''}`.trim(), text: s.text, title: s.title }));
    const li = h('li', { class: [p.visited ? 'visited' : '', p.id === activeId ? 'active' : ''].join(' ').trim(), 'data-id': p.id },
      h('div', { class: 'name', text: p.name }),
      p.notes ? h('div', { class: 'notes', text: p.notes }) : null,
      tags.length ? h('div', { class: 'tags' }, tags) : null,
      h('div', { class: 'row-actions' },
        h('button', { text: t('Edit'), onclick: (e) => { e.stopPropagation(); editPlace(p); } }),
        h('button', { text: p.visited ? t('Not visited') : t('Visited'), onclick: (e) => { e.stopPropagation(); toggleVisited(p); } }),
        h('button', { class: 'danger', text: t('Delete'), onclick: (e) => { e.stopPropagation(); deletePlace(p); } }),
        rowActions.map((fn) => fn(p))));
    li.addEventListener('click', () => focusPlace(p.id));
    return li;
  }

  function select(id) {
    activeId = id;
    for (const li of listEl.querySelectorAll('li[data-id]')) {
      const on = li.dataset.id === id;
      li.classList.toggle('active', on);
      if (on) li.scrollIntoView({ block: 'nearest' });
    }
  }

  function focusPlace(id) {
    const p = store.get(id);
    if (!p) return;
    select(id);
    events.emit('place-focus', p);
    map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
    setTimeout(() => { if (activeId === id && store.get(id)) openPlace(id); }, 650);
  }

  // Run cb(marker) once the place's pin is on screen (zooming out of a cluster if it is inside one).
  function revealMarker(id, cb) {
    const marker = markers.get(id);
    if (!marker) return;
    if (cluster.zoomToShowLayer) cluster.zoomToShowLayer(marker, () => cb(marker));
    else cb(marker);
  }

  function openPlace(id) {
    const p = store.get(id);
    if (p) openHandlers.forEach((fn) => fn(p));
  }

  function fitAll() {
    const shown = visiblePlaces();
    if (!shown.length) return;
    if (shown.length === 1) { map.setView([shown[0].lat, shown[0].lng], 15); return; }
    map.fitBounds(L.latLngBounds(shown.map((p) => [p.lat, p.lng])).pad(0.2), { maxZoom: 17 });
  }

  // ---- actions on a place ---------------------------------------------
  function editPlace(p) { map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); openForm({ lat: p.lat, lng: p.lng }, p); }
  function toggleVisited(p) { store.update(p.id, { visited: !p.visited }); }
  function openDirections(p) {
    if (directionsHandler) directionsHandler(p);
    else window.open(`https://www.openstreetmap.org/directions?to=${p.lat},${p.lng}`, '_blank', 'noopener');
  }
  function deletePlace(p) {
    const removed = store.delete(p.id);
    if (!removed) return;
    toast(t('Deleted "{name}"', { name: p.name }), { action: t('Undo'), onAction: () => store.insertAt(removed.place, removed.index) });
  }

  // ---- toasts: short messages with an optional button (Undo) ---------------
  const toastsEl = $('toasts');
  // host: where to show it (default: the page; use a dialog's element when the toast comes from inside a modal dialog)
  function toast(text, { action, onAction, duration = 9000, host = null } = {}) {
    let timer = null;
    const close = () => { clearTimeout(timer); el.remove(); };
    const el = h('div', { class: 'toast' }, h('span', { class: 'toast-text', text }),
      action ? h('button', { type: 'button', class: 'toast-action', text: action, onclick: () => { close(); onAction(); } }) : null,
      h('button', { type: 'button', class: 'toast-close', 'aria-label': t('Dismiss'), text: '\u00d7', onclick: close }));
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', () => { timer = setTimeout(close, 4000); });
    (host || toastsEl).append(el);
    while (toastsEl.children.length > 3) toastsEl.firstChild.remove();
    timer = setTimeout(close, duration);
    return { close };
  }

  // ---- add / edit form (in the sidebar, so the map stays usable) -------
  const showCoords = () => { fCoords.textContent = `${draft.lat.toFixed(5)}, ${draft.lng.toFixed(5)}  ${t('(drag the pin to adjust)')}`; };

  function closeForm() {
    if (draftMarker) { draftMarker.remove(); draftMarker = null; }
    draft = null;
    form.hidden = true;
  }

  function openForm(pos, existing = null) {
    closeForm();
    draft = { lat: pos.lat, lng: pos.lng, id: existing ? existing.id : null };
    const source = pos.source || null;
    draftMarker = L.marker([pos.lat, pos.lng], { icon: pinIcon('draft'), draggable: true, zIndexOffset: 1000 }).addTo(map);
    draftMarker.on('dragend', () => { const ll = draftMarker.getLatLng(); draft.lat = ll.lat; draft.lng = ll.lng; showCoords(); });
    fName.value = existing ? existing.name : (pos.name || '');
    fNotes.value = existing ? (existing.notes || '') : '';
    fVisited.checked = Boolean(existing && existing.visited);
    formFields.forEach((f) => f.load(existing, source));
    showCoords();
    form.hidden = false;
    events.emit('form-open');
    fName.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = fName.value.trim();
    if (!name) { fName.focus(); return; }
    const data = { name, notes: fNotes.value.trim(), visited: fVisited.checked, lat: draft.lat, lng: draft.lng };
    for (const f of formFields) Object.assign(data, f.save());
    const id = draft.id;
    closeForm();
    if (id) { store.update(id, data); select(id); }
    else { const created = store.add(data); select(created.id); }
  });
  $('f-cancel').addEventListener('click', closeForm);
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeForm(); });

  map.on('contextmenu', (e) => openForm({ lat: e.latlng.lat, lng: e.latlng.lng }));
  map.getContainer().addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- search ----------------------------------------------------------
  $('search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = queryEl.value.trim();
    if (!query) return;
    setStatus(t('Searching...'));
    try { showResults(await search(query, { viewbox: mapViewbox() })); }
    catch { resultsEl.hidden = true; setStatus(t('Search failed. Check your connection.')); }
  });

  // Places near what the map is showing rank first (a hint only; other results still appear).
  function mapViewbox() {
    try {
      const b = map.getBounds();
      return { west: b.getWest(), north: b.getNorth(), east: b.getEast(), south: b.getSouth() };
    } catch { return null; }
  }

  function showResults(items) {
    resultsEl.replaceChildren();
    if (!items.length) { resultsEl.hidden = true; setStatus(t('No matches. Try a more specific name.')); return; }
    for (const it of items) {
      resultsEl.append(h('li', { text: it.display_name, onclick: () => {
        resultsEl.hidden = true;
        setStatus('');
        map.flyTo([it.lat, it.lng], 16, { duration: 0.6 });
        openForm({ lat: it.lat, lng: it.lng, name: it.name, source: it });
      } }));
    }
    resultsEl.hidden = false;
    setStatus(t('Pick a result to save it.'));
  }

  $('fit').addEventListener('click', fitAll);
  store.onChange(render);

  return {
    L, map, store,
    addToolbarWidget(node, { menu = false } = {}) {
      if (menu) { moreMenuEl.append(node); moreEl.hidden = false; } else toolbarEl.append(node);
      return node;
    },
    addToolbarButton(text, onClick, opts) { return this.addToolbarWidget(h('button', { type: 'button', text, onclick: onClick }), opts); },
    addPinColor: (fn) => pinColors.push(fn),
    addPanel(node) { panelsEl.append(node); return node; },
    addListTool(node) { $('listtools').prepend(node); return node; },
    setPlaceSorter: (fn) => { sorter = fn; },
    toast, focusPlace, revealMarker,
    setDirectionsHandler: (fn) => { directionsHandler = fn; },
    events,
    addPlaceAt: (lat, lng) => openForm({ lat, lng }),
    // move the pin of the form that is open (used by the address box); false when no form is open
    moveDraft(lat, lng) {
      if (!draft || !draftMarker) return false;
      draft.lat = lat; draft.lng = lng; draftMarker.setLatLng([lat, lng]); showCoords();
      return true;
    },
    addBackupSection: (section) => backupSections.push(section),
    addBackupKey: (key) => backupKeys.push(key),
    backupSections: () => backupSections,
    backupKeys: () => backupKeys,
    services,
    addPlaceFilter: (fn) => filters.push(fn),
    addRowSuffix: (fn) => suffixes.push(fn),
    addRowAction: (fn) => rowActions.push(fn),
    addFormField(field) { formExtra.append(field.node); formFields.push(field); },
    setListGrouping: (g) => { grouping = g; },
    addRefreshHook: (fn) => refreshHooks.push(fn),
    addPlaceOpenHandler: (fn) => openHandlers.push(fn),
    getMarker: (id) => markers.get(id),
    refresh: render, fitAll, visiblePlaces, setStatus,
    editPlace, deletePlace, toggleVisited, openDirections,
  };
}
