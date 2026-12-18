// Feature: "Google Maps" buttons. Opens a place in Google Maps in a new tab, to look at photos, reviews or
// anything this app does not show. Adds a button to the selected list row; the popup and Pick for me
// pick the link up from app.services.googleMapsUrl. Remove this file's line in main.js to switch it off.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { googleMapsUrl } from '../core/gmaps.js';

export function register(app) {
  app.services.googleMapsUrl = googleMapsUrl;
  app.addRowAction((p) => h('a', {
    class: 'row-link', href: googleMapsUrl(p), target: '_blank', rel: 'noopener', text: 'Google Maps',
    title: t('Open this place in Google Maps (photos, reviews, more information)'),
    onclick: (e) => e.stopPropagation(),      // do not also select the row
  }));
}
