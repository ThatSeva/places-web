// Feature: folders. Group places in folders (e.g. "Restaurants"), shown as collapsible groups in the list.
//   - "New folder" creates a folder, even an empty one, and it stays until you delete it
//   - a Folder box in the add/edit form, and a "Move to..." menu on every list row
//   - Rename / Delete on each folder header (deleting a folder keeps its places, un-filed)
//   - a dropdown that shows only one folder on the list AND on the map
// Each folder has a color: its pins on the map and the dot on its header share it. "Color" on the
// folder header (visible on hover) changes it. Unfiled places get a neutral pin.
// A place's folder is stored in its `list` field, so imported Google lists simply become folders.
import { h } from '../core/dom.js';
import { t, tn } from '../core/i18n.js';

const ALL = '';
const NONE = '__none__';           // "No folder" in the filter dropdown
const EXTRA_KEY = 'folders.extra'; // folders you created (they can be empty)
const COLLAPSED_KEY = 'folders.collapsed';
const COLORS_KEY = 'folders.colors';
const PALETTE = ['#0f9d8a', '#3769e0', '#7a58d1', '#c43f8e', '#d6453d', '#de7a1f', '#5f9b1f', '#56677b'];
const readMap = (key) => {
  try { const v = JSON.parse(localStorage.getItem(key) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
};

const readList = (key) => {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }
  catch { return []; }
};
const writeList = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };
const tidy = (text) => (text || '').trim().replace(/\s+/g, ' ');

export function register(app) {
  let extras = readList(EXTRA_KEY);
  const collapsed = new Set(readList(COLLAPSED_KEY));
  let colors = readMap(COLORS_KEY);        // folder name -> colour
  const saveColors = () => { try { localStorage.setItem(COLORS_KEY, JSON.stringify(colors)); } catch { /* blocked */ } };
  // A folder gets the next unused colour the first time it is seen, and keeps it.
  function colorOf(name) {
    if (!name) return '';
    if (!colors[name]) {
      const used = new Set(Object.values(colors));
      colors[name] = PALETTE.find((c) => !used.has(c)) || PALETTE[Object.keys(colors).length % PALETTE.length];
      saveColors();
    }
    return colors[name];
  }
  app.addPinColor((p) => colorOf(p.list));
  // Backup: folders you created (even empty ones) and every folder's color.
  const SAFE_NAME = (n) => typeof n === 'string' && n.trim() && !['__proto__', 'constructor', 'prototype'].includes(n);
  app.addBackupSection({
    key: 'folders',
    export: () => ({ extras: [...extras], colors: { ...colors } }),
    import(data) {
      let added = 0;
      const known = () => new Set([...app.store.all().map((p) => p.list), ...extras].filter(Boolean).map((n) => n.toLowerCase()));
      for (const name of (data && data.extras) || []) {
        if (SAFE_NAME(name) && !known().has(name.toLowerCase())) { extras.push(name.trim()); added++; }
      }
      for (const [name, color] of Object.entries((data && data.colors) || {})) {
        if (SAFE_NAME(name) && typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color) && !colors[name]) colors[name] = color;
      }
      writeList(EXTRA_KEY, extras);
      saveColors();
      return { added, text: tn(added, '{n} empty folder', '{n} empty folders') };
    },
  });
  let current = ALL;

  const names = () => [...new Set([...app.store.all().map((p) => p.list).filter(Boolean), ...extras])]
    .sort((a, b) => a.localeCompare(b));
  // Typing "restaurants" when "Restaurants" exists reuses the existing spelling.
  const canonical = (typed) => names().find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;

  // ---- toolbar: filter + new folder -------------------------------------
  const select = h('select', { 'aria-label': t('Filter by folder'), hidden: true });
  app.addToolbarWidget(select);
  select.addEventListener('change', () => { current = select.value; app.refresh(); app.fitAll(); });
  app.addToolbarButton(t('New folder'), () => {
    const name = canonical(tidy(prompt(t('Name of the new folder:'))));
    if (!name || name === NONE) return;
    if (!extras.includes(name)) { extras.push(name); writeList(EXTRA_KEY, extras); }
    collapsed.delete(name); writeList(COLLAPSED_KEY, [...collapsed]);
    app.setStatus(t('Folder "{name}" is ready. Choose it in the Folder box when saving a place, or use "Move to..." on a place.', { name }));
    app.refresh();
  }, { menu: true });

  const datalist = h('datalist', { id: 'folder-suggestions' });
  function sync() {
    const all = names();
    select.replaceChildren(new Option(t('All folders'), ALL), ...all.map((n) => new Option(n, n)), new Option(t('No folder'), NONE));
    if (current !== NONE && !all.includes(current)) current = ALL;
    select.value = current;
    select.hidden = all.length === 0;
    datalist.replaceChildren(...all.map((n) => new Option(n)));
  }
  app.addRefreshHook(sync);
  app.addPlaceFilter((p) => current === ALL || (current === NONE ? !p.list : p.list === current));

  // ---- folder headers in the list ---------------------------------------
  function renameFolder(old) {
    const next = canonical(tidy(prompt(t('Rename folder:'), old)));
    if (!next || next === old || next === NONE) return;
    extras = [...new Set(extras.map((n) => (n === old ? next : n)))];
    writeList(EXTRA_KEY, extras);
    if (colors[old]) { if (!colors[next]) colors[next] = colors[old]; delete colors[old]; saveColors(); }
    if (collapsed.delete(old)) { collapsed.add(next); writeList(COLLAPSED_KEY, [...collapsed]); }
    if (current === old) current = next;
    if (!app.store.updateWhere((p) => p.list === old, { list: next })) app.refresh();
  }

  function deleteFolder(name) {
    const ids = new Set(app.store.all().filter((p) => p.list === name).map((p) => p.id));
    const hadExtra = extras.includes(name), color = colors[name];
    extras = extras.filter((n) => n !== name);
    writeList(EXTRA_KEY, extras);
    delete colors[name]; saveColors();
    if (current === name) current = ALL;
    if (!app.store.updateWhere((p) => p.list === name, { list: '' })) app.refresh();
    app.toast(t('Deleted folder "{name}"', { name }) + (ids.size ? ' ' + tn(ids.size, '({n} place kept, without a folder)', '({n} places kept, without a folder)') : ''), {
      action: t('Undo'),
      onAction: () => {
        if (hadExtra) { extras = [...new Set([...extras, name])]; writeList(EXTRA_KEY, extras); }
        if (color) { colors[name] = color; saveColors(); }
        if (!app.store.updateWhere((p) => ids.has(p.id), { list: name })) app.refresh();
      },
    });
  }

  app.setListGrouping({
    groupOf: (p) => p.list || '',
    order: (keys) => keys.filter(Boolean).sort((a, b) => a.localeCompare(b)).concat(keys.includes('') ? [''] : []),
    isCollapsed: (name) => collapsed.has(name),
    extraGroups: () => (current === ALL ? extras : extras.filter((n) => n === current)),
    header(name, count) {
      const open = !collapsed.has(name);
      const toggle = h('button', { type: 'button', class: 'toggle', 'aria-expanded': String(open),
        onclick: () => {
          if (open) collapsed.add(name); else collapsed.delete(name);
          writeList(COLLAPSED_KEY, [...collapsed]);
          app.refresh();
        } },
        h('span', { class: 'chev', text: open ? '\u25be' : '\u25b8' }), ' ',
        h('span', { class: 'dot', style: name ? `background:${colorOf(name)}` : null }), ' ',
        h('span', { class: 'gname', text: name || t('No folder') }), ' ',
        h('span', { class: 'gcount', text: `(${count})` }));
      return h('li', { class: 'group' }, toggle, h('span', { class: 'spacer' }),
        name ? h('button', { type: 'button', class: 'mini', text: t('Color'), title: t("Change this folder's color"),
          onclick: () => { const i = PALETTE.indexOf(colors[name]); colors[name] = PALETTE[(i + 1) % PALETTE.length]; saveColors(); app.refresh(); } }) : null,
        name ? h('button', { type: 'button', class: 'mini', text: t('Rename'), onclick: () => renameFolder(name) }) : null,
        name ? h('button', { type: 'button', class: 'mini danger', text: t('Delete'), onclick: () => deleteFolder(name) }) : null);
    },
  });

  // ---- add / edit form: Folder box ----------------------------------------
  const input = h('input', { type: 'text', placeholder: t('Folder (optional), e.g. Restaurants'), 'aria-label': t('Folder') });
  input.setAttribute('list', 'folder-suggestions');
  app.addFormField({
    node: h('label', { class: 'field' }, input, datalist),
    load: (place) => { input.value = place ? (place.list || '') : (current !== ALL && current !== NONE ? current : ''); },
    save: () => ({ list: canonical(tidy(input.value)) }),
  });

  // ---- list rows: "Move to..." --------------------------------------------
  app.addRowAction((p) => {
    const all = names();
    if (!all.length) return null;
    const menu = h('select', { 'aria-label': t('Move {name} to a folder', { name: p.name }),
      onclick: (e) => e.stopPropagation(),
      onchange: () => { if (menu.value !== '__') app.store.update(p.id, { list: menu.value }); } },
      new Option(t('Move to...'), '__'), new Option(t('No folder'), ''), ...all.map((n) => new Option(n, n)));
    menu.value = '__';
    return menu;
  });
}
