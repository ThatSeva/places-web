// Feature: touchpad controls.
//   two-finger scroll        pans the map (Shift + scroll pans sideways)
//   pinch / Ctrl + scroll    zooms around the pointer
//   "Wheel zooms" checkbox   makes a plain mouse wheel zoom instead (saved between visits)
// Arrow keys, + / - and double-click zoom come from the map itself.
// Pinch reaches the page as Ctrl + scroll in Chrome, Edge and Firefox on Windows,
// and on Linux where the browser supports touchpad gestures.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';

const PINCH_ZOOM_PER_PX = 0.012;  // zoom levels per pixel of pinch movement
const WHEEL_ZOOM_PER_PX = 0.01;   // zoom levels per pixel when "Wheel zooms" is on
const MAX_STEP = 1;               // never zoom more than this per event
const MIN_ZOOM = 2;
const SETTING = 'settings.wheelZooms';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

export function register(app) {
  const { map } = app;
  app.addBackupKey(SETTING);
  let wheelZooms = false;
  try { wheelZooms = localStorage.getItem(SETTING) === '1'; } catch { /* storage blocked */ }

  const box = h('input', { type: 'checkbox', checked: wheelZooms, onchange: () => {
    wheelZooms = box.checked;
    try { localStorage.setItem(SETTING, wheelZooms ? '1' : '0'); } catch { /* ignore */ }
  } });
  app.addToolbarWidget(h('label', { class: 'check', title: t('Mouse wheel zooms instead of moving the map') }, box, ' ' + t('Wheel zooms')), { menu: true });

  map.scrollWheelZoom.disable(); // replaced by the handler below

  function zoomBy(dz, event) {
    const target = clamp(map.getZoom() + clamp(dz, -MAX_STEP, MAX_STEP), MIN_ZOOM, map.getMaxZoom());
    map.setZoomAround(map.mouseEventToContainerPoint(event), target, { animate: false });
  }

  map.getContainer().addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1; // lines / pages -> pixels
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    if (e.ctrlKey) { zoomBy(-dy * PINCH_ZOOM_PER_PX, e); return; }          // pinch
    if (wheelZooms && !e.shiftKey) { zoomBy(-dy * WHEEL_ZOOM_PER_PX, e); return; }
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }                              // Shift + scroll = sideways
    map.panBy([dx, dy], { animate: false });
  }, { passive: false });
}
