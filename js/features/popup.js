// Feature: details popup. Click a pin (or a list row) to see the place's name, list,
// notes and coordinates, with buttons for directions, edit, visited and delete.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { distanceKm, formatDistance } from '../core/geo.js';

export function register(app) {
  app.addPlaceOpenHandler((place) => {
    app.revealMarker(place.id, (marker) => {
      marker.unbindPopup().bindPopup(content(app, place), { minWidth: 220, maxWidth: 320, maxHeight: 420 }).openPopup();
    });
  });
  app.store.onChange(() => app.map.closePopup()); // data changed: the popup would be stale
}

function content(app, place) {
  const here = app.services.location && app.services.location.current();
  const meta = [place.list ? t('Folder: {name}', { name: place.list }) : '', place.visited ? t('Visited') : t('Not visited yet')].filter(Boolean).join('  \u00b7  ');
  return h('div', { class: 'popup' },
    h('div', { class: 'p-name', text: place.name }),
    h('div', { class: 'p-meta', text: meta }),
    here ? h('div', { class: 'p-meta', text: t('{distance} away', { distance: formatDistance(distanceKm(here, place) * 1000) }) }) : null,
    place.check ? h('div', { class: 'p-check', text: t('Location not confirmed: {reason}', { reason: t(place.check) }) }) : null,
    place.tags && place.tags.length ? h('div', { class: 'p-tags', text: place.tags.join('  \u00b7  ') }) : null,
    ...(app.services.popupSections || []).map((section) => section(place)),
    place.notes ? h('div', { class: 'p-notes', text: place.notes }) : h('div', { class: 'p-notes p-meta', text: t('No notes.') }),
    h('div', { class: 'p-coords', text: `${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}` }),
    h('div', { class: 'p-actions' },
      place.check ? h('button', { type: 'button', text: t('Location is correct'), onclick: () => app.store.update(place.id, { check: '' }) }) : null,
      h('button', { type: 'button', text: t('Directions'), onclick: () => app.openDirections(place) }),
      app.services.googleMapsUrl ? h('a', { class: 'btn', href: app.services.googleMapsUrl(place), target: '_blank', rel: 'noopener', text: 'Google Maps',
        title: t('Open this place in Google Maps (photos, reviews, more information)') }) : null,
      h('button', { type: 'button', text: t('Edit'), onclick: () => { app.map.closePopup(); app.editPlace(place); } }),
      h('button', { type: 'button', text: place.visited ? t('Not visited') : t('Visited'), onclick: () => app.toggleVisited(place) }),
      h('button', { type: 'button', class: 'danger', text: t('Delete'), onclick: () => app.deletePlace(place) })));
}
