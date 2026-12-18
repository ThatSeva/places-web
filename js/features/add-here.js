// Feature: "add a place here" button. On a phone there is no right-click, so a round + button on the map
// opens the add-a-place form with its pin at the middle of the map. Drag the pin to fine-tune it.
// (Shown on touch screens and small windows only; on a computer you right-click the map.)
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';

const PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

export function register(app) {
  const button = h('button', { type: 'button', class: 'map-btn add-here', title: t('Add a place at the middle of the map'),
    'aria-label': t('Add a place at the middle of the map'),
    onclick: () => { const c = app.map.getCenter(); app.addPlaceAt(c.lat, c.lng); } });
  button.innerHTML = PLUS;
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'contextmenu', 'wheel']) {
    button.addEventListener(type, (e) => e.stopPropagation());
  }
  app.map.getContainer().append(button);
  // the first hint says "right-click"; a touch screen has no right-click
  const status = document.getElementById('status');
  if (window.matchMedia('(hover: none)').matches && status.textContent === t('Type to filter, Enter to search, right-click to add.')) status.textContent = t('Type to filter, Enter to search, tap + to add.');
}
