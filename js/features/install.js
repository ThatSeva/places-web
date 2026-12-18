// Feature: "Install app" button. Chrome and Edge (Windows, Linux, Android) can install this
// page as an app with its own window and icon. The button only appears when that is possible.
import { canInstall, onInstallChange, promptInstall } from '../pwa.js';
import { t } from '../core/i18n.js';

const HINT_KEY = 'install.hinted';
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

export function register(app) {
  const button = app.addToolbarButton(t('Install app'), promptInstall, { menu: true });
  const sync = () => { button.hidden = !canInstall(); };
  onInstallChange(sync);
  sync();

  // iPhone and iPad (Safari) never offer an install prompt: show the steps once, and keep them in the menu.
  if (isIos() && !isInstalled()) {
    const steps = () => app.toast(t('To install this app: tap the Share button in Safari, then "Add to Home Screen".'), { duration: 25000 });
    app.addToolbarButton(t('How to install'), steps, { menu: true });
    let shown = false;
    try { shown = localStorage.getItem(HINT_KEY) === '1'; } catch { /* storage blocked */ }
    if (!shown) {
      setTimeout(() => { steps(); try { localStorage.setItem(HINT_KEY, '1'); } catch { /* ignore */ } }, 3000);
    }
  }
}
