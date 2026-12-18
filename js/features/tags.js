// Feature: tags. You create tags once (e.g. "italian food", "fast food") and then just click to
// assign them to places, so there is nothing to retype and no typos.
//   - "Manage tags": create, rename and delete tags (renaming/deleting updates every place)
//   - add/edit form: every tag is a chip you click to switch on/off, plus "+ New tag"
//   - list rows: a "Tag..." menu to switch one tag on/off quickly
//   - tags shown on rows and in the details popup; a dropdown filters list and map by tag
// The tag library is remembered in this browser; each place keeps its own `tags` array.
import { h } from '../core/dom.js';
import { t as tr, tn } from '../core/i18n.js';   // this file uses "t" as a variable name, so the translator is called tr here

const LIBRARY_KEY = 'tags.library';
const MODE_KEY = 'tags.mode';             // how several ticked tags combine: 'all' or 'any'
const tidy = (text) => (text || '').trim().replace(/\s+/g, ' ');

const readLibrary = () => {
  try { const v = JSON.parse(localStorage.getItem(LIBRARY_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }
  catch { return []; }
};
const writeLibrary = (list) => { try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(list)); } catch { /* storage blocked */ } };

export function register(app) {
  let library = readLibrary();
  const selected = new Set();              // tags the list is filtered by (lower case); nothing ticked = no filtering
  let mode = 'all';
  try { if (localStorage.getItem(MODE_KEY) === 'any') mode = 'any'; } catch { /* storage blocked */ }
  app.addBackupKey(MODE_KEY);

  // Every tag: the library plus any tag already on a place (older data, restored backups).
  const names = () => {
    const seen = new Map();
    for (const t of [...library, ...app.store.all().flatMap((p) => p.tags || [])]) {
      if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  const countOf = (name) => app.store.all().filter((p) => (p.tags || []).some((t) => t.toLowerCase() === name.toLowerCase())).length;
  const has = (list, name) => list.some((t) => t.toLowerCase() === name.toLowerCase());

  // Create a tag (or return the existing one with the same name, ignoring case). '' if cancelled.
  function createTag(typed) {
    const name = tidy(typed);
    if (!name) return '';
    const existing = names().find((n) => n.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    library.push(name);
    writeLibrary(library);
    app.refresh();
    return name;
  }

  function renameTag(old) {
    const next = tidy(prompt(tr('Rename tag:'), old));
    if (!next || next === old) return false;
    const target = names().find((n) => n.toLowerCase() === next.toLowerCase() && n.toLowerCase() !== old.toLowerCase()) || next;
    library = [...new Set(library.map((t) => (t.toLowerCase() === old.toLowerCase() ? target : t)))];
    writeLibrary(library);
    if (selected.delete(old.toLowerCase())) selected.add(target.toLowerCase());
    const swap = (p) => ({ tags: [...new Map((p.tags || []).map((t) => (t.toLowerCase() === old.toLowerCase() ? target : t)).map((t) => [t.toLowerCase(), t])).values()] });
    if (!app.store.updateWhere((p) => has(p.tags || [], old), swap)) app.refresh();
    return true;
  }

  function deleteTag(name, host = null, after = null) {
    const before = new Map(app.store.all().filter((p) => has(p.tags || [], name)).map((p) => [p.id, [...p.tags]]));
    const inLibrary = library.some((t) => t.toLowerCase() === name.toLowerCase());
    library = library.filter((t) => t.toLowerCase() !== name.toLowerCase());
    writeLibrary(library);
    selected.delete(name.toLowerCase());
    if (!app.store.updateWhere((p) => before.has(p.id), (p) => ({ tags: (p.tags || []).filter((t) => t.toLowerCase() !== name.toLowerCase()) }))) app.refresh();
    app.toast(tr('Deleted tag "{name}"', { name }) + (before.size ? ' ' + tn(before.size, '(removed from {n} place)', '(removed from {n} places)') : ''), {
      action: tr('Undo'),
      host,
      onAction: () => {
        if (inLibrary) { library = [...new Set([...library, name])]; writeLibrary(library); }
        if (!app.store.updateWhere((p) => before.has(p.id), (p) => ({ tags: before.get(p.id) }))) app.refresh();
        if (after) after();
      },
    });
    return true;
  }

  // Backup: the whole tag library, including tags no place uses yet.
  app.addBackupSection({
    key: 'tags',
    export: () => ({ library: names() }),
    import(data) {
      let added = 0;
      for (const raw of (data && data.library) || []) {
        const t = typeof raw === 'string' ? tidy(raw) : '';
        if (t && !names().some((n) => n.toLowerCase() === t.toLowerCase())) { library.push(t); added++; }
      }
      writeLibrary(library);
      return { added, text: tn(added, '{n} tag', '{n} tags') };
    },
  });

  // ---- filter: tick several tags; they combine as "all of them" or "any of them" -------------
  const button = h('button', { type: 'button', class: 'tagfilter-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': tr('Filter by tag'),
    onclick: () => setOpen(panel.hidden) }, h('span', { class: 'label', text: tr('All tags') }));
  const modeButtons = [['all', tr('All'), tr('Places that have every ticked tag')], ['any', tr('Any'), tr('Places that have at least one ticked tag')]].map(([id, text, title]) =>
    h('button', { type: 'button', 'data-mode': id, text, title, onclick: () => { mode = id; try { localStorage.setItem(MODE_KEY, id); } catch { /* ignore */ } changed(); } }));
  const list = h('ul', { class: 'tagfilter-list' });
  const panel = h('div', { class: 'tagfilter-panel', role: 'group', 'aria-label': tr('Tag filter'), hidden: true },
    h('div', { class: 'tagfilter-head' }, h('span', { text: tr('Match') }), h('div', { class: 'seg', role: 'group', 'aria-label': tr('How the ticked tags combine') }, ...modeButtons)),
    list,
    h('div', { class: 'tagfilter-foot' }, h('button', { type: 'button', class: 'linklike', text: tr('Clear'), onclick: () => { selected.clear(); changed(); } })));
  const wrap = h('div', { class: 'tagfilter', hidden: true }, button, panel);
  app.addToolbarWidget(wrap);

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }
  document.addEventListener('click', (e) => { if (!panel.hidden && !wrap.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { setOpen(false); button.focus(); } });

  let fitTimer = null;
  function changed() {
    app.refresh();
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => app.fitAll(), 400);   // after you stop ticking, show what is left on the map
  }

  // Panel rows are reused (not rebuilt) so keyboard focus survives each tick.
  const rows = new Map();
  function syncPanel(all) {
    const keys = new Set(all.map((n) => n.toLowerCase()));
    for (const [key, row] of rows) if (!keys.has(key)) { row.li.remove(); rows.delete(key); }
    all.forEach((name, i) => {
      const key = name.toLowerCase();
      let row = rows.get(key);
      if (!row) {
        const input = h('input', { type: 'checkbox', value: key, onchange: () => { if (input.checked) selected.add(key); else selected.delete(key); changed(); } });
        row = { input, label: h('span', { class: 'tf-name' }), count: h('span', { class: 'tf-count' }) };
        row.li = h('li', {}, h('label', {}, input, row.label, row.count));
        rows.set(key, row);
      }
      row.label.textContent = name;
      row.count.textContent = String(countOf(name));
      row.input.checked = selected.has(key);
      if (list.children[i] !== row.li) list.insertBefore(row.li, list.children[i] || null);
    });
  }

  app.addRefreshHook(() => {
    const all = names();
    const labels = new Map(all.map((n) => [n.toLowerCase(), n]));
    for (const key of [...selected]) if (!labels.has(key)) selected.delete(key);   // a tag that no longer exists cannot filter
    syncPanel(all);
    const picked = [...selected].map((k) => labels.get(k));
    const joined = picked.join(', ');
    button.querySelector('.label').textContent = !picked.length ? tr('All tags') : (picked.length <= 2 && joined.length <= 20 ? joined : tn(picked.length, '{n} tag', '{n} tags'));
    wrap.classList.toggle('has-selection', picked.length > 0);
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    wrap.hidden = all.length === 0;
    if (wrap.hidden) setOpen(false);
  });

  app.addPlaceFilter((p) => {
    if (!selected.size) return true;
    const have = new Set((p.tags || []).map((t) => t.toLowerCase()));
    const wanted = [...selected];
    return mode === 'all' ? wanted.every((k) => have.has(k)) : wanted.some((k) => have.has(k));
  });

  // Tags on the list rows are shortcuts: click one to add it to (or take it out of) the filter.
  app.addRowSuffix((p) => (p.tags || []).map((t) => ({ text: t, class: `tagchip${selected.has(t.toLowerCase()) ? ' on' : ''}`, title: tr('Click to filter by this tag') })));
  document.getElementById('list').addEventListener('click', (e) => {
    const chip = e.target.closest('.tag.tagchip');
    if (!chip) return;
    e.stopPropagation();                // do not also select the row
    const key = chip.textContent.toLowerCase();
    if (selected.has(key)) selected.delete(key); else selected.add(key);
    changed();
  }, true);
  app.addToolbarButton(tr('Manage tags'), openManager, { menu: true });

  // ---- add / edit form: click a tag to switch it on or off ---------------------
  let picked = [];
  const picker = h('div', { class: 'tag-picker' });
  function drawPicker() {
    const all = names();
    picker.replaceChildren(
      ...all.map((n) => h('button', { type: 'button', class: `chip pick${has(picked, n) ? ' on' : ''}`, 'aria-pressed': String(has(picked, n)), text: n,
        onclick: () => { picked = has(picked, n) ? picked.filter((t) => t.toLowerCase() !== n.toLowerCase()) : [...picked, n]; drawPicker(); } })),
      h('button', { type: 'button', class: 'chip add', text: tr('+ New tag'), onclick: () => {
        const name = createTag(prompt(tr('Name of the new tag:')));
        if (name && !has(picked, name)) picked = [...picked, name];
        drawPicker();
      } }));
  }
  app.addFormField({
    node: h('div', { class: 'tag-editor' }, h('div', { class: 'field-label', text: tr('Tags') }), picker),
    load: (place) => { picked = [...((place && place.tags) || [])]; drawPicker(); },
    save: () => ({ tags: names().filter((n) => has(picked, n)) }),   // alphabetical, spelled as in the library
  });

  // ---- list rows: quick "Tag..." menu ------------------------------------------
  app.addRowAction((p) => {
    const all = names();
    if (!all.length) return null;
    const menu = h('select', { 'aria-label': tr('Tags for {name}', { name: p.name }), onclick: (e) => e.stopPropagation(),
      onchange: () => {
        const name = menu.value;
        if (name === '__') return;
        const tags = has(p.tags || [], name) ? (p.tags || []).filter((t) => t.toLowerCase() !== name.toLowerCase()) : [...(p.tags || []), name];
        app.store.update(p.id, { tags: names().filter((n) => has(tags, n)) });
      } },
      new Option(tr('Tag...'), '__'), ...all.map((n) => new Option(`${has(p.tags || [], n) ? '\u2713 ' : ''}${n}`, n)));
    menu.value = '__';
    return menu;
  });

  // ---- Manage tags window ----------------------------------------------------
  function openManager() {
    const list = h('ul', { class: 'tag-manager' });
    const input = h('input', { type: 'text', placeholder: tr('New tag name'), 'aria-label': tr('New tag name') });
    const message = h('div', { class: 'import-status', 'aria-live': 'polite' });
    const dlg = h('dialog', { class: 'tag-dialog' },
      h('h2', { text: tr('Manage tags') }),
      h('p', { text: tr('Create a tag once, then assign it to any place by clicking it in the place form or the Tag... menu on a list row. Renaming or deleting a tag updates every place that has it.') }),
      list,
      h('div', { class: 'row', style: 'margin-top:10px' }, input, h('button', { type: 'button', class: 'primary', text: tr('Add tag'), onclick: add })),
      message,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { type: 'button', text: tr('Close'), onclick: () => dlg.close() })));

    function draw() {
      const all = names();
      list.replaceChildren(...(all.length ? all.map((n) => h('li', {},
        h('span', { class: 'tm-name', text: n }),
        h('span', { class: 'tm-count', text: tn(countOf(n), '{n} place', '{n} places') }),
        h('button', { type: 'button', text: tr('Rename'), onclick: () => { if (renameTag(n)) draw(); } }),
        h('button', { type: 'button', class: 'danger', text: tr('Delete'), onclick: () => { if (deleteTag(n, dlg, draw)) draw(); } })))
        : [h('li', { class: 'tm-empty', text: tr('No tags yet. Add your first one below.') })]));
    }
    function add() {
      const typed = tidy(input.value);
      if (!typed) { input.focus(); return; }
      const before = names().length;
      const name = createTag(typed);
      message.textContent = names().length === before ? tr('"{name}" already exists.', { name }) : tr('Added "{name}".', { name });
      input.value = '';
      draw();
      input.focus();
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    dlg.addEventListener('close', () => dlg.remove());
    draw();
    document.body.append(dlg);
    dlg.showModal();
    input.focus();
  }
}
