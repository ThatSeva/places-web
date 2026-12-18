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
import { t } from '../core/i18n.js';

const ROUTING = 'https://routing.openstreetmap.de';
const MODE_KEY = 'directions.mode';
// The routing servers are addressed per vehicle; the URL path always says "driving".
const MODES = [
  { id: 'foot', label: t('Walk'), server: 'routed-foot', google: 'walking' },
  { id: 'bike', label: t('Bike'), server: 'routed-bike', google: 'bicycling' },
  { id: 'car', label: t('Car'), server: 'routed-car', google: 'driving' },
];
const LINE = '#2b6cf0';

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = (bearing) => t('compass:' + COMPASS[Math.round((bearing % 360) / 45) % 8]);

// Turn one routing step into a sentence. Every sentence exists with and without a road name, so that each
// language can word it naturally (no sentences are glued together from pieces).
export function instruction(step) {
  const m = step.maneuver || {};
  const road = step.name;
  const dir = (key) => t('dir:' + key);
  const say = (plain, withRoad, vars) => (road ? t(withRoad, { ...vars, road }) : t(plain, vars));
  const side = m.modifier && m.modifier !== 'straight' ? m.modifier : '';
  switch (m.type) {
    case 'depart': return say('Head {compass}', 'Head {compass} on {road}', { compass: compass(m.bearing_after || 0) });
    case 'arrive': {
      const end = side.replace(/^(slight|sharp) /, '');
      return end === 'left' ? t('Arrive at your destination, on the left') : end === 'right' ? t('Arrive at your destination, on the right') : t('Arrive at your destination');
    }
    case 'turn':
      if (m.modifier === 'uturn') return say('Make a U-turn', 'Make a U-turn on {road}');
      return m.modifier ? say('Turn {dir}', 'Turn {dir} onto {road}', { dir: dir(m.modifier) }) : say('Continue', 'Continue on {road}');
    case 'end of road': return say('At the end of the road, turn {dir}', 'At the end of the road, turn {dir} onto {road}', { dir: dir(m.modifier || 'left') });
    case 'fork': return say('Keep {dir}', 'Keep {dir} onto {road}', { dir: dir(m.modifier || 'straight') });
    case 'merge': return side ? say('Merge {dir}', 'Merge {dir} onto {road}', { dir: dir(side) }) : say('Merge', 'Merge onto {road}');
    case 'on ramp': case 'off ramp': return say('Take the ramp', 'Take the ramp onto {road}');
    case 'roundabout': case 'rotary': case 'roundabout turn':
      return m.exit ? say('At the roundabout, take exit {exit}', 'At the roundabout, take exit {exit} onto {road}', { exit: m.exit })
        : say('At the roundabout, take the exit', 'At the roundabout, take the exit onto {road}');
    case 'exit roundabout': case 'exit rotary': return say('Exit the roundabout', 'Exit the roundabout onto {road}');
    case 'new name': case 'continue': default:
      return side ? say('Continue {dir}', 'Continue {dir} on {road}', { dir: dir(side) }) : say('Continue', 'Continue on {road}');
  }
}

export function register(app) {
  const { map, L } = app;
  let place = null, token = 0, layers = [];
  let mode = MODES.find((m) => m.id === safeGet(MODE_KEY)) || MODES[0];

  const title = h('div', { class: 'route-title' });
  const body = h('div', { class: 'route-body' });
  const links = h('div', { class: 'route-links' });
  const segment = h('div', { class: 'seg', role: 'group', 'aria-label': t('Travel mode') },
    ...MODES.map((m) => h('button', { type: 'button', 'data-mode': m.id, text: m.label, onclick: () => { mode = m; safeSet(MODE_KEY, m.id); load(); } })));
  const panel = h('section', { class: 'route-panel', hidden: true, 'aria-label': t('Directions') },
    h('div', { class: 'route-head' }, title, h('button', { type: 'button', class: 'route-close', 'aria-label': t('Close directions'), text: '\u00d7', onclick: close })),
    segment, body, links);
  app.addPanel(panel);
  app.setDirectionsHandler(open);
  app.addBackupKey(MODE_KEY);
  app.addRowAction((p) => h('button', { type: 'button', text: t('Directions'), onclick: (e) => { e.stopPropagation(); open(p); } }));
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
    title.textContent = t('Directions to {name}', { name: place.name });
    segment.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode.id)));
    links.replaceChildren(googleLink(t('{mode} in Google Maps', { mode: mode.label }), mode.google), googleLink(t('Public transport in Google Maps'), 'transit'));
  }

  function message(text) { body.replaceChildren(h('p', { class: 'route-msg', text })); }

  async function load() {
    const mine = ++token;
    paintChrome();
    clearRoute();
    message(t('Finding your location...'));
    let from;
    try { from = await app.services.location.ensure(); }
    catch (err) { if (mine === token) message(err.message); return; }
    if (mine !== token) return;

    message(t('Finding the route...'));
    const url = `${ROUTING}/${mode.server}/route/v1/driving/${from.lng},${from.lat};${place.lng},${place.lat}?overview=full&geometries=geojson&steps=true`;
    let route;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.code !== 'Ok' || !data.routes || !data.routes.length) throw new Error(data.code || 'no route');
      route = data.routes[0];
    } catch (err) {
      if (mine === token) message(t('Could not get a {mode} route ({error}). Try another way of travelling, or open it in Google Maps below.', { mode: mode.label.toLowerCase(), error: err.message }));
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
        h('span', { class: 'route-from', text: t('from your location, accurate to about {distance}', { distance: formatDistance(from.accuracy || 50) }) })),
      h('ol', { class: 'steps' }, ...steps.map((step) => h('li', { onclick: () => {
        const [lng, lat] = (step.maneuver && step.maneuver.location) || [];
        if (lat != null) map.flyTo([lat, lng], Math.max(map.getZoom(), 17), { duration: 0.5 });
      } },
      h('span', { class: 'step-text', text: instruction(step) }),
      h('span', { class: 'step-dist', text: step.maneuver && step.maneuver.type === 'arrive' ? '' : formatDistance(step.distance) })))));
  }
}
