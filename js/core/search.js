// Place search using OpenStreetMap's Nominatim service (no API key needed).
// Its usage policy asks for at most one request per second; requests are queued here.
import { language } from './i18n.js';

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastCall = 0;
let chain = Promise.resolve();

// viewbox = { west, north, east, south } makes results inside that box rank first (it never hides others).
// bounded: true only returns results inside the viewbox.
export function search(query, { limit = 6, hint = '', viewbox = null, bounded = false } = {}) {
  const run = async () => {
    const wait = 1100 - (Date.now() - lastCall);
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const params = new URLSearchParams({
      format: 'jsonv2', limit: String(limit), q: hint ? `${query}, ${hint}` : query, extratags: '1', addressdetails: '1',
      'accept-language': language(),    // place names and addresses come back in the app's language where OpenStreetMap has them
    });
    if (viewbox) params.set('viewbox', `${viewbox.west},${viewbox.north},${viewbox.east},${viewbox.south}`);
    if (viewbox && bounded) params.set('bounded', '1');
    const response = await fetch(`${ENDPOINT}?${params}`);
    if (!response.ok) throw new Error(`Search failed (${response.status})`);
    const items = await response.json();
    return items.map((it) => ({
      name: it.name || it.display_name.split(',')[0],
      display_name: it.display_name,
      lat: parseFloat(it.lat),
      lng: parseFloat(it.lon),
      osm: it.osm_type && it.osm_id ? `${String(it.osm_type)[0].toUpperCase()}${it.osm_id}` : '',   // e.g. N123456
      osmTags: it.extratags || null,
      address: it.address || null,
      bbox: Array.isArray(it.boundingbox) && it.boundingbox.length === 4
        ? { south: +it.boundingbox[0], north: +it.boundingbox[1], west: +it.boundingbox[2], east: +it.boundingbox[3] }
        : null,
    }));
  };
  const result = chain.then(run);
  chain = result.catch(() => {});
  return result;
}

// Look up a city/country by name: { lat, lng, bbox } or null.
export async function geocodeArea(text) {
  const results = await search(text, { limit: 1 });
  return results[0] || null;
}
