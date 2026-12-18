// Feature: language. A menu entry to switch between Catalan and English (the page reloads to apply it).
// The choice is remembered, and goes into the backup file.
import { h } from '../core/dom.js';
import { LANGUAGES, language, setLanguage } from '../core/i18n.js';

export function register(app) {
  app.addBackupKey('lang');
  const select = h('select', { 'aria-label': 'Idioma / Language', onchange: () => { setLanguage(select.value); location.reload(); } },
    ...LANGUAGES.map(([code, name]) => new Option(name, code)));
  select.value = language();
  app.addToolbarWidget(h('label', { class: 'menu-field' }, h('span', { text: 'Idioma / Language' }), select), { menu: true });
}
