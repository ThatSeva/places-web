// Feature: opening hours and contact details (phone, website, email, address).
//   - shown in a place's popup, with "Open now / Closed now" worked out from the hours
//   - filled in automatically when you save a place from a search result or an import
//   - "Find hours and contact details" in the popup looks a place up on OpenStreetMap;
//     "Find hours and contacts..." in the More menu does it for every place that has none yet
//   - a "Contact and hours" section in the add/edit form to type or fix them yourself
// The data comes from OpenStreetMap, which volunteers maintain: many places have no hours or phone.
// "Open now" uses this device's clock and ignores public holidays.
import { h } from '../core/dom.js';
import { distanceKm } from '../core/geo.js';
import { parseHours, statusAt, describeStatus, weeklyLines } from '../core/hours.js';
import { detailsFromResult, webAddress } from '../core/osm.js';
import { search } from '../core/search.js';
import { t, tn } from '../core/i18n.js';

const parsedCache = new Map();
const parsedHours = (text) => { if (!parsedCache.has(text)) parsedCache.set(text, parseHours(text)); return parsedCache.get(text); };

export function register(app) {
  const hoursOf = (p) => (p.details && p.details.hours ? parsedHours(p.details.hours) : null);
  app.services.hours = {
    isOpenNow: (p) => { const parsed = hoursOf(p); return parsed ? statusAt(parsed).open : null; },
    describe: (p) => { const parsed = hoursOf(p); return parsed ? describeStatus(statusAt(parsed)) : ''; },
  };
  app.addRowSuffix((p) => (app.services.hours.isOpenNow(p) ? { text: t('Open now'), class: 'open' } : ''));
  if (!app.services.popupSections) app.services.popupSections = [];
  app.services.popupSections.push((place) => popupSection(place));
  app.addToolbarButton(t('Find hours and contacts...'), openBulk, { menu: true });

  // ---- finding details on OpenStreetMap ----------------------------------
  // The place on OpenStreetMap with the same name, within about 300 m of the pin.
  async function lookup(place) {
    const box = { west: place.lng - 0.004, east: place.lng + 0.004, south: place.lat - 0.003, north: place.lat + 0.003 };
    const shorter = place.name.replace(/\s+[-\u2013|(].*$/, '').trim();
    for (const query of shorter && shorter !== place.name ? [place.name, shorter] : [place.name]) {
      const near = (await search(query, { limit: 6, viewbox: box, bounded: true })).filter((r) => distanceKm(r, place) <= 0.3)
        .sort((a, b) => distanceKm(a, place) - distanceKm(b, place));
      const best = near.find((r) => detailsFromResult(r)) || near[0];
      if (best) return { osm: best.osm, details: detailsFromResult(best) };
    }
    return null;
  }

  const fieldsFor = (found) => (found && found.details
    ? { osm: found.osm, details: found.details }
    : { ...(found && found.osm ? { osm: found.osm } : {}), details: { none: true, fetched: Date.now() } });

  async function findFor(place) {
    app.toast(t('Looking up "{name}"...', { name: place.name }), { duration: 3000 });
    try {
      const found = await lookup(place);
      app.store.update(place.id, fieldsFor(found));
      app.toast(found && found.details ? t('Found details for "{name}".', { name: place.name }) : t('Nothing about "{name}" on OpenStreetMap.', { name: place.name }), { duration: 5000 });
      app.focusPlace(place.id);
    } catch {
      app.toast(t('Could not reach OpenStreetMap. Check your connection and try again.'), { duration: 6000 });
    }
  }

  // ---- popup section -------------------------------------------------------
  const line = (label, content) => h('div', { class: 'p-line' }, h('span', { class: 'p-label', text: label }), content);
  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

  function hoursBlock(raw, parsed) {
    if (!parsed) return line(t('Hours'), raw);
    return h('details', { class: 'p-hours' },
      h('summary', { text: t('Opening hours') }),
      ...weeklyLines(parsed).map((l) => h('div', { class: 'p-hours-row' }, h('span', { text: l.days }), h('span', { text: l.text }))),
      h('div', { class: 'p-meta', text: parsed.holidays ? t("Open/closed uses this device's clock; public holidays may differ.") : t("Open/closed uses this device's clock.") }));
  }

  function popupSection(place) {
    const d = place.details;
    if (!d || d.none) {
      return h('div', { class: 'p-details' },
        d && d.none ? h('div', { class: 'p-meta', text: t('No hours or contact details found on OpenStreetMap.') }) : null,
        h('button', { type: 'button', text: d && d.none ? t('Look again') : t('Find hours and contact details'), onclick: () => findFor(place) }));
    }
    const parsed = d.hours ? parsedHours(d.hours) : null;
    const status = parsed ? statusAt(parsed) : null;
    return h('div', { class: 'p-details' },
      status ? h('div', { class: 'p-open' }, h('span', { class: `state ${status.open ? 'on' : 'off'}` }),
        h('strong', { text: status.open ? t('Open now') : t('Closed now') }), h('span', { class: 'p-meta', text: describeStatus(status) })) : null,
      d.hours ? hoursBlock(d.hours, parsed) : null,
      d.phone ? line(t('Phone'), h('span', {}, ...d.phone.split(';').map((n, i) => [i ? ', ' : '', h('a', { href: `tel:${n.replace(/[^\d+]/g, '')}`, text: n.trim() })]).flat())) : null,
      d.website ? line(t('Website'), h('a', { href: d.website, target: '_blank', rel: 'noopener', text: hostOf(d.website) })) : null,
      d.email ? line(t('Email'), h('a', { href: `mailto:${d.email}`, text: d.email })) : null,
      d.address ? line(t('Address'), d.address) : null,
      h('div', { class: 'p-meta p-source' }, (d.source === 'osm' ? t('From OpenStreetMap') : t('Added by you')) + ' ',
        d.source === 'osm' ? h('button', { type: 'button', class: 'linklike', text: t('Update'), onclick: () => findFor(place) }) : null));
  }

  // ---- form fields: type or fix the details yourself --------------------------
  const phone = h('input', { type: 'text', placeholder: t('Phone'), 'aria-label': t('Phone') });
  const website = h('input', { type: 'text', placeholder: t('Website'), 'aria-label': t('Website') });
  const hours = h('input', { type: 'text', placeholder: t('Hours, e.g. Mo-Fr 09:00-18:00; Sa 10:00-14:00'), 'aria-label': t('Opening hours') });
  let existing = null, base = null, osm = '';
  app.addFormField({
    node: h('details', { class: 'detail-fields' }, h('summary', { text: t('Contact and hours') }), phone, website, hours,
      h('div', { class: 'p-meta', text: t('Hours use the OpenStreetMap format (Mo-Fr 09:00-18:00); anything else is shown as typed.') })),
    load(place, source) {
      existing = place ? place.details || null : null;
      base = place ? (existing && !existing.none ? existing : null) : detailsFromResult(source);
      osm = place ? place.osm || '' : (source && source.osm) || '';
      phone.value = (base && base.phone) || '';
      website.value = (base && base.website) || '';
      hours.value = (base && base.hours) || '';
    },
    save() {
      const typed = { phone: phone.value.trim(), website: webAddress(website.value), hours: hours.value.trim() };
      const was = base || {};
      const changed = (was.phone || '') !== typed.phone || (was.website || '') !== typed.website || (was.hours || '') !== typed.hours;
      const keep = { email: was.email || '', address: was.address || '' };
      const hasAny = Object.values(typed).some(Boolean) || keep.email || keep.address;
      return {
        ...(osm ? { osm } : {}),
        details: hasAny
          ? { ...was, ...typed, source: changed ? 'manual' : (was.source || 'manual'), fetched: was.fetched || Date.now() }
          : (existing && existing.none ? existing : undefined),
      };
    },
  });

  // ---- bulk lookup -----------------------------------------------------------------
  function openBulk() {
    let cancelled = false, running = false;
    const todo = () => app.store.all().filter((p) => !p.details);
    const intro = h('p');
    const bar = h('progress', { value: 0, max: 1, hidden: true });
    const status = h('div', { class: 'import-status', 'aria-live': 'polite' });
    const start = h('button', { type: 'button', class: 'primary', text: t('Start'), onclick: run });
    const dlg = h('dialog', { class: 'details-dialog' },
      h('h2', { text: t('Find hours and contacts') }), intro,
      h('div', { class: 'row', style: 'margin-top:12px' }, start, h('button', { type: 'button', text: t('Close'), onclick: () => dlg.close() })),
      bar, status);
    const describe = () => { const n = todo().length; intro.textContent = n ? tn(n, '{n} place has no hours or contact details yet. Each one is looked up on OpenStreetMap, about a second per place. Places it knows nothing about are remembered, so they are not asked again.', '{n} places have no hours or contact details yet. Each one is looked up on OpenStreetMap, about a second per place. Places it knows nothing about are remembered, so they are not asked again.') : t('Every place has already been looked up.'); start.disabled = !n; };
    dlg.addEventListener('close', () => { cancelled = true; dlg.remove(); });
    describe();
    document.body.append(dlg);
    dlg.showModal();

    async function run() {
      if (running) return;
      running = true; start.disabled = true; cancelled = false;
      const list = todo();
      bar.hidden = false; bar.max = list.length; bar.value = 0;
      const pending = new Map();
      let found = 0, empty = 0, errors = 0;
      const flush = () => { if (pending.size) { const batch = new Map(pending); pending.clear(); app.store.updateWhere((p) => batch.has(p.id), (p) => batch.get(p.id)); } };
      for (let i = 0; i < list.length && !cancelled; i++) {
        status.textContent = t('Looking up {i} of {total}: {name}', { i: i + 1, total: list.length, name: list[i].name });
        bar.value = i;
        try {
          const result = await lookup(list[i]);
          errors = 0;
          pending.set(list[i].id, fieldsFor(result));
          if (result && result.details) found++; else empty++;
          if (pending.size >= 10) flush();
        } catch {
          if (++errors >= 3) { status.textContent = t('Lost the connection to OpenStreetMap. Run it again later; it continues with the places that are left.'); break; }
        }
      }
      flush();
      bar.value = bar.max;
      if (errors < 3) status.textContent = `${cancelled ? t('Stopped.') : t('Done.')} ${t('Details found for {found}; {empty} had nothing on OpenStreetMap.', { found: tn(found, '{n} place', '{n} places'), empty })}`;
      running = false;
      describe();
    }
  }
}
