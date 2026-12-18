// Feature: your location. A button on the map shows where you are (blue dot with an accuracy
// circle) and keeps it up to date while it is on. Other features get your position through
// app.services.location: { current(), ensure() }.
// Your position stays in this page: it is never saved, and it is only sent anywhere when you ask
// for directions (to the routing service, as the start point of the route).
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';

const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
const message = (code) => (code === 1 ? t('Location is blocked. Allow it for this site in your browser settings to see where you are.')
  : code === 2 ? t('Your location is not available right now.')
    : code === 3 ? t('Finding your location took too long. Try again.') : t('Could not get your location.'));

export function register(app) {
  const { map, L } = app;
  let pos = null;                  // { lat, lng, accuracy, time }
  let watchId = null;
  let marker = null, ring = null;
  let waiting = [];                // promises waiting for the first fix
  let noted = false;               // a "temporarily unavailable" message is showing
  const listeners = [];            // called with the position on every new fix

  const button = h('button', { type: 'button', class: 'map-btn locate', title: t('Show my location'),
    'aria-label': t('Show my location'), 'aria-pressed': 'false' });
  button.innerHTML = ICON;
  // keep clicks, scrolling and gestures on the button from reaching the map
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'contextmenu', 'wheel']) {
    button.addEventListener(type, (e) => e.stopPropagation());
  }
  map.getContainer().append(button);

  function draw(first) {
    const at = [pos.lat, pos.lng];
    if (!marker) {
      marker = L.marker(at, { icon: L.divIcon({ className: '', html: '<div class="me-wrap"><div class="me-dot"></div></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(map);
      ring = L.circle(at, { radius: pos.accuracy || 50, weight: 1, color: '#2b6cf0', fillColor: '#2b6cf0', fillOpacity: 0.12, interactive: false }).addTo(map);
    } else {
      marker.setLatLng(at);
      ring.setLatLng(at);
      ring.setRadius(pos.accuracy || 50);
    }
    if (first) map.flyTo(at, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }

  function onFix(p) {
    if (noted) { app.setStatus(''); noted = false; }
    const first = pos === null;
    pos = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, time: Date.now() };
    draw(first);
    listeners.forEach((fn) => fn(pos, first));
    waiting.forEach((w) => w.resolve(pos));
    waiting = [];
  }

  function onError(err) {
    const text = message(err.code);
    // A short signal drop while you are being tracked is normal: keep watching and recover by itself.
    // Stop only when permission is refused, or when there has never been a position.
    if (err.code !== 1 && pos !== null) { app.setStatus(t('Your location is temporarily unavailable.')); noted = true; return; }
    app.setStatus(text);
    waiting.forEach((w) => w.reject(new Error(text)));
    waiting = [];
    stop();
  }

  const watch = () => navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  let paused = false;              // tracking is on, but suspended while the page is in the background

  function start() {
    if (watchId !== null || paused) return;
    if (!navigator.geolocation) { app.setStatus(t('This browser cannot share your location.')); return; }
    button.setAttribute('aria-pressed', 'true');
    watchId = watch();
  }

  // Phones should not keep the GPS busy while the app is out of sight: pause, and pick up again on return.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      paused = true;
    } else if (document.visibilityState === 'visible' && paused) {
      paused = false;
      watchId = watch();
    }
  });

  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    paused = false;
    pos = null;                      // never keep a position that is no longer being updated
    if (marker) { marker.remove(); marker = null; }
    if (ring) { ring.remove(); ring = null; }
    button.setAttribute('aria-pressed', 'false');
    listeners.forEach((fn) => fn(null, false));
  }

  button.addEventListener('click', () => { if (watchId === null && !paused) start(); else stop(); });

  app.services.location = {
    current: () => pos,
    onUpdate: (fn) => listeners.push(fn),
    // Position now: turns the location dot on if needed, and waits for the first fix.
    ensure() {
      if (pos) return Promise.resolve(pos);
      return new Promise((resolve, reject) => { waiting.push({ resolve, reject }); start(); });
    },
  };
}
