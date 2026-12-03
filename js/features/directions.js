// Feature: directions. Choose "Directions" on a place (popup or selected row) and a route from your
// location is drawn on the map, with distance, time and turn-by-turn steps for walking, cycling or
// driving. Needs the location feature (it provides your position).
//
// Routes come from the public OpenStreetMap routing service run by FOSSGIS (routing.openstreetmap.de),
// which is free for light personal use and needs no key. Your position and the place's position are
// sent to it for each route. Public transport is not covered by that service, so the panel also links
// to Google Maps, which is opened in a new tab (it knows the current timetables).
import { h } from '../core/dom.js';
import { formatDistance, formatDuration } from '../core/geo.js';

const ROUTING = 'https://routing.openstreetmap.de';
const MODE_KEY = 'directions.mode';
// The routing servers are addressed per vehicle; the URL path always says "driving".
const MODES = [
  { id: 'foot', label: 'Walk', server: 'routed-foot', google: 'walking' },
  { id: 'bike', label: 'Bike', server: 'routed-bike', google: 'bicycling' },
  { id: 'car', label: 'Car', server: 'routed-car', google: 'driving' },
];
const LINE = '#2b6cf0';

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = (bearing) => COMPASS[Math.round((bearing % 360) / 45) % 8];

// Turn one routing step into a sentence.
export function instruction(step) {
  const m = step.maneuver || {};
  const road = step.name ? ` onto ${step.name}` : '';
  const on = step.name ? ` on ${step.name}` : '';
  const side = m.modifier && m.modifier !== 'straight' ? m.modifier : '';
  switch (m.type) {
    case 'depart': return `Head ${compass(m.bearing_after || 0)}${on}`;
    case 'arrive': return side ? `Arrive at your destination, on the ${side.replace(/^(slight|sharp) /, '')}` : 'Arrive at your destination';
    case 'turn': return m.modifier === 'uturn' ? `Make a U-turn${on}` : `Turn ${m.modifier || ''}${road}`.replace('  ', ' ');
    case 'end of road': return `At the end of the road, turn ${m.modifier || ''}${road}`.replace('  ', ' ');
    case 'fork': return `Keep ${m.modifier || 'straight'}${road}`;
    case 'merge': return `Merge${side ? ` ${side}` : ''}${road}`;
    case 'on ramp': case 'off ramp': return `Take the ramp${road}`;
    case 'roundabout': case 'rotary': case 'roundabout turn': return `At the roundabout, take exit ${m.exit || ''}${road}`.replace('exit  ', 'exit ').trim();
    case 'exit roundabout': case 'exit rotary': return `Exit the roundabout${road}`;
    case 'new name': case 'continue': default:
      return side ? `Continue ${side}${on}` : `Continue${on}`;
  }
}

export function register(app) {
  const { map, L } = app;
  let place = null, token = 0, layers = [];
  let mode = MODES.find((m) => m.id === safeGet(MODE_KEY)) || MODES[0];

  const title = h('div', { class: 'route-title' });
  const body = h('div', { class: 'route-body' });
  const links = h('div', { class: 'route-links' });
  const segment = h('div', { class: 'seg', role: 'group', 'aria-label': 'Travel mode' },
    ...MODES.map((m) => h('button', { type: 'button', 'data-mode': m.id, text: m.label, onclick: () => { mode = m; safeSet(MODE_KEY, m.id); load(); } })));
  const panel = h('section', { class: 'route-panel', hidden: true, 'aria-label': 'Directions' },
    h('div', { class: 'route-head' }, title, h('button', { type: 'button', class: 'route-close', 'aria-label': 'Close directions', text: '\u00d7', onclick: close })),
    segment, body, links);
  app.addPanel(panel);
  app.setDirectionsHandler(open);
  app.addBackupKey(MODE_KEY);
  app.addRowAction((p) => h('button', { type: 'button', text: 'Directions', onclick: (e) => { e.stopPropagation(); open(p); } }));
  app.store.onChange(() => { if (place && !app.store.get(place.id)) close(); });

  function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function safeSet(key, value) { try { localStorage.setItem(key, value); } catch { /* blocked */ } }

  function clearRoute() { layers.forEach((l) => l.remove()); layers = []; }

  function close() {
    token++;
    place = null;
    clearRoute();
    panel.hidden = true;
  }

  function open(target) {
    if (!app.services.location) {   // location feature switched off: fall back to the website
      window.open(`https://www.openstreetmap.org/directions?to=${target.lat},${target.lng}`, '_blank', 'noopener');
      return;
    }
    place = target;
    panel.hidden = false;
    app.events.emit('panel-open');
    load();
  }

  function googleLink(label, travelmode) {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}&travelmode=${travelmode}`;
    return h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener', text: label });
  }

  function paintChrome() {
    title.textContent = `Directions to ${place.name}`;
    segment.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode.id)));
    links.replaceChildren(googleLink(`${mode.label} in Google Maps`, mode.google), googleLink('Public transport in Google Maps', 'transit'));
  }

  function message(text) { body.replaceChildren(h('p', { class: 'route-msg', text })); }

  async function load() {
    const mine = ++token;
    paintChrome();
    clearRoute();
    message('Finding your location...');
    let from;
    try { from = await app.services.location.ensure(); }
    catch (err) { if (mine === token) message(err.message); return; }
    if (mine !== token) return;

    message('Finding the route...');
    const url = `${ROUTING}/${mode.server}/route/v1/driving/${from.lng},${from.lat};${place.lng},${place.lat}?overview=full&geometries=geojson&steps=true`;
    let route;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.code !== 'Ok' || !data.routes || !data.routes.length) throw new Error(data.code || 'no route');
      route = data.routes[0];
    } catch (err) {
      if (mine === token) message(`Could not get a ${mode.label.toLowerCase()} route (${err.message}). Try another way of travelling, or open it in Google Maps below.`);
      return;
    }
    if (mine !== token) return;
    drawRoute(route);
    showRoute(route, from);
  }

  function drawRoute(route) {
    const points = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const casing = L.polyline(points, { color: '#ffffff', weight: 9, opacity: 0.9, lineCap: 'round', interactive: false }).addTo(map);
    const line = L.polyline(points, { color: LINE, weight: 5, opacity: 0.95, lineCap: 'round', interactive: false }).addTo(map);
    layers = [casing, line];
    map.fitBounds(line.getBounds().pad(0.15), { maxZoom: 17 });
  }

  function showRoute(route, from) {
    const steps = (route.legs || []).flatMap((leg) => leg.steps || []);
    body.replaceChildren(
      h('div', { class: 'route-sum' },
        h('strong', { text: formatDuration(route.duration) }),
        h('span', { text: formatDistance(route.distance) }),
        h('span', { class: 'route-from', text: `from your location, accurate to about ${formatDistance(from.accuracy || 50)}` })),
      h('ol', { class: 'steps' }, ...steps.map((step) => h('li', { onclick: () => {
        const [lng, lat] = (step.maneuver && step.maneuver.location) || [];
        if (lat != null) map.flyTo([lat, lng], Math.max(map.getZoom(), 17), { duration: 0.5 });
      } },
      h('span', { class: 'step-text', text: instruction(step) }),
      h('span', { class: 'step-dist', text: step.maneuver && step.maneuver.type === 'arrive' ? '' : formatDistance(step.distance) })))));
  }
}
