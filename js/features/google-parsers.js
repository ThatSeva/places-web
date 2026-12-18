// Parsers for Google Maps exports (Google Takeout). No page/DOM code except KML parsing.
//   .csv      one file per saved list ("Saved" in Takeout): Title, Note, URL, Comment
//   .json     "Saved Places.json" from "Maps (your places)" (GeoJSON)
//   .geojson  any GeoJSON point collection
//   .kml      Google My Maps / other KML exports
// Every parser returns [{ name, notes, url, list, lat, lng, near }]: lat/lng null when the file has
// no coordinates; near = rough (several km) location decoded from the Google place link, or null.

import { t } from '../core/i18n.js';

export function parseCSV(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

export function coordsFromUrl(url) {
  const m = (url || '').match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
    || (url || '').match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    || (url || '').match(/[?&](?:q|ll|query)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/);
  return m ? { lat: parseFloat(m[1]), lng: parseFloat(m[2]) } : null;
}

export function nameFromUrl(url) {
  const m = (url || '').match(/\/place\/([^/@?]+)/);
  if (!m) return '';
  try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch { return ''; }
}

// Saved-list links usually have no coordinates, only a place ID like  !1s0x12a4980f614890fb:0x3a29...
// The first half of that ID decodes (as a Google "S2 cell" id) to a point in the right part of the
// world, but it is only a ROUGH hint: in real data it was 5-8 km away from the actual place. Use it to
// know which region to search in, never as the place's position. Google's internal format; may change.
const POS_TO_IJ = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
const POS_TO_ORIENTATION = [1, 0, 0, 3];

export function coordsFromFtid(url) {
  const m = (url || '').match(/(?:!1s|ftid=)0x([0-9a-f]+):0x[0-9a-f]+/i);
  if (!m) return null;
  let id;
  try { id = BigInt('0x' + m[1]); } catch { return null; }
  if (id >> 64n || (id & 1n) === 0n) return null;       // must be a 64-bit leaf cell
  const face = Number(id >> 61n);
  if (face > 5) return null;
  let orientation = face & 1, i = 0, j = 0;
  for (let level = 1; level <= 30; level++) {
    const pos = Number((id >> BigInt(61 - 2 * level)) & 3n);
    const ij = POS_TO_IJ[orientation][pos];
    i = i * 2 + (ij >> 1);
    j = j * 2 + (ij & 1);
    orientation ^= POS_TO_ORIENTATION[pos];
  }
  const size = 2 ** 30;
  const toUV = (s) => (s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) * (1 - s)) / 3);
  const u = toUV((i + 0.5) / size), v = toUV((j + 0.5) / size);
  const [x, y, z] = [[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]][face];
  const lat = Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI;
  const lng = Math.atan2(y, x) * 180 / Math.PI;
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

// lat/lng: exact coordinates when the file has them. near: rough location decoded from the link, if any.
const item = (name, notes, url, list, c) => ({
  name, notes, url, list,
  lat: c ? c.lat : null, lng: c ? c.lng : null,
  near: c ? null : coordsFromFtid(url),
});

export function fromCSV(text, list) {
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const head = rows[0].map((x) => x.trim().toLowerCase());
  const col = (row, name) => (head.indexOf(name) >= 0 ? clean(row[head.indexOf(name)]) : '');
  if (!head.includes('title') && !head.includes('url')) return [];
  return rows.slice(1).map((r) => {
    const url = col(r, 'url');
    return item(col(r, 'title') || nameFromUrl(url), [col(r, 'note'), col(r, 'comment')].filter(Boolean).join('\n'),
      url, list, coordsFromUrl(url));
  }).filter((x) => x.name);
}

export function fromGeoJSON(text, list) {
  const data = JSON.parse(text);
  const features = data.features || (data.type === 'Feature' ? [data] : []);
  return features.map((f) => {
    const p = f.properties || {};
    const loc = p.Location || p.location || {};
    const gc = loc['Geo Coordinates'] || {};
    const url = clean(p['Google Maps URL'] || p.google_maps_url || p.url);
    let c = null;
    const co = f.geometry && f.geometry.type === 'Point' ? f.geometry.coordinates : null;
    if (co && (parseFloat(co[0]) || parseFloat(co[1]))) c = { lat: parseFloat(co[1]), lng: parseFloat(co[0]) }; // Google writes 0,0 when unknown
    else if (gc.Latitude && gc.Longitude) c = { lat: parseFloat(gc.Latitude), lng: parseFloat(gc.Longitude) };
    else c = coordsFromUrl(url);
    const name = clean(p.Title || p.title || p.name || p.Name || loc['Business Name']) || nameFromUrl(url);
    const notes = [loc.Address, p.Note || p.Comment || p.description].map(clean).filter(Boolean).join('\n');
    return item(name, notes, url, list, c);
  }).filter((x) => x.name);
}

export function fromKML(text, list) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(t('not valid KML'));
  return [...doc.getElementsByTagName('Placemark')].map((pm) => {
    const tag = (n) => { const e = pm.getElementsByTagName(n)[0]; return e ? e.textContent : ''; };
    const [lng, lat] = clean(tag('coordinates')).split(/\s+/)[0].split(',').map(parseFloat);
    return item(clean(tag('name')), clean(tag('description').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' '), '', list,
      Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
  }).filter((x) => x.name);
}

export async function parseFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const base = file.name.replace(/\.[^.]+$/, '');
  const text = await file.text();
  if (ext === 'csv') return fromCSV(text, base);
  if (ext === 'kml') return fromKML(text, base);
  if (ext === 'json' || ext === 'geojson') return fromGeoJSON(text, base === 'Saved Places' ? t('Saved places') : base);
  throw new Error(t('Unsupported file type: .{ext}', { ext }));
}
