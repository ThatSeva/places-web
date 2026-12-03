// Place storage: a list of objects kept in localStorage.
// A place always has: id, name, notes, visited, lat, lng.
// Optional: tags (array of strings), list (the folder name), url. Features may add their own keys; they are preserved.
const KEY = 'savedPlaces.v1';

const isValid = (p) => p && typeof p.name === 'string' && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));

function newId() {
  try { return crypto.randomUUID().slice(0, 12); }
  catch { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
}

function normalize(p) {
  const place = { notes: '', visited: false, ...p, id: p.id || newId(), lat: Number(p.lat), lng: Number(p.lng) };
  place.tags = Array.isArray(place.tags) ? place.tags.map((t) => String(t).trim()).filter(Boolean) : [];
  return place;
}

export class PlaceStore {
  constructor() {
    this.listeners = [];
    this.onError = () => {};
    this.places = this._load();
  }

  _load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      const data = JSON.parse(raw || '[]');
      return Array.isArray(data) ? data.filter(isValid).map(normalize) : [];
    } catch {
      // Unreadable data: keep a copy instead of overwriting it.
      try { if (raw) localStorage.setItem(KEY + '.corrupt', raw); } catch { /* ignore */ }
      return [];
    }
  }

  _persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.places)); }
    catch (err) { this.onError(err); }
  }

  _changed() {
    this._persist();
    for (const fn of [...this.listeners]) fn();
  }

  onChange(fn) { this.listeners.push(fn); }
  all() { return [...this.places]; }
  get(id) { return this.places.find((p) => p.id === id) || null; }

  add(fields) {
    const place = normalize({ ...fields, id: undefined });
    this.places.push(place);
    this._changed();
    return place;
  }

  // Several places, one save and one redraw. New ids are generated.
  addMany(items) {
    const added = items.map((f) => normalize({ ...f, id: undefined }));
    if (added.length) { this.places.push(...added); this._changed(); }
    return added;
  }

  // Merge places that keep their ids (backups). Skips ones already present.
  importMany(items) {
    let added = 0, skipped = 0;
    for (const raw of items) {
      if (!isValid(raw)) { skipped++; continue; }
      const p = normalize(raw);
      const duplicate = this.places.some((q) => q.id === p.id ||
        (q.name === p.name && Math.abs(q.lat - p.lat) < 1e-5 && Math.abs(q.lng - p.lng) < 1e-5));
      if (duplicate) skipped++; else { this.places.push(p); added++; }
    }
    if (added) this._changed();
    return { added, skipped };
  }

  update(id, fields) {
    const place = this.get(id);
    if (place) { Object.assign(place, fields); this._changed(); }
  }

  // Change every place matching pred in one save and one redraw. Returns how many changed.
  // fields is an object, or a function(place) returning the fields to change for that place.
  updateWhere(pred, fields) {
    const hits = this.places.filter(pred);
    if (hits.length) {
      hits.forEach((p) => Object.assign(p, typeof fields === 'function' ? fields(p) : fields));
      this._changed();
    }
    return hits.length;
  }

  // Returns { place, index } so the deletion can be undone with insertAt(), or null if there was no such place.
  delete(id) {
    const index = this.places.findIndex((p) => p.id === id);
    if (index < 0) return null;
    const [place] = this.places.splice(index, 1);
    this._changed();
    return { place, index };
  }

  // Put a place back where it was (undo). Does nothing if that id is already present.
  insertAt(place, index) {
    if (this.get(place.id)) return;
    this.places.splice(Math.min(index, this.places.length), 0, normalize(place));
    this._changed();
  }
}
