// Feature: import places from Google Maps exports (Google Takeout).
// Adds an "Import..." button. Parsing lives in google-parsers.js; this file is the dialog
// and the import job.
//
// Where each place goes, in order of trust:
//   1. exact coordinates in the file (Saved Places.json, KML, links with @lat,lng)
//   2. a search by name inside a ~17 km box around the rough location decoded from the place's
//      Google link. The decoded point alone can be several km off, so it only picks the region.
//      If nothing is found (or "quick import" is ticked) the place is saved at that rough point
//      and flagged "check location".
//   3. a lookup by name inside an AREA: the city/country you type, or else the region around
//      coordinates already known. A match outside the area is never added automatically;
//      it is listed with an "Add anyway" button instead (names like "Bar Tomas" exist everywhere).
// Whenever a name matches several distinct places, nothing is guessed: the candidates are listed
// at the end of the import and you choose the right one (or skip).
import { h } from '../core/dom.js';
import { geocodeArea, search } from '../core/search.js';
import { decimal, keep, t, tn } from '../core/i18n.js';
import { detailsFromResult } from '../core/osm.js';
import { parseFile } from './google-parsers.js';

const BATCH = 10;          // save and redraw every this many new places
const MAX_AUTO_SPAN = 8;   // degrees; wider than this and the area must be typed
const BOX_LAT = 0.15, BOX_LNG = 0.2;   // half-size of the search box around a link location (~17 km)
const DISTINCT_KM = 0.3;   // matches closer than this are the same place
const MAX_CHOICES = 5;     // candidates shown per place

const hasCoords = (it) => it.lat != null && it.lng != null && !(it.lat === 0 && it.lng === 0);
const inside = (box, lat, lng) => lat >= box.south && lat <= box.north && lng >= box.west && lng <= box.east;
// source = the search result the place was matched to: its OpenStreetMap id, hours and contact details come along
const record = (it, lat, lng, check = '', source = null) => {
  const details = detailsFromResult(source);
  return { name: it.name, notes: it.notes, visited: false, lat, lng, list: it.list, url: it.url, check,
    ...(source && source.osm ? { osm: source.osm } : {}), ...(details ? { details } : {}) };
};

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

// Keep one result per physical place (the map data often lists the same venue twice).
function distinctPlaces(results) {
  const out = [];
  for (const r of results) if (!out.some((o) => distanceKm(o, r) <= DISTINCT_KM)) out.push(r);
  return out;
}

function pad(box, factor, minDeg) {
  const dLat = Math.max((box.north - box.south) * factor, minDeg);
  const dLng = Math.max((box.east - box.west) * factor, minDeg);
  return { south: box.south - dLat, north: box.north + dLat, west: box.west - dLng, east: box.east + dLng };
}

function boxAround(points) {
  const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
  return { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) };
}

export function register(app) {
  app.addToolbarButton(t('Import...'), () => openDialog(app), { menu: true });
}

// The area to search in: typed text, else the region around known coordinates.
async function resolveArea(app, fresh, text) {
  if (text) {
    const found = await geocodeArea(text);
    if (!found) { const err = new Error(t('Could not find "{text}". Try a city or country name.', { text })); err.notFound = true; throw err; }
    const box = found.bbox || { south: found.lat - 0.1, north: found.lat + 0.1, west: found.lng - 0.1, east: found.lng + 0.1 };
    return { box: pad(box, 0.25, 0.05), label: found.display_name };
  }
  const points = [...fresh.filter(hasCoords), ...app.store.all()].map((p) => ({ lat: p.lat, lng: p.lng }));
  if (!points.length) return null;
  const box = boxAround(points);
  if (box.north - box.south > MAX_AUTO_SPAN || box.east - box.west > MAX_AUTO_SPAN) return null;
  return { box: pad(box, 0.25, 0.5), label: t('the region around your saved places') };
}

// Find a place by name near its (rough) link location. Returns one of:
//   { kind: 'one', lat, lng }        a single match
//   { kind: 'many', candidates }     several distinct places, closest to the link first
//   { kind: 'rough', lat, lng, check } nothing found: the rough link position
async function locateNearLink(it) {
  const near = it.near;
  const box = { west: near.lng - BOX_LNG, east: near.lng + BOX_LNG, south: near.lat - BOX_LAT, north: near.lat + BOX_LAT };
  const shorter = it.name.replace(/\s+[-\u2013|(].*$/, '').trim();   // "Name - Pizzeria" -> "Name"
  for (const query of shorter && shorter !== it.name ? [it.name, shorter] : [it.name]) {
    const found = (await search(query, { limit: 8, viewbox: box, bounded: true })).filter((r) => inside(box, r.lat, r.lng));
    if (!found.length) continue;
    found.sort((a, b) => distanceKm(a, near) - distanceKm(b, near));
    const places = distinctPlaces(found);
    return places.length === 1 ? { kind: 'one', lat: places[0].lat, lng: places[0].lng, source: places[0] }
      : { kind: 'many', candidates: places.slice(0, MAX_CHOICES) };
  }
  return { kind: 'rough', lat: near.lat, lng: near.lng, check: keep('rough position from the Google link, not found by name') };
}

function openDialog(app) {
  let files = [], running = false, cancelled = false, chosen = false;

  const fileInput = h('input', { type: 'file', multiple: true, accept: '.csv,.json,.geojson,.kml',
    onchange: () => { files = [...fileInput.files]; } });
  const areaInput = h('input', { type: 'text', placeholder: t('Area, e.g. Barcelona, Spain'), 'aria-label': t('Area') });
  const quickBox = h('input', { type: 'checkbox' });
  const bar = h('progress', { value: 0, max: 1, hidden: true });
  const status = h('div', { class: 'import-status', 'aria-live': 'polite' });
  const log = h('ul', { class: 'import-log' });
  const reviewBox = h('div', { class: 'import-review' });
  const startBtn = h('button', { type: 'button', class: 'primary', text: t('Start import'), onclick: start });
  const note = (text) => { const li = h('li', { text }); log.append(li); return li; };

  const dlg = h('dialog', { class: 'import-dialog' },
    h('h2', { text: t('Import from Google Maps') }),
    h('p', { text: t('Export your lists at takeout.google.com (choose "Saved" and/or "Maps (your places)"), unzip, then choose the files here. Accepted: .csv, .json, .geojson, .kml.') }),
    fileInput,
    h('p', { text: t('Each place is searched by name in the region its Google link points to, about a second per place. For places without such a link, type a city or country so names like "Bar Tomas" are matched inside it; leave empty to use the region around places you already have. If a name matches several places you will be asked to choose.') }),
    areaInput,
    h('label', { class: 'check', style: 'margin-top:8px' }, quickBox, ' ' + t('Quick import: skip the search and use the rough position from the link (often several km off)')),
    h('div', { class: 'row', style: 'margin-top:12px' }, startBtn, h('button', { type: 'button', text: t('Close'), onclick: () => dlg.close() })),
    bar, status, log, reviewBox);
  dlg.addEventListener('close', () => { cancelled = true; dlg.remove(); if (chosen) app.fitAll(); });
  document.body.append(dlg);
  dlg.showModal();

  // ---- choosing between several matches --------------------------------
  function showReview(review) {
    reviewBox.replaceChildren();
    if (!review.length) return;
    const heading = h('h3');
    const update = () => {
      const left = reviewBox.querySelectorAll('.review-item').length;
      if (!left) { reviewBox.replaceChildren(); status.textContent = t('All choices made.'); return; }
      heading.textContent = t('Choose the right place ({n} left)', { n: left });
    };
    reviewBox.append(heading, h('p', { text: 'These names matched more than one place. Pick the correct one for each, or skip it. Anything left undecided is not imported; running the import again will ask again.' }));
    for (const entry of review) {
      const block = h('div', { class: 'review-item' },
        h('div', { class: 'review-name', text: entry.it.list ? `${entry.it.name}  (${entry.it.list})` : entry.it.name }));
      for (const c of entry.candidates) {
        const away = entry.it.near ? `  \u00b7  ${t("{km} km from the link's location", { km: decimal(distanceKm(c, entry.it.near)) })}` : '';
        block.append(h('div', { class: 'review-option' },
          h('div', { class: 'review-text', text: c.display_name + away }),
          h('a', { class: 'btn', href: `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=18/${c.lat}/${c.lng}`, target: '_blank', rel: 'noopener', text: t('View map') }),
          h('button', { type: 'button', text: t('Choose'), onclick: () => {
            app.store.addMany([record(entry.it, c.lat, c.lng, '', c)]);
            chosen = true;
            block.remove();
            update();
          } })));
      }
      block.append(h('button', { type: 'button', text: t('Skip this place'), onclick: () => { block.remove(); update(); } }));
      reviewBox.append(block);
    }
    update();
  }

  async function start() {
    if (running) return;
    running = true; startBtn.disabled = true;
    try { await run(); } finally { running = false; startBtn.disabled = false; }
  }

  async function run() {
    if (!files.length) { status.textContent = t('Choose at least one file first.'); return; }
    log.replaceChildren();
    reviewBox.replaceChildren();
    status.textContent = '';

    let items = [];
    for (const file of files) {
      try {
        const got = await parseFile(file);
        if (!got.length) note(t('No places found in {name}', { name: file.name }));
        items = items.concat(got);
      } catch (err) { note(t('Could not read {name}: {error}', { name: file.name, error: err.message })); }
    }

    // Skip places that are already saved (same link, or same name in the same list).
    const existing = app.store.all();
    const urls = new Set(existing.map((p) => p.url).filter(Boolean));
    const names = new Set(existing.map((p) => `${p.list || ''}\u0000${p.name.toLowerCase()}`));
    const fresh = [];
    for (const it of items) {
      const key = `${it.list}\u0000${it.name.toLowerCase()}`;
      if ((it.url && urls.has(it.url)) || names.has(key)) continue;
      if (it.url) urls.add(it.url);
      names.add(key);
      fresh.push(it);
    }
    const skipped = items.length - fresh.length;
    if (!fresh.length) {
      status.textContent = skipped ? t('Nothing new to import ({n} already saved).', { n: skipped }) : t('No places found.');
      return;
    }

    // Places with neither coordinates nor a link location need an area to look in.
    let area = null;
    if (fresh.some((it) => !hasCoords(it) && !it.near)) {
      status.textContent = t('Finding the area...');
      try { area = await resolveArea(app, fresh, areaInput.value.trim()); }
      catch (err) { status.textContent = err.notFound ? err.message : t('Could not look up that area. Check your connection.'); return; }
      if (!area) {
        status.textContent = t('Type a city or country in the Area box first, so places are matched in the right region.');
        return;
      }
      note(t('Matching places without a link location inside: {area}', { area: area.label }));
    }
    const areaText = areaInput.value.trim();
    const quick = quickBox.checked;

    cancelled = false;
    bar.hidden = false; bar.max = fresh.length; bar.value = 0;
    let added = 0, missing = 0, far = 0, byName = 0, rough = 0, errors = 0, abort = '', pending = [];
    const review = [];
    const flush = () => { if (pending.length) { app.store.addMany(pending); pending = []; } };
    const save = (it, lat, lng, check = '', source = null) => { pending.push(record(it, lat, lng, check, source)); added++; if (pending.length >= BATCH) flush(); };

    for (let i = 0; i < fresh.length && !cancelled; i++) {
      const it = fresh[i];
      status.textContent = t('Importing {i} of {total}: {name}', { i: i + 1, total: fresh.length, name: it.name });
      bar.value = i;
      if (hasCoords(it)) { save(it, it.lat, it.lng); continue; }

      if (it.near) {                       // rough location decoded from the Google link
        let result;
        if (quick) {
          result = { kind: 'rough', lat: it.near.lat, lng: it.near.lng, check: keep('rough position from the Google link (quick import)') };
        } else {
          try { result = await locateNearLink(it); errors = 0; }
          catch {
            errors++;
            if (errors >= 3) { abort = t('Lost the connection to the search service.'); break; }
            result = { kind: 'rough', lat: it.near.lat, lng: it.near.lng, check: keep('rough position from the Google link, the search failed') };
          }
        }
        if (result.kind === 'many') { review.push({ it, candidates: result.candidates }); continue; }
        if (result.kind === 'rough') { rough++; save(it, result.lat, result.lng, result.check); }
        else { byName++; save(it, result.lat, result.lng, '', result.source); }
        continue;
      }

      let results = [];
      try {
        results = await search(it.name, { limit: 8, hint: areaText, viewbox: area.box });
        errors = 0;
      } catch {
        errors++;
        if (errors >= 3) { abort = t('Lost the connection to the search service.'); break; }
        continue;
      }
      const inArea = distinctPlaces(results.filter((r) => inside(area.box, r.lat, r.lng)));
      if (inArea.length === 1) {
        save(it, inArea[0].lat, inArea[0].lng, '', inArea[0]);
      } else if (inArea.length > 1) {
        review.push({ it, candidates: inArea.slice(0, MAX_CHOICES) });
      } else if (results.length) {
        far++;
        const candidate = results[0];
        const li = note(t('Not added, the only matches are outside the area: {name} ({place})', { name: it.name, place: candidate.display_name }) + ' ');
        li.append(h('button', { type: 'button', text: t('Add anyway'), onclick: () => {
          app.store.addMany([record(it, candidate.lat, candidate.lng, '', candidate)]);
          li.textContent = t('Added anyway: {name}', { name: it.name });
        } }));
      } else {
        missing++;
        note(t('Not found: {name} ({list})', { name: it.name, list: it.list }));
      }
    }

    flush();
    app.fitAll();
    bar.value = bar.max;
    const parts = [t('{n} added', { n: added })];
    if (byName) parts.push(t('{n} found by name near their Google link', { n: byName }));
    if (rough) parts.push(t('{n} placed only roughly, marked "check location"', { n: rough }));
    if (skipped) parts.push(t('{n} already saved', { n: skipped }));
    if (far) parts.push(t('{n} matched outside the area', { n: far }));
    if (missing) parts.push(t('{n} not found', { n: missing }));
    if (review.length) parts.push(t('{n} need your choice (below)', { n: review.length }));
    status.textContent = `${abort || (cancelled ? t('Stopped.') : t('Done.'))} ${parts.join(', ')}.`;
    if (missing || far) note(t('Tip: search for these by name in the sidebar and save them by hand.'));
    if (rough) note(t('Places tagged "check location" may be off: open one and use Edit to drag its pin, or "Location is correct" if it is fine.'));
    showReview(review);
  }
}
