import { PlaceStore } from './core/store.js';
import { createApp } from './core/app.js';
import { registerServiceWorker, onUpdateReady } from './pwa.js';
import { t, applyDom } from './core/i18n.js';

// Optional features. Remove a line (or the file) to turn a feature off.
const FEATURES = [
  './features/folders.js',
  './features/tags.js',
  './features/popup.js',
  './features/check.js',
  './features/touchpad.js',
  './features/google-import.js',
  './features/backup.js',
  './features/location.js',
  './features/directions.js',
  './features/google-maps.js',
  './features/sheet.js',
  './features/add-here.js',
  './features/find.js',
  './features/sort.js',
  './features/pick.js',
  './features/details.js',
  './features/address.js',
  './features/install.js',
  './features/language.js',
];

async function start() {
  applyDom();
  if (window.__libsReady) await window.__libsReady;
  if (!window.L) {
    document.getElementById('status').textContent =
      t('The map library (Leaflet) could not be loaded. Connect to the internet once, then reload (or run: python tools/vendor.py).');
    return;
  }
  const app = createApp(new PlaceStore());
  for (const path of FEATURES) {
    try { (await import(path)).register(app); }
    catch (err) {
      console.error(`Feature ${path} failed to load`, err);
      app.setStatus(t('A feature failed to load ({path}). See the browser console.', { path }));
    }
  }
  app.refresh();
  app.fitAll();
  registerServiceWorker();
  onUpdateReady(() => app.toast(t('A new version is ready.'), { action: t('Reload'), onAction: () => location.reload(), duration: 120000 }));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

start();
