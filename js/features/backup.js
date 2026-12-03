// Feature: backup. "Export" saves everything to one file: places, folders (with colors, even empty ones),
// the tag library and your settings. "Restore" merges such a file back in (nothing is overwritten or
// deleted), so it can move your data to another browser or phone. On phones "Share backup" sends the
// file to Files, Drive, email and so on. Files from older versions (just a list of places) still restore.
// Your data lives only in this browser, so a gentle reminder suggests a backup now and then.
import { h } from '../core/dom.js';

const LAST_KEY = 'backup.last';          // when you last exported
const REMIND_KEY = 'backup.reminded';    // when the reminder last appeared
const DAY = 86400000;

const read = (key) => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
const write = (key, value) => { try { localStorage.setItem(key, String(value)); } catch { /* storage blocked */ } };

export function register(app) {
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: restore });
  document.body.append(picker);

  // ---- building and reading the file -------------------------------------
  function snapshot() {
    const sections = {};
    for (const s of app.backupSections()) sections[s.key] = s.export();
    const settings = {};
    for (const key of app.backupKeys()) { try { const v = localStorage.getItem(key); if (v !== null) settings[key] = v; } catch { /* ignore */ } }
    return { app: 'saved-places', version: 2, exported: new Date().toISOString(), places: app.store.all(), sections, settings };
  }

  const fileName = () => `saved-places-${new Date().toISOString().slice(0, 10)}.json`;
  const makeBlob = () => new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });

  function exportPlaces() {
    if (!app.store.all().length) { app.setStatus('Nothing to export yet.'); return; }
    const link = h('a', { href: URL.createObjectURL(makeBlob()), download: fileName() });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    write(LAST_KEY, Date.now());
    app.setStatus(`Exported ${app.store.all().length} places, with your folders, tags and settings.`);
  }

  async function shareBackup() {
    if (!app.store.all().length) { app.setStatus('Nothing to share yet.'); return; }
    const file = new File([makeBlob()], fileName(), { type: 'application/json' });
    try {
      await navigator.share({ files: [file], title: 'Saved Places backup' });
      write(LAST_KEY, Date.now());
      app.setStatus('Backup shared.');
    } catch (err) {
      if (err && err.name !== 'AbortError') app.setStatus('Could not share the backup. Use Export instead.');
    }
  }

  function parse(text) {
    const data = JSON.parse(text);
    if (Array.isArray(data)) return { places: data, sections: {}, settings: {} };             // older versions: just places
    if (data && typeof data === 'object' && Array.isArray(data.places)) {
      return { places: data.places, sections: data.sections || {}, settings: data.settings || {} };
    }
    throw new Error('this is not a Saved Places backup');
  }

  async function restore() {
    const file = picker.files[0];
    if (!file) return;
    try {
      const data = parse(await file.text());
      const { added, skipped } = app.store.importMany(data.places);
      const extra = [];
      for (const s of app.backupSections()) {
        if (!data.sections[s.key]) continue;
        const r = s.import(data.sections[s.key]);
        if (r && r.added) extra.push(`${r.added} ${r.noun}${r.added === 1 ? '' : 's'}`);
      }
      for (const [key, value] of Object.entries(data.settings)) {
        if (app.backupKeys().includes(key) && typeof value === 'string') { try { if (localStorage.getItem(key) === null) localStorage.setItem(key, value); } catch { /* ignore */ } }
      }
      app.refresh();
      app.fitAll();
      app.setStatus(`Restored ${added} place${added === 1 ? '' : 's'}${extra.length ? ` and ${extra.join(', ')}` : ''}` + (skipped ? ` (${skipped} places skipped: already saved or invalid).` : '.'));
    } catch (err) {
      app.setStatus(`Could not restore from ${file.name}: ${err.message}`);
    } finally {
      picker.value = '';    // so choosing the same file again still fires
    }
  }

  app.addToolbarButton('Export', exportPlaces, { menu: true });
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
  if (canShare) app.addToolbarButton('Share backup...', shareBackup, { menu: true });
  app.addToolbarButton('Restore', () => { picker.value = ''; picker.click(); }, { menu: true });

  // ---- reminder -------------------------------------------------------------
  setTimeout(() => {
    const now = Date.now();
    if (app.store.all().length < 10) return;
    if (read(LAST_KEY) && now - read(LAST_KEY) < 30 * DAY) return;
    if (read(REMIND_KEY) && now - read(REMIND_KEY) < 7 * DAY) return;
    write(REMIND_KEY, now);
    app.toast('Your places are stored only in this browser. Save a backup copy?', { action: canShare ? 'Share' : 'Export', onAction: canShare ? shareBackup : exportPlaces, duration: 20000 });
  }, 4000);
}
