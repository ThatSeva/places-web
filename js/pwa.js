// PWA plumbing: service worker (offline use) and the "install as app" prompt.
let deferredPrompt = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

// Captured at load time: the browser may fire this before features are ready.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; notify(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; notify(); });

export const canInstall = () => deferredPrompt !== null;
export const onInstallChange = (fn) => listeners.add(fn);

export async function promptInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  notify();
}

// A page that was already controlled by a service worker when it loaded gets a "controllerchange" when a
// newer version takes over: that is the moment to offer a reload. (The very first install is not an update.)
const wasControlled = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
export function onUpdateReady(callback) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wasControlled) callback(); });
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((registration) => {
    if (!registration) return;          // some browsers and settings block service workers
    // installed apps can stay open for days: look for a new version now and then, and when you come back
    const check = () => registration.update().catch(() => {});
    setInterval(check, 6 * 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch((err) => console.warn('Service worker not registered:', err));
}
